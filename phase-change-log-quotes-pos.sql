-- phase-change-log-quotes-pos.sql
-- Foundations (18 Dec 2026). The change log, switched on for quotes and purchase orders.
-- phase-change-log.sql left these two out because Remove all test data did not clear their lines;
-- this file does both halves together.
--
-- What it does
--   1. covase_audit_capture() learns three small things:
--        - a line about a quote is called by its quote number, one about a purchase order by its PO number
--        - a quote or purchase order has no test mark of its own: the line takes its vehicle's mark,
--          else its order's, else what the log last said about the record
--        - quotes go when their order goes and purchase orders when their vehicle goes. By then the
--          order or vehicle can no longer be asked, but its own line has just been written (Postgres
--          logs the parent first, then what went with it: proven in the rehearsal), so the line
--          takes the mark from what the log last said about that order or vehicle
--      Everything else in the function is as phase-change-log.sql left it. Still fails open.
--   2. Switched on for covase_quotes (the worksheet reader's own housekeeping column is left out)
--      and covase_purchase_orders.
--   3. covase_test_remove() also clears the log's lines about test quotes and test purchase orders,
--      and any line still marked test (a test record removed one at a time used to leave its lines
--      behind, hidden).
--
-- What it leaves alone: bookings, movements, fines, claims, invoices, supplier invoices, mileage
-- readings. No trigger of this file is on any of those tables. Reading the log is unchanged
-- (signed-in members, read only; test lines hidden unless the login has test data showing).
--
-- NEEDS phase-change-log.sql (live since 18 Dec 2026). This file's covase_audit_capture() and
-- covase_test_remove() are the live text from now on.
-- Idempotent. Nothing is dropped. Rollback at the bottom.
--
-- APPLIED to the live database by Claude on 18 Dec 2026 at 14:14, with Simon at his desk for the
-- connector's question. Checked straight after: both functions identical to the rehearsed text, the
-- two triggers on, nothing else different, no row changed.

-- 1 ── the capture function ──────────────────────────────────────────────────────────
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
    lbl := coalesce(nullif(snap ->> 'job_ref',''), nullif(snap ->> 'order_ref',''), nullif(snap ->> 'quote_no',''), nullif(snap ->> 'po_number',''),
                    nullif(snap ->> 'reg',''), nullif(snap ->> 'registration',''),
                    nullif(snap ->> 'company_name',''), nullif(btrim(concat_ws(' ', snap ->> 'first_name', snap ->> 'last_name')),''));

    -- a made-up test record? its own mark; else its vehicle's; else its order's; else, when that vehicle or
    -- order has just gone (and taken this record with it), what the log last said about it; else what the
    -- log last said about the record itself
    if snap ? 'is_test' then tst := (snap ->> 'is_test')::boolean;
    else
      if snap ? 'vehicle_id' then
        select v.is_test into tst from covase_vehicles v where v.id = snap ->> 'vehicle_id';
        if tst is null then select a.is_test into tst from covase_audit a where a.table_name = 'covase_vehicles' and a.record_id = snap ->> 'vehicle_id' order by a.id desc limit 1; end if;
      end if;
      if tst is null and snap ? 'order_id' then
        select o.is_test into tst from covase_orders o where o.id = snap ->> 'order_id';
        if tst is null then select a.is_test into tst from covase_audit a where a.table_name = 'covase_orders' and a.record_id = snap ->> 'order_id' order by a.id desc limit 1; end if;
      end if;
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
    -- the change log must never be the reason a save fails
    null;
  end;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;
comment on function covase_audit_capture() is 'Writes one covase_audit row per change. Trigger arguments name fields to leave out. Fails open: if the log write errors, the save it was logging still succeeds.';

-- 2 ── switched on for quotes and purchase orders ────────────────────────────────────
-- quotes: worksheet_values is the reader's own note of what it found and what was left out; the
-- boxes it fills are logged in their own right
create or replace trigger covase_quotes_audit after insert or update or delete on covase_quotes for each row execute function covase_audit_capture('worksheet_values');
create or replace trigger covase_purchase_orders_audit after insert or update or delete on covase_purchase_orders for each row execute function covase_audit_capture();

-- 3 ── removing the test data clears these lines too ─────────────────────────────────
-- (phase-agreements.sql's function, with quotes, purchase orders and every line marked test added)
create or replace function covase_test_remove(p_confirm text) returns jsonb language plpgsql security definer set search_path=public, pg_temp as
$$
declare st jsonb; n_block int; asg text[]; agr text[]; veh text[]; ords text[]; cons text[]; accs text[]; qts text[]; pos text[];
begin
  if not covase_is_global_admin() then raise exception 'Only Simon can remove the test data.'; end if;
  if coalesce(p_confirm, '') <> 'REMOVE' then raise exception 'Type REMOVE to confirm.'; end if;
  select count(*) into n_block from covase_test_blockers();
  if n_block > 0 then
    raise exception 'Nothing was removed: % real record(s) are attached to test data. Move them off it first.', n_block;
  end if;
  st := covase_test_status();
  perform set_config('covase.test_fn', '1', true);

  select coalesce(array_agg(id), '{}') into veh  from covase_vehicles where is_test;
  select coalesce(array_agg(id), '{}') into ords from covase_orders   where is_test;
  select coalesce(array_agg(id), '{}') into cons from covase_contacts where is_test;
  select coalesce(array_agg(id), '{}') into accs from covase_accounts where is_test;
  select coalesce(array_agg(id), '{}') into asg  from covase_assignments where vehicle_id = any(veh);
  select coalesce(array_agg(id), '{}') into agr  from covase_agreements  where vehicle_id = any(veh);
  select coalesce(array_agg(id), '{}') into qts  from covase_quotes          where order_id   = any(ords);
  select coalesce(array_agg(id), '{}') into pos  from covase_purchase_orders where vehicle_id = any(veh);

  delete from covase_assignments where id = any(asg);
  delete from covase_agreements  where id = any(agr);
  -- files filed on test records: the file stays in storage, the record of it is retired
  update covase_documents d set deleted_at = now()
   where d.deleted_at is null and d.id in (
     select l.document_id from covase_document_links l
      where (l.record_type = 'vehicle' and l.record_id in (select id from covase_vehicles where is_test))
         or (l.record_type = 'order'   and l.record_id in (select id from covase_orders   where is_test))
         or (l.record_type = 'contact' and l.record_id in (select id from covase_contacts where is_test))
         or (l.record_type = 'account' and l.record_id in (select id from covase_accounts where is_test)));
  -- vehicles take their purchase orders and mileage readings; orders take their quotes;
  -- accounts take their other addresses
  delete from covase_vehicles where is_test;
  delete from covase_orders   where is_test;
  delete from covase_contacts where is_test;
  delete from covase_accounts where is_test;
  -- the change log's lines about test records go with them (made-up records, made-up history)
  if to_regclass('public.covase_audit') is not null then
    delete from covase_audit
     where is_test
        or (table_name = 'covase_assignments'     and record_id = any(asg))
        or (table_name = 'covase_agreements'      and record_id = any(agr))
        or (table_name = 'covase_vehicles'        and record_id = any(veh))
        or (table_name = 'covase_orders'          and record_id = any(ords))
        or (table_name = 'covase_contacts'        and record_id = any(cons))
        or (table_name = 'covase_accounts'        and record_id = any(accs))
        or (table_name = 'covase_quotes'          and record_id = any(qts))
        or (table_name = 'covase_purchase_orders' and record_id = any(pos));
  end if;
  update covase_profiles set show_test = false where show_test;
  perform set_config('covase.test_fn', '', true);
  return jsonb_build_object('removed', st->'counts');
end
$$;
revoke all on function covase_test_remove(text) from public, anon;
grant execute on function covase_test_remove(text) to authenticated;

-- ROLLBACK (leaves the lines already written; with no trigger they simply stop growing)
--   drop trigger if exists covase_quotes_audit on covase_quotes;
--   drop trigger if exists covase_purchase_orders_audit on covase_purchase_orders;
--   then re-run covase_audit_capture() from phase-change-log.sql and covase_test_remove() from
--   phase-agreements.sql.
