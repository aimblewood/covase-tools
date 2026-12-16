-- phase-driver-history.sql
-- Foundations, part 2 (16 Dec 2026). Simon: "i want 'allocations' built in (call it something better
-- if you see fit). Dynamics offers no way to allocate cars to drivers with tracked changes. this is
-- essential for things like p11d reporting but also to be able to see (and report on) in a pinch, who
-- has been driving a vehicle from/to".
--
-- What it does
--   1. The change log: covase_audit + covase_audit_capture(), brought up to date for sign-ins (it names
--      the person, and only signed-in members can read it). Switched on for covase_assignments ONLY.
--      Other tables are a later step, one at a time. (phase-audit-trail.sql, Oct 2026, was never run and
--      is superseded by section 1 here: it let anyone holding the public key read the log.)
--   2. covase_assignments becomes the driver history:
--        - an entry can say NOBODY has the car, with the reason (pool car, between drivers ...)
--        - why the entry began (start_reason); the list of reasons lives in the app, not in a check
--        - one-day entries allowed (end_date >= start_date; dates are inclusive)
--        - an entry is never deleted from the browser: a wrong one is stamped removed_at / by / reason
--        - no two entries for one car may share a day (refused with a plain message)
--        - who made and last changed an entry is stamped by the database
--   3. The vehicle's "driver now" (covase_vehicles.driver_id) follows the entry that covers today.
--   4. covase_handover(...): ends the last entry the day before and starts the new one, in one go.
--   5. View covase_driver_history: allocations and short-hire bookings in one list, so "who had this
--      car on 3 March" has one place to ask, whatever kind of car it is.
--
-- NEEDS phase-hire-cars-in-fleet.sql first (covase_vehicles.origin, covase_hires.vehicle_id,
-- covase_reg_norm / covase_reg_usable).
-- covase_assignments had 0 rows when this was written, so nothing existing is rewritten.
-- Idempotent. Rollback at the bottom.

-- 1 ── the change log ────────────────────────────────────────────────────────────────
create table if not exists covase_audit (
  id          bigserial primary key,
  table_name  text        not null,
  record_id   text        not null,
  job_ref     text,
  action      text        not null check (action in ('insert','update','delete')),
  changed_at  timestamptz not null default now(),
  actor       text,
  actor_email text,
  actor_id    uuid,
  diff        jsonb       not null default '{}'::jsonb,
  snapshot    jsonb
);
alter table covase_audit add column if not exists actor_email text;
alter table covase_audit add column if not exists actor_id uuid;
comment on table  covase_audit          is 'Append-only change history. One row per insert / update / delete on an audited table, written by covase_audit_capture().';
comment on column covase_audit.actor    is 'Who made the change, for people to read: the login''s name, else its email, else Automation / Direct database change.';
comment on column covase_audit.diff     is 'Only the fields that changed: {"field": {"old": ..., "new": ...}}. Empty on insert and delete.';
comment on column covase_audit.snapshot is 'The whole row: as saved on insert / update, as it was on delete.';
create index if not exists covase_audit_record_idx     on covase_audit (table_name, record_id, changed_at desc);
create index if not exists covase_audit_changed_at_idx on covase_audit (changed_at desc);

alter table covase_audit enable row level security;
drop policy if exists covase_audit_select on covase_audit;
drop policy if exists covase_audit_members_read on covase_audit;
create policy covase_audit_members_read on covase_audit for select to authenticated using (covase_is_member());
-- readable by members, writable by nobody: the trigger writes as the owner
revoke all on covase_audit from anon, authenticated;
grant select on covase_audit to authenticated;

-- who is making this change, in words. NULL when there is no sign-in (automation, direct SQL).
create or replace function covase_actor_name() returns text language plpgsql stable security definer set search_path=public, pg_temp as
$$
declare n text; uid uuid;
begin
  begin uid := auth.uid(); exception when others then uid := null; end;
  if uid is null then return null; end if;
  select coalesce(nullif(btrim(p.full_name),''), nullif(btrim(p.email),'')) into n from covase_profiles p where p.user_id = uid;
  if n is null then begin n := nullif(auth.jwt() ->> 'email',''); exception when others then n := null; end; end if;
  return n;
