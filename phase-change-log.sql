-- phase-change-log.sql
-- Foundations, part 5 (18 Dec 2026). The change log, switched on for the records the new build stands on.
-- Simon's design asks for "one change log": who changed what, and when, on every record. Until now
-- covase_audit was on for driver-history entries and agreements only.
--
-- What it does
--   1. covase_audit gains two columns:
--        is_test  the line is about a made-up test record. Hidden with the rest of the test data
--                 (an eleventh hiding rule), so the log cannot leak test records into real answers.
--        how      'direct'      the person changed this record themselves
--                 'follow_on'   the database changed it because the person changed something else
--                               (an agreement corrected from the vehicle form, a driver from a handover)
--                 'on_the_day'  a change dated ahead came into effect; nobody pressed anything, so the
--                               line is signed 'Orbis', not the person whose screen happened to be open
--      job_ref now also carries what the record was called at the time (order number, registration,
--      company, person's name), so a list of changes reads without looking each record up.
--   2. covase_audit_capture() learns those three things and takes a list of fields to leave out
--      (trigger arguments). Still fails open: the log can never be the reason a save fails.
--   3. Switched on for: covase_vehicles (NOT short-hire cars: their row only echoes the booking, and
--      a booking save must run nothing new), covase_accounts, covase_contacts, covase_orders.
--      On vehicles the connected-car housekeeping stamp and the stage time stamp are left out.
--   4. The two catch-up functions say that what they change is 'on_the_day'.
--
-- What it leaves alone: bookings, movements, fines, claims, invoices, supplier invoices, quotes,
-- purchase orders, mileage readings. No trigger of this file is on any of those tables, and none
-- fires for a short-hire car's row. Reading the log is unchanged (signed-in members, read only).
--
-- NEEDS phase-driver-history.sql (the log), phase-test-fleet.sql (is_test, covase_test_visible) and
-- phase-agreements.sql (covase_agreement_mirror), all live since 17 Dec 2026.
-- covase_test_remove() already clears the log's lines for test vehicles, orders, people and accounts.
-- Idempotent. Nothing is dropped or deleted. Rollback at the bottom.

-- 1 ── the log's new columns ─────────────────────────────────────────────────────────
alter table covase_audit add column if not exists is_test boolean not null default false;
alter table covase_audit add column if not exists how text not null default 'direct' check (how in ('direct','follow_on','on_the_day'));
comment on column covase_audit.is_test is 'The line is about a made-up test record. Hidden unless the login has test data showing.';
comment on column covase_audit.how     is 'direct = the person changed this record; follow_on = the database changed it because the person changed something else; on_the_day = a change dated ahead came into effect (signed Orbis).';
comment on column covase_audit.job_ref is 'What the record was called at the time: job number, order number, registration, company or person''s name.';

-- lines already in the log about test cars (driver history and agreements made for the test fleet)
update covase_audit a set is_test = true
 where not a.is_test and a.table_name in ('covase_assignments','covase_agreements')
   and exists (select 1 from covase_vehicles v where v.id = a.snapshot ->> 'vehicle_id' and v.is_test);

-- hidden with the rest of the test data
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'covase_audit' and policyname = 'covase_audit_hide_test') then
    create policy covase_audit_hide_test on covase_audit as restrictive for select to authenticated
      using (not is_test or (select covase_test_visible()));
  end if;
end $$;

-- 2 ── the capture function ──────────────────────────────────────────────────────────
create or replace function covase_audit_capture() returns trigger language plpgsql security definer set search_path=public, pg_temp as
$$
declare old_j jsonb; new_j jsonb; d jsonb := '{}'::jsonb; k text; snap jsonb; who text; mail text; uid uuid; rl text;
        rid text; lbl text; tst boolean; hw text; forced text;