end
$$;
revoke all on function covase_actor_name() from public, anon;
grant execute on function covase_actor_name() to authenticated;

create or replace function covase_audit_capture() returns trigger language plpgsql security definer set search_path=public, pg_temp as
$$
declare old_j jsonb; new_j jsonb; d jsonb := '{}'::jsonb; k text; snap jsonb; who text; mail text; uid uuid; rl text;
begin
  begin
    if tg_op = 'DELETE' then old_j := to_jsonb(old); snap := old_j;
    elsif tg_op = 'INSERT' then new_j := to_jsonb(new); snap := new_j;
    else
      old_j := to_jsonb(old); new_j := to_jsonb(new); snap := new_j;
      -- the "last changed" stamps move on every save; on their own they are noise
      for k in select jsonb_object_keys(new_j) loop
        continue when k in ('updated_at','updated_by');
        if (old_j -> k) is distinct from (new_j -> k) then
          d := d || jsonb_build_object(k, jsonb_build_object('old', old_j -> k, 'new', new_j -> k));
        end if;
      end loop;
      if d = '{}'::jsonb then return new; end if;
    end if;

    begin uid := auth.uid(); exception when others then uid := null; end;
    begin mail := nullif(auth.jwt() ->> 'email',''); exception when others then mail := null; end;
    begin rl := nullif(auth.jwt() ->> 'role',''); exception when others then rl := null; end;
    who := covase_actor_name();
    if who is null then who := coalesce(mail, case when rl = 'service_role' then 'Automation' else 'Direct database change' end); end if;

    insert into covase_audit (table_name, record_id, job_ref, action, actor, actor_email, actor_id, diff, snapshot)
    values (tg_table_name, coalesce(snap ->> 'id', '(unknown)'), snap ->> 'job_ref', lower(tg_op), who, mail, uid, d, snap);
  exception when others then
    null;   -- the change log must never be the reason a save fails
  end;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;
comment on function covase_audit_capture() is 'Writes one covase_audit row per change. Fails open: if the log write errors, the save it was logging still succeeds.';

-- 2 ── covase_assignments becomes the driver history ─────────────────────────────────────────
alter table covase_assignments alter column contact_id drop not null;
alter table covase_assignments add column if not exists no_driver_reason text;
alter table covase_assignments add column if not exists start_reason text;
alter table covase_assignments add column if not exists removed_at timestamptz;
alter table covase_assignments add column if not exists removed_by text;
alter table covase_assignments add column if not exists removed_reason text;
alter table covase_assignments add column if not exists created_by text;
alter table covase_assignments add column if not exists updated_by text;
comment on column covase_assignments.no_driver_reason is 'Set when contact_id is NULL: why nobody has the car (Pool car, Between drivers, Off the road ...).';
comment on column covase_assignments.start_reason     is 'Why this entry began (New vehicle, New starter, Driver swap, Temporary cover ...). The list lives in the app.';
comment on column covase_assignments.removed_at       is 'A wrong entry is never deleted: it is stamped here and left out of the history.';

alter table covase_assignments drop constraint if exists chk_assignment_dates;
alter table covase_assignments add  constraint chk_assignment_dates check (end_date is null or end_date >= start_date);
alter table covase_assignments drop constraint if exists covase_assignments_end_reason_check;
alter table covase_assignments drop constraint if exists chk_assignment_holder;
alter table covase_assignments add  constraint chk_assignment_holder check (contact_id is not null or nullif(btrim(no_driver_reason),'') is not null);

drop index if exists idx_assignments_one_active;
create unique index idx_assignments_one_active on covase_assignments (vehicle_id) where end_date is null and removed_at is null;

-- history is never deleted from the browser
revoke delete, truncate on covase_assignments from anon, authenticated;