begin
  begin
    if tg_op = 'DELETE' then old_j := to_jsonb(old); snap := old_j;
    elsif tg_op = 'INSERT' then new_j := to_jsonb(new); snap := new_j;
    else
      old_j := to_jsonb(old); new_j := to_jsonb(new); snap := new_j;
      -- the "last changed" stamps move on every save; on their own they are noise.
      -- so are the fields named in the trigger's arguments
      for k in select jsonb_object_keys(new_j) loop
        continue when k in ('updated_at','updated_by') or (tg_nargs > 0 and k = any(tg_argv));
        if (old_j -> k) is distinct from (new_j -> k) then
          d := d || jsonb_build_object(k, jsonb_build_object('old', old_j -> k, 'new', new_j -> k));
        end if;
      end loop;
      if d = '{}'::jsonb then return new; end if;
    end if;

    rid := coalesce(snap ->> 'id', '(unknown)');
    lbl := coalesce(nullif(snap ->> 'job_ref',''), nullif(snap ->> 'order_ref',''), nullif(snap ->> 'reg',''), nullif(snap ->> 'registration',''),
                    nullif(snap ->> 'company_name',''), nullif(btrim(concat_ws(' ', snap ->> 'first_name', snap ->> 'last_name')),''));

    -- a made-up test record? its own mark, else its vehicle's, else what the log last said about it
    if snap ? 'is_test' then tst := (snap ->> 'is_test')::boolean;
    else
      if snap ? 'vehicle_id' then select v.is_test into tst from covase_vehicles v where v.id = snap ->> 'vehicle_id'; end if;
      if tst is null then select a.is_test into tst from covase_audit a where a.table_name = tg_table_name and a.record_id = rid order by a.id desc limit 1; end if;
    end if;

    begin uid := auth.uid(); exception when others then uid := null; end;
    begin mail := nullif(auth.jwt() ->> 'email',''); exception when others then mail := null; end;
    begin rl := nullif(auth.jwt() ->> 'role',''); exception when others then rl := null; end;
    begin forced := nullif(current_setting('covase.audit_as', true), ''); exception when others then forced := null; end;

    if forced = 'on_the_day' then
      hw := 'on_the_day'; who := 'Orbis'; mail := null; uid := null;
    else
      hw := case when pg_trigger_depth() > 1 then 'follow_on' else 'direct' end;
      who := covase_actor_name();
      if who is null then who := coalesce(mail, case when rl = 'service_role' then 'Automation' else 'Direct database change' end); end if;
    end if;

    insert into covase_audit (table_name, record_id, job_ref, action, actor, actor_email, actor_id, diff, snapshot, is_test, how)
    values (tg_table_name, rid, lbl, lower(tg_op), who, mail, uid, d, snap, coalesce(tst, false), hw);
  exception when others then
    null;   -- the change log must never be the reason a save fails
  end;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;
comment on function covase_audit_capture() is 'Writes one covase_audit row per change. Trigger arguments name fields to leave out. Fails open: if the log write errors, the save it was logging still succeeds.';

-- 3 ── switched on for vehicles, accounts, contacts, orders ──────────────────────────
-- vehicles: never for a short-hire car (the WHEN clause means the function is not even called)
create or replace trigger covase_vehicles_audit after insert or update on covase_vehicles for each row
  when (new.origin is distinct from 'hired') execute function covase_audit_capture('connected_info','stage_changed_at');
create or replace trigger covase_vehicles_audit_del after delete on covase_vehicles for each row
  when (old.origin is distinct from 'hired') execute function covase_audit_capture();
create or replace trigger covase_accounts_audit after insert or update or delete on covase_accounts for each row execute function covase_audit_capture();
create or replace trigger covase_contacts_audit after insert or update or delete on covase_contacts for each row execute function covase_audit_capture();
create or replace trigger covase_orders_audit   after insert or update or delete on covase_orders   for each row execute function covase_audit_capture();

-- 4 ── changes dated ahead are signed 'Orbis' on their day ───────────────────────────
-- (same functions as before, with the flag set while they work)
create or replace function covase_driver_catch_up() returns integer language plpgsql security invoker set search_path=public, pg_temp as
$$
declare today date := (now() at time zone 'Europe/London')::date; n integer;
begin
  perform set_config('covase.audit_as', 'on_the_day', true);
  update covase_vehicles v set driver_id = x.contact_id, updated_at = now()
    from (select distinct on (a.vehicle_id) a.vehicle_id, a.contact_id from covase_assignments a
           where a.removed_at is null and a.start_date <= today and (a.end_date is null or a.end_date >= today)
           order by a.vehicle_id, a.start_date desc) x
   where v.id = x.vehicle_id and coalesce(v.origin, 'supplied') <> 'hired' and v.driver_id is distinct from x.contact_id;
  get diagnostics n = row_count;
  perform set_config('covase.audit_as', '', true);
  return n;
end
$$;

create or replace function covase_agreement_catch_up() returns integer language plpgsql security definer set search_path=public, pg_temp as
$$
declare r record; n integer := 0;
begin
  if not covase_is_member() then return 0; end if;
  perform set_config('covase.audit_as', 'on_the_day', true);
  for r in select g.vehicle_id from covase_agreements g where g.removed_at is null group by g.vehicle_id having count(*) > 1 loop
    begin
      if covase_agreement_mirror(r.vehicle_id) then n := n + 1; end if;
    exception when others then
      raise warning 'covase_agreement_catch_up %: %', r.vehicle_id, sqlerrm;
    end;
  end loop;
  perform set_config('covase.audit_as', '', true);
  return n;
end
$$;

-- ROLLBACK (leaves the lines already written; with no trigger they simply stop growing)
--   drop trigger if exists covase_vehicles_audit on covase_vehicles;
--   drop trigger if exists covase_vehicles_audit_del on covase_vehicles;
--   drop trigger if exists covase_accounts_audit on covase_accounts;
--   drop trigger if exists covase_contacts_audit on covase_contacts;
--   drop trigger if exists covase_orders_audit on covase_orders;
--   drop policy if exists covase_audit_hide_test on covase_audit;
--   then re-run section 1's covase_audit_capture() from phase-driver-history.sql and the two catch-up
--   functions from phase-driver-history.sql / phase-agreements.sql (the columns is_test and how can stay).