-- stamps, and no two entries for one car on the same day
create or replace function covase_assignment_guard() returns trigger language plpgsql security definer set search_path=public, pg_temp as
$$
declare who text; c record; org text;
begin
  who := covase_actor_name();
  if tg_op = 'INSERT' then
    new.created_by := who;
    new.updated_by := null;
    if new.removed_at is not null then new.removed_by := coalesce(who, new.removed_by); end if;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_at := now();
    new.updated_by := who;
    if new.removed_at is not null and old.removed_at is null then
      new.removed_at := now(); new.removed_by := who;
    elsif new.removed_at is null then
      new.removed_by := null; new.removed_reason := null;
    else
      new.removed_at := old.removed_at; new.removed_by := old.removed_by;
    end if;
  end if;
  if new.contact_id is not null then new.no_driver_reason := null; end if;

  if new.removed_at is null then
    select v.origin into org from covase_vehicles v where v.id = new.vehicle_id;
    if org = 'hired' then
      raise exception 'A short-hire car takes its driver from its booking. Change the booking instead.';
    end if;
    -- one writer at a time per car, so two people cannot both pass the check below
    perform pg_advisory_xact_lock(hashtext('covase-dh:' || new.vehicle_id));
    select a.start_date, a.end_date into c
      from covase_assignments a
     where a.vehicle_id = new.vehicle_id and a.id <> new.id and a.removed_at is null
       and a.start_date <= coalesce(new.end_date, 'infinity'::date)
       and coalesce(a.end_date, 'infinity'::date) >= new.start_date
     order by a.start_date limit 1;
    if found then
      raise exception 'Those dates overlap another entry for this car (% to %). A car has one entry for any day: change the dates, or correct the other entry first.',
        to_char(c.start_date, 'DD/MM/YYYY'), coalesce(to_char(c.end_date, 'DD/MM/YYYY'), 'now');
    end if;
  end if;
  return new;
end
$$;
drop trigger if exists trg_assignment_guard on covase_assignments;
create trigger trg_assignment_guard before insert or update on covase_assignments for each row execute function covase_assignment_guard();

-- 3 ── the vehicle's "driver now" follows the entry that covers today ───────────────────────────────
-- Only when an entry covers today (a car with nobody in it gets no driver). A gap, a history that has
-- ended, or a hire car: left alone.
create or replace function covase_vehicle_driver_refresh(vid text) returns void language plpgsql security definer set search_path=public, pg_temp as
$$
declare today date := (now() at time zone 'Europe/London')::date; a record;
begin
  select x.contact_id into a from covase_assignments x
   where x.vehicle_id = vid and x.removed_at is null and x.start_date <= today and (x.end_date is null or x.end_date >= today)
   order by x.start_date desc limit 1;
  if not found then return; end if;
  update covase_vehicles v set driver_id = a.contact_id, updated_at = now()
   where v.id = vid and coalesce(v.origin, 'supplied') <> 'hired' and v.driver_id is distinct from a.contact_id;
end
$$;
revoke all on function covase_vehicle_driver_refresh(text) from public, anon, authenticated;

create or replace function covase_assignment_after() returns trigger language plpgsql security definer set search_path=public, pg_temp as
$$
begin
  begin
    if tg_op <> 'INSERT' and old.vehicle_id is not null then perform covase_vehicle_driver_refresh(old.vehicle_id); end if;
    if tg_op <> 'DELETE' and (tg_op = 'INSERT' or new.vehicle_id is distinct from old.vehicle_id) then perform covase_vehicle_driver_refresh(new.vehicle_id); end if;
  exception when others then
    raise warning 'covase_assignment_after: %', sqlerrm;
  end;
  return null;
end
$$;
drop trigger if exists trg_assignment_after on covase_assignments;
create trigger trg_assignment_after after insert or update or delete on covase_assignments for each row execute function covase_assignment_after();

drop trigger if exists covase_assignments_audit on covase_assignments;
create trigger covase_assignments_audit after insert or update or delete on covase_assignments for each row execute function covase_audit_capture();

-- a handover dated in the future changes the vehicle's driver only when its day comes; the fleet
-- screens call this when they load (members can already update vehicles)
create or replace function covase_driver_catch_up() returns integer language plpgsql security invoker set search_path=public, pg_temp as
$$
declare today date := (now() at time zone 'Europe/London')::date; n integer;
begin
  update covase_vehicles v set driver_id = x.contact_id, updated_at = now()
    from (select distinct on (a.vehicle_id) a.vehicle_id, a.contact_id from covase_assignments a
           where a.removed_at is null and a.start_date <= today and (a.end_date is null or a.end_date >= today)
           order by a.vehicle_id, a.start_date desc) x
   where v.id = x.vehicle_id and coalesce(v.origin, 'supplied') <> 'hired' and v.driver_id is distinct from x.contact_id;
  get diagnostics n = row_count;
  return n;
end
$$;
revoke all on function covase_driver_catch_up() from public, anon;
grant execute on function covase_driver_catch_up() to authenticated;

-- 4 ── a handover, in one go ────────────────────────────────────────────────────────────
-- The last entry ends the day before (no silent gap, no overlap) and the new one starts. Runs as the
-- signed-in member, so the usual members-only rule applies.
create or replace function covase_handover(
  p_vehicle text, p_from date, p_contact text default null, p_no_driver_reason text default null,
  p_reason text default null, p_temporary boolean default false, p_mileage integer default null, p_notes text default null
) returns covase_assignments language plpgsql security invoker set search_path=public, pg_temp as
$$
declare lst covase_assignments; r covase_assignments; why text := nullif(btrim(coalesce(p_no_driver_reason,'')),'');
begin
  if p_vehicle is null or p_from is null then raise exception 'Choose the car and the date.'; end if;
  if p_contact is null and why is null then raise exception 'Choose who has the car, or say why nobody has it.'; end if;
  perform pg_advisory_xact_lock(hashtext('covase-dh:' || p_vehicle));
  select * into lst from covase_assignments where vehicle_id = p_vehicle and removed_at is null order by start_date desc limit 1;
  if found then
    if p_from <= lst.start_date then
      raise exception 'A handover has to be after %, when the last entry starts. To change an earlier entry, correct it instead.', to_char(lst.start_date, 'DD/MM/YYYY');
    end if;
    if lst.end_date is null or lst.end_date >= p_from then
      update covase_assignments
         set end_date = p_from - 1,
             end_reason = coalesce(nullif(btrim(coalesce(p_reason,'')),''), end_reason),
             end_mileage = coalesce(p_mileage, end_mileage)
       where id = lst.id;
    end if;
  end if;
  insert into covase_assignments (vehicle_id, contact_id, no_driver_reason, start_date, start_reason, allocation_type, start_mileage, notes)
  values (p_vehicle, p_contact, case when p_contact is null then why end, p_from, nullif(btrim(coalesce(p_reason,'')),''),
          case when p_contact is null and why ilike 'pool%' then 'pool' when coalesce(p_temporary,false) then 'temporary' else 'permanent' end,
          p_mileage, nullif(btrim(coalesce(p_notes,'')),''))
  returning * into r;
  if p_mileage is not null then
    begin
      insert into covase_mileage_readings (vehicle_id, reading_date, odometer, source) values (p_vehicle, p_from, p_mileage, 'handover');
    exception when others then null;
    end;
  end if;
  return r;
end
$$;
revoke all on function covase_handover(text, date, text, text, text, boolean, integer, text) from public, anon;
grant execute on function covase_handover(text, date, text, text, text, boolean, integer, text) to authenticated;

-- 5 ── one list of who had which car ────────────────────────────────────────────────────────
-- Allocations (leased and adopted cars) and short-hire bookings that actually ran. Dates are inclusive;
-- to_date NULL = still has it. driver_name is the formal first + last name (for reports and P11D).
-- Read with the reader's own rights (members only, as the tables beneath).
create or replace view covase_driver_history with (security_invoker = true) as
select 'allocation'::text as kind, a.id, a.vehicle_id,
       -- the vehicle form writes reg, older rows and imports registration: take whichever is there (see saveVehicle)
       covase_reg_norm(coalesce(nullif(btrim(v.reg),''), v.registration)) as reg,
       a.contact_id,
       case when a.contact_id is null then null
            else coalesce(nullif(btrim(coalesce(c.first_name,'') || ' ' || coalesce(c.last_name,'')),''), nullif(btrim(c.preferred_name),'')) end as driver_name,
       a.no_driver_reason, v.account_id, acc.company_name as client_name,
       a.start_date as from_date, a.end_date as to_date,
       a.allocation_type, a.start_reason, a.end_reason, a.start_mileage, a.end_mileage,
       null::text as job_ref, null::text as supplier, a.notes
  from covase_assignments a
  join covase_vehicles v on v.id = a.vehicle_id
  left join covase_contacts c on c.id = a.contact_id
  left join covase_accounts acc on acc.id = v.account_id
 where a.removed_at is null
union all
select 'hire'::text, h.id, h.vehicle_id, covase_reg_norm(h.vehicle_reg),
       h.driver_contact_id,
       coalesce(nullif(btrim(coalesce(c.first_name,'') || ' ' || coalesce(c.last_name,'')),''), nullif(btrim(c.preferred_name),''), nullif(btrim(h.driver),'')),
       null::text, h.client_account_id, coalesce(acc.company_name, nullif(btrim(h.customer),'')),
       h.start_date,
       case when h.hire_status = 'offhired' then coalesce(h.collection_date, h.end_date, h.start_date) end,
       'hire'::text, null::text, null::text, null::integer, null::integer,
       h.job_ref, h.supplier, null::text
  from covase_hires h
  left join covase_contacts c on c.id = h.driver_contact_id
  left join covase_accounts acc on acc.id = h.client_account_id
 where h.start_date is not null and covase_reg_usable(h.vehicle_reg)
   and (h.hire_status in ('active','offhired') or (h.hire_status = 'booked' and h.start_date <= (now() at time zone 'Europe/London')::date));
comment on view covase_driver_history is 'Who had which car, from and to: allocations plus short-hire bookings that ran. One row per stretch.';
revoke all on covase_driver_history from anon, authenticated;
grant select on covase_driver_history to authenticated;

notify pgrst, 'reload schema';

-- ROLLBACK (by hand, in this order; only sensible while the history is still empty or test data)
--   drop view if exists covase_driver_history;
--   drop function if exists covase_handover(text, date, text, text, text, boolean, integer, text), covase_driver_catch_up();
--   drop trigger if exists covase_assignments_audit on covase_assignments;
--   drop trigger if exists trg_assignment_after on covase_assignments;
--   drop trigger if exists trg_assignment_guard on covase_assignments;
--   drop function if exists covase_assignment_after(), covase_assignment_guard(), covase_vehicle_driver_refresh(text);
--   grant delete on covase_assignments to authenticated;
--   drop index if exists idx_assignments_one_active;
--   create unique index idx_assignments_one_active on covase_assignments (vehicle_id) where end_date is null;
--   alter table covase_assignments drop constraint if exists chk_assignment_holder;
--   (rows with no driver must go before:) alter table covase_assignments alter column contact_id set not null;
--   alter table covase_assignments drop constraint chk_assignment_dates, add constraint chk_assignment_dates check (end_date is null or end_date > start_date);
--   alter table covase_assignments add constraint covase_assignments_end_reason_check
--     check (end_reason = any (array['Driver swap','Driver left','Vehicle returned','Novation','End of term','Other']));
--   alter table covase_assignments drop column if exists no_driver_reason, drop column if exists start_reason, drop column if exists removed_at,
--     drop column if exists removed_by, drop column if exists removed_reason, drop column if exists created_by, drop column if exists updated_by;
--   The change log (covase_audit, covase_audit_capture, covase_actor_name) can stay: with no trigger using it, it does nothing.
