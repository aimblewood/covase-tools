-- phase-agreements.sql
-- Foundations, part 4 (17 Dec 2026). From the design Simon agreed: "The agreement is separate from the
-- car ... an extension is a new agreement on the same car and the history stays intact."
--
-- What it does
--   1. covase_agreements: one row per agreement on a car (client, funder, method, term, mileage,
--      rentals, fees, start, end). An extension is a NEW row that takes over from a date; so is an amend
--      (mileage or rentals re-written mid-term). The earlier row ends the day before and is kept.
--        - never deleted from the browser: a wrong extension or amend is stamped removed_at / by / reason
--          and the agreement it followed carries on
--        - one agreement for any day, one still running at a time (refused in plain words)
--        - who made and last changed it is stamped by the database; the change log is on
--   2. The vehicle keeps its lease columns and the database keeps them in step, the same way hire cars
--      and driver history work, so no existing screen has to change:
--        - agreement -> vehicle: the vehicle shows the agreement that covers today (else the one still
--          to start, else the last one). Writes funder, funder's reference, term, mileage, rentals,
--          fees, renewal_date, lease_start_date, lease_end_date. NEVER delivery_date, de_hire_date,
--          account_id, status or stage.
--        - vehicle -> agreement: a lease car with terms and no agreement gets its first one made from
--          its columns; a later change to a lease box on the vehicle form corrects the agreement in
--          force; delivery_date is the start of the FIRST agreement; de_hire_date ends the last one.
--   3. covase_agreement_change(...): extend or amend in one go. covase_agreement_remove(...): take a
--      wrong one off. covase_agreement_catch_up(): brings an agreement dated ahead into effect.
--   4. Test data: an agreement is test when its car is (a tenth hiding rule, through the vehicle);
--      removal takes them; the test fleet gains made-up examples of an extension and an amend.
--   5. Every lease car that already has terms gets its agreement.
--
-- LEAVES ALONE: short-hire cars (origin 'hired') are never touched: the vehicle trigger is not even
-- called for them, and an agreement on one is refused. Bookings, movements, fines, invoices: nothing.
-- The vehicle trigger swallows its own errors, so a vehicle can never fail to save because of this.
--
-- NEEDS phase-hire-cars-in-fleet.sql, phase-driver-history.sql (the change log, covase_actor_name) and
-- phase-test-fleet.sql (covase_test_visible and the test functions re-stated in section 6).
-- Idempotent. Rollback at the bottom.

-- 1 ── the table ─────────────────────────────────────────────────────────────────────
create table if not exists covase_agreements (
  id                  text primary key default ('agr-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)),
  vehicle_id          text not null references covase_vehicles(id) on delete restrict,
  account_id          text references covase_accounts(id) on delete set null,
  funder_id           text references covase_accounts(id) on delete restrict,
  order_id            text references covase_orders(id) on delete set null,
  quote_id            text references covase_quotes(id) on delete set null,
  follows_id          text references covase_agreements(id) on delete set null,
  kind                text not null default 'new',
  funder_ref          text,
  funding_method      text,
  contract_type       text,
  term_months         integer,
  annual_mileage      integer,
  contract_mileage    integer,
  payment_profile     text,
  vat_type            text,
  finance_rental      numeric,
  service_rental      numeric,
  excess_mileage_ppm  numeric,
  initial_payment     numeric,
  final_payment       numeric,
  driver_contribution numeric,
  commissions         numeric,
  setup_fee           numeric,
  management_fee      numeric,
  other_revenue       numeric,
  costs               numeric,
  start_date          date,
  end_date            date,
  ended_on            date,
  end_reason          text,
  notes               text,
  removed_at          timestamptz,
  removed_by          text,
  removed_reason      text,
  created_at          timestamptz not null default now(),
  created_by          text,
  updated_at          timestamptz not null default now(),
  updated_by          text
);
alter table covase_agreements drop constraint if exists chk_agreement_kind;
alter table covase_agreements add  constraint chk_agreement_kind check (kind in ('new','adopted','extension','amend'));
alter table covase_agreements drop constraint if exists chk_agreement_end;
alter table covase_agreements add  constraint chk_agreement_end check (end_date is null or start_date is null or end_date >= start_date);
alter table covase_agreements drop constraint if exists chk_agreement_ended;
alter table covase_agreements add  constraint chk_agreement_ended check (ended_on is null or start_date is null or ended_on >= start_date);

comment on table  covase_agreements            is 'One row per lease agreement on a car. An extension or an amend is a new row that follows the one before (follows_id); the earlier row is ended the day before and kept.';
comment on column covase_agreements.kind       is 'new (a car we supplied), adopted (a car taken on mid-agreement), extension (a new agreement on the same car: one-off amounts start empty), amend (the same agreement re-written from a date: carries every figure forward, so when adding up one-off amounts the last amend speaks for the agreement it re-wrote).';
comment on column covase_agreements.term_months is 'The term as the funder words it. On an extension: the length of the extension. On an amend: usually unchanged.';
comment on column covase_agreements.start_date is 'The day these terms take effect. NULL while the car is on order.';
comment on column covase_agreements.end_date   is 'The day the agreement is due to end (what staff call renewal). Filled with start + term when left empty.';
comment on column covase_agreements.ended_on   is 'The last day these terms actually ran: the day before an extension or amend took over, or the day the car went back. NULL = still running.';
comment on column covase_agreements.end_reason is 'Why it ended: Extended, Amended, Vehicle returned, or words from the app.';
comment on column covase_agreements.removed_at is 'A wrong extension or amend is never deleted: it is stamped here and the agreement it followed carries on.';

create index if not exists idx_agreements_vehicle on covase_agreements (vehicle_id, start_date);
create index if not exists idx_agreements_follows on covase_agreements (follows_id);
create index if not exists idx_agreements_funder  on covase_agreements (funder_id);
create index if not exists idx_agreements_account on covase_agreements (account_id);
create unique index if not exists idx_agreements_one_open on covase_agreements (vehicle_id) where ended_on is null and removed_at is null;

-- 2 ── stamps and rules ──────────────────────────────────────────────────────────────
create or replace function covase_agreement_guard() returns trigger language plpgsql security definer set search_path=public, pg_temp as
$$
declare who text; org text; c record; p covase_agreements;
begin
  who := covase_actor_name();
  new.funder_ref := nullif(btrim(new.funder_ref), '');
  if tg_op = 'INSERT' then
    new.created_by := coalesce(who, nullif(btrim(new.created_by), ''));
    new.updated_by := null;
    if new.removed_at is not null then new.removed_by := coalesce(who, new.removed_by); end if;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_at := now();
    new.updated_by := who;
    if new.vehicle_id is distinct from old.vehicle_id then
      raise exception 'An agreement cannot be moved to another car.';
    end if;
    if new.follows_id is distinct from old.follows_id then
      raise exception 'Which agreement this one follows cannot be changed. Remove it and make it again instead.';
    end if;
    if old.removed_at is not null then
      if new.removed_at is null then
        raise exception 'A removed agreement cannot be put back. Make it again with Extend or Amend.';
      end if;
      new.removed_at := old.removed_at; new.removed_by := old.removed_by;
      return new;
    end if;
    if new.removed_at is not null then
      if old.follows_id is null then
        raise exception 'This is the car''s first agreement, so it cannot be removed. Correct it instead.';
      end if;
      if exists (select 1 from covase_agreements x where x.follows_id = old.id and x.removed_at is null) then
        raise exception 'A later agreement follows this one. Remove that one first.';
      end if;
      if nullif(btrim(coalesce(new.removed_reason, '')), '') is null then
        raise exception 'Say why this agreement is being removed.';
      end if;
      new.removed_at := now(); new.removed_by := who;
      return new;
    end if;
    new.removed_by := null; new.removed_reason := null;
  end if;
  if new.removed_at is not null then return new; end if;

  -- one writer at a time per car: the vehicle's own row is the lock, so a vehicle save and an
  -- agreement change always queue in the same order
  select v.origin into org from covase_vehicles v where v.id = new.vehicle_id for no key update;
  if org = 'hired' then
    raise exception 'A short-hire car has no agreement of its own. Its terms are on its booking.';
  end if;

  -- what kind it is, and what it follows
  if new.follows_id is null then
    if new.kind not in ('new', 'adopted') then
      raise exception 'An extension or an amend has to follow an agreement. Use Extend or Amend.';
    end if;
  else
    if new.kind not in ('extension', 'amend') then
      raise exception 'An agreement that follows another is an extension or an amend.';
    end if;
    if tg_op = 'UPDATE' and new.kind is distinct from old.kind then
      raise exception 'An extension cannot be turned into an amend, or the other way round. Remove it and make it again instead.';
    end if;
    if tg_op = 'UPDATE' and new.start_date is distinct from old.start_date then
      raise exception 'The start of an extension or an amend is fixed by the agreement it follows. Remove it and make it again instead.';
    end if;
    if tg_op = 'INSERT' then
      select * into p from covase_agreements x where x.id = new.follows_id;
      if not found or p.vehicle_id <> new.vehicle_id or p.removed_at is not null then
        raise exception 'The agreement this one follows was not found on this car.';
      end if;
      if p.ended_on is null or new.start_date is null or new.start_date <> p.ended_on + 1 then
        raise exception 'An extension or an amend starts the day after the agreement it follows ends. Use Extend or Amend.';
      end if;
    end if;
  end if;
  if tg_op = 'UPDATE' and (new.ended_on is distinct from old.ended_on)
     and exists (select 1 from covase_agreements x where x.follows_id = old.id and x.removed_at is null) then
    raise exception 'A later agreement took over from this one, so when it ended cannot be changed. Remove the later one first.';
  end if;

  -- the end date: start + term unless one was given, and it moves with them while it is still that sum
  if tg_op = 'UPDATE' and new.end_date is not distinct from old.end_date and old.end_date is not null
     and old.start_date is not null and old.term_months is not null
     and old.end_date = (old.start_date + make_interval(months => old.term_months))::date
     and (new.start_date is distinct from old.start_date or new.term_months is distinct from old.term_months) then
    new.end_date := null;
  end if;
  if new.end_date is null and new.start_date is not null and new.term_months is not null then
    new.end_date := (new.start_date + make_interval(months => new.term_months))::date;
  end if;
  if new.end_date is not null and new.start_date is not null and new.end_date < new.start_date then
    raise exception 'The end date cannot be before the start date.';
  end if;
  if new.ended_on is not null and new.start_date is not null and new.ended_on < new.start_date then
    raise exception 'An agreement cannot end before it starts.';
  end if;
  if new.ended_on is null then new.end_reason := null; end if;

  -- one still running at a time, and one for any day
  if new.ended_on is null and exists (select 1 from covase_agreements x
       where x.vehicle_id = new.vehicle_id and x.id <> new.id and x.removed_at is null and x.ended_on is null) then
    raise exception 'This car already has an agreement that is still running. Use Extend or Amend to take over from it.';
  end if;
  if new.start_date is not null then
    select x.start_date, x.ended_on into c
      from covase_agreements x
     where x.vehicle_id = new.vehicle_id and x.id <> new.id and x.removed_at is null and x.start_date is not null
       and x.start_date <= coalesce(new.ended_on, 'infinity'::date)
       and coalesce(x.ended_on, 'infinity'::date) >= new.start_date
     order by x.start_date limit 1;
    if found then
      raise exception 'Those dates overlap another agreement on this car (% to %). A car has one agreement for any day.',
        to_char(c.start_date, 'DD/MM/YYYY'), coalesce(to_char(c.ended_on, 'DD/MM/YYYY'), 'now');
    end if;
  end if;
  return new;
end
$$;
drop trigger if exists trg_agreement_guard on covase_agreements;
create trigger trg_agreement_guard before insert or update on covase_agreements for each row execute function covase_agreement_guard();

-- history is never deleted from the browser
revoke all on covase_agreements from anon, authenticated;
grant select, insert, update on covase_agreements to authenticated;

-- 3 ── agreement -> vehicle: the vehicle shows the agreement in force ──────────────────────────
-- Which agreement speaks for the car today: the one that covers today, else the next to start (a car
-- on order, or an extension dated ahead), else the last one that ran.
create or replace function covase_agreement_current(vid text) returns text language sql stable security definer set search_path=public, pg_temp as
$$
  select a.id
    from covase_agreements a, (select (now() at time zone 'Europe/London')::date as today) d
   where a.vehicle_id = vid and a.removed_at is null
   order by case when a.ended_on is not null and a.ended_on < d.today then 2
                 when a.start_date is not null and a.start_date <= d.today then 0
                 else 1 end,
            case when a.start_date > d.today then a.start_date end asc nulls last,
            a.start_date desc nulls last, a.created_at desc
   limit 1
$$;
revoke all on function covase_agreement_current(text) from public, anon, authenticated;

-- Copies that agreement's terms onto the vehicle, only where they differ. true when it changed something.
create or replace function covase_agreement_mirror(vid text) returns boolean language plpgsql security definer set search_path=public, pg_temp as
$$
declare a covase_agreements; p covase_agreements; ls date; was text; hops int := 0; n int := 0;
begin
  select * into a from covase_agreements where id = covase_agreement_current(vid);
  if not found then return false; end if;
  -- the day the terms in force count from: an amend re-writes an agreement that began earlier
  ls := a.start_date; p := a;
  while p.kind = 'amend' and p.follows_id is not null and hops < 24 loop
    select * into p from covase_agreements where id = p.follows_id;
    exit when not found;
    ls := coalesce(p.start_date, ls); hops := hops + 1;
  end loop;
  was := coalesce(current_setting('covase.agr_sync', true), '');
  begin
    perform set_config('covase.agr_sync', 'a', true);   -- tells the vehicle trigger this write is ours
    update covase_vehicles v set
        funder_id = a.funder_id, funders_quote_no = a.funder_ref, funding_method = a.funding_method, contract_type = a.contract_type,
        term_months = a.term_months, annual_mileage = a.annual_mileage, contract_mileage = a.contract_mileage,
        payment_profile = a.payment_profile, vat_type = a.vat_type, finance_rental = a.finance_rental, service_rental = a.service_rental,
        excess_mileage_ppm = a.excess_mileage_ppm, initial_payment = a.initial_payment, final_payment = a.final_payment,
        driver_contribution = a.driver_contribution, commissions = a.commissions, setup_fee = a.setup_fee,
        management_fee = a.management_fee, other_revenue = a.other_revenue, costs = a.costs,
        renewal_date = a.end_date, lease_start_date = ls, lease_end_date = a.end_date
     where v.id = vid and coalesce(v.origin, 'supplied') <> 'hired'
       and (v.funder_id is distinct from a.funder_id or nullif(btrim(v.funders_quote_no), '') is distinct from a.funder_ref
         or v.funding_method is distinct from a.funding_method or v.contract_type is distinct from a.contract_type
         or v.term_months is distinct from a.term_months or v.annual_mileage is distinct from a.annual_mileage
         or v.contract_mileage is distinct from a.contract_mileage or v.payment_profile is distinct from a.payment_profile
         or v.vat_type is distinct from a.vat_type or v.finance_rental is distinct from a.finance_rental
         or v.service_rental is distinct from a.service_rental or v.excess_mileage_ppm is distinct from a.excess_mileage_ppm
         or v.initial_payment is distinct from a.initial_payment or v.final_payment is distinct from a.final_payment
         or v.driver_contribution is distinct from a.driver_contribution or v.commissions is distinct from a.commissions
         or v.setup_fee is distinct from a.setup_fee or v.management_fee is distinct from a.management_fee
         or v.other_revenue is distinct from a.other_revenue or v.costs is distinct from a.costs
         or v.renewal_date is distinct from a.end_date or v.lease_start_date is distinct from ls
         or v.lease_end_date is distinct from a.end_date);
    get diagnostics n = row_count;
    perform set_config('covase.agr_sync', was, true);
  exception when others then
    perform set_config('covase.agr_sync', was, true);
    raise;
  end;
  return n > 0;
end
$$;
revoke all on function covase_agreement_mirror(text) from public, anon, authenticated;

create or replace function covase_agreement_after() returns trigger language plpgsql security definer set search_path=public, pg_temp as
$$
begin
  -- a wrong extension or amend has just been removed: the agreement it followed carries on
  if tg_op = 'UPDATE' and new.removed_at is not null and old.removed_at is null and new.follows_id is not null then
    update covase_agreements g set ended_on = new.ended_on, end_reason = new.end_reason
     where g.id = new.follows_id and g.removed_at is null;
  end if;
  begin
    perform covase_agreement_mirror(new.vehicle_id);
  exception when others then
    raise warning 'covase_agreement_after: %', sqlerrm;
  end;
  return null;
end
$$;
drop trigger if exists trg_agreement_after on covase_agreements;
create trigger trg_agreement_after after insert or update on covase_agreements for each row execute function covase_agreement_after();

drop trigger if exists covase_agreements_audit on covase_agreements;
create trigger covase_agreements_audit after insert or update or delete on covase_agreements for each row execute function covase_audit_capture();

-- 4 ── vehicle -> agreement ──────────────────────────────────────────────────────────
-- A lease car with terms and no agreement gets its first one, made from its own columns.
create or replace function covase_agreement_ensure(vid text) returns text language plpgsql security definer set search_path=public, pg_temp as
$$
declare v covase_vehicles; nid text; gone boolean;
begin
  select * into v from covase_vehicles where id = vid for no key update;
  if not found or coalesce(v.origin, 'supplied') = 'hired' then return null; end if;
  if exists (select 1 from covase_agreements g where g.vehicle_id = vid) then return null; end if;
  if v.term_months is null and v.annual_mileage is null and v.finance_rental is null and v.service_rental is null
     and v.funder_id is null and v.order_id is null and v.quote_id is null
     and nullif(btrim(coalesce(v.funders_quote_no, '')), '') is null and nullif(btrim(coalesce(v.funding_method, '')), '') is null
     and nullif(btrim(coalesce(v.contract_type, '')), '') is null then
    return null;   -- a bare record: nothing to make an agreement from yet
  end if;
  gone := v.de_hire_date is not null and (v.delivery_date is null or v.de_hire_date >= v.delivery_date);
  insert into covase_agreements (vehicle_id, account_id, funder_id, order_id, quote_id, kind, funder_ref, funding_method, contract_type,
      term_months, annual_mileage, contract_mileage, payment_profile, vat_type, finance_rental, service_rental, excess_mileage_ppm,
      initial_payment, final_payment, driver_contribution, commissions, setup_fee, management_fee, other_revenue, costs,
      start_date, end_date, ended_on, end_reason, created_by)
  values (v.id, v.account_id, v.funder_id, v.order_id, v.quote_id, case when v.origin = 'adopted' then 'adopted' else 'new' end,
      v.funders_quote_no, v.funding_method, v.contract_type,
      v.term_months, v.annual_mileage, v.contract_mileage, v.payment_profile, v.vat_type, v.finance_rental, v.service_rental, v.excess_mileage_ppm,
      v.initial_payment, v.final_payment, v.driver_contribution, v.commissions, v.setup_fee, v.management_fee, v.other_revenue, v.costs,
      v.delivery_date,
      case when v.renewal_date is not null and (v.delivery_date is null or v.renewal_date >= v.delivery_date) then v.renewal_date end,
      case when gone then v.de_hire_date end, case when gone then 'Vehicle returned' end, 'From the vehicle record')
  returning id into nid;
  return nid;
end
$$;
revoke all on function covase_agreement_ensure(text) from public, anon, authenticated;

-- Writes the keys of p_patch onto one agreement (a JSON null empties the column). Internal.
create or replace function covase_agreement_patch(p_id text, p_patch jsonb) returns void language sql security definer set search_path=public, pg_temp as
$$
  update covase_agreements g set
      (account_id, funder_id, order_id, quote_id, kind, funder_ref, funding_method, contract_type, term_months, annual_mileage,
       contract_mileage, payment_profile, vat_type, finance_rental, service_rental, excess_mileage_ppm, initial_payment, final_payment,
       driver_contribution, commissions, setup_fee, management_fee, other_revenue, costs, start_date, end_date, ended_on, end_reason)
    = (select x.account_id, x.funder_id, x.order_id, x.quote_id, x.kind, x.funder_ref, x.funding_method, x.contract_type, x.term_months, x.annual_mileage,
              x.contract_mileage, x.payment_profile, x.vat_type, x.finance_rental, x.service_rental, x.excess_mileage_ppm, x.initial_payment, x.final_payment,
              x.driver_contribution, x.commissions, x.setup_fee, x.management_fee, x.other_revenue, x.costs, x.start_date, x.end_date, x.ended_on, x.end_reason
         from jsonb_populate_record(null::covase_agreements, to_jsonb(g) || p_patch) x)
   where g.id = p_id and p_patch is not null and p_patch <> '{}'::jsonb
$$;
revoke all on function covase_agreement_patch(text, jsonb) from public, anon, authenticated;

-- The vehicle was saved. Never called for a short-hire car. Never lets a vehicle save fail.
create or replace function covase_vehicle_agreement_sync() returns trigger language plpgsql security definer set search_path=public, pg_temp as
$$
declare
  nj jsonb; oj jsonb; m text; vk text; ak text; cur text; fst covase_agreements; g covase_agreements; bad boolean := false;
  pc jsonb := '{}'::jsonb;   -- for the agreement in force
  pf jsonb := '{}'::jsonb;   -- for the car's first agreement
  map text[] := array['account_id:account_id', 'funder_id:funder_id', 'funders_quote_no:funder_ref', 'funding_method:funding_method',
    'contract_type:contract_type', 'term_months:term_months', 'annual_mileage:annual_mileage', 'contract_mileage:contract_mileage',
    'payment_profile:payment_profile', 'vat_type:vat_type', 'finance_rental:finance_rental', 'service_rental:service_rental',
    'excess_mileage_ppm:excess_mileage_ppm', 'initial_payment:initial_payment', 'final_payment:final_payment',
    'driver_contribution:driver_contribution', 'commissions:commissions', 'setup_fee:setup_fee', 'management_fee:management_fee',
    'other_revenue:other_revenue', 'costs:costs', 'renewal_date:end_date'];
begin
  begin
    if coalesce(current_setting('covase.agr_sync', true), '') = 'a' then return null; end if;   -- our own write coming back
    if coalesce(new.origin, 'supplied') = 'hired' then return null; end if;
    if not exists (select 1 from covase_agreements x where x.vehicle_id = new.id) then
      perform covase_agreement_ensure(new.id);
      return null;
    end if;
    if tg_op = 'INSERT' then return null; end if;

    nj := to_jsonb(new); oj := to_jsonb(old);
    -- a lease box changed on the vehicle: the agreement in force is corrected, that box only
    foreach m in array map loop
      vk := split_part(m, ':', 1); ak := split_part(m, ':', 2);
      if (nj -> vk) is distinct from (oj -> vk) then pc := pc || jsonb_build_object(ak, nj -> vk); end if;
    end loop;
    -- the car's own milestones belong to its first agreement
    if new.delivery_date is distinct from old.delivery_date then pf := pf || jsonb_build_object('start_date', new.delivery_date); end if;
    if new.order_id is distinct from old.order_id then pf := pf || jsonb_build_object('order_id', new.order_id); end if;
    if new.quote_id is distinct from old.quote_id then pf := pf || jsonb_build_object('quote_id', new.quote_id); end if;
    if new.origin is distinct from old.origin then
      pf := pf || jsonb_build_object('kind', case when new.origin = 'adopted' then 'adopted' else 'new' end);
    end if;

    cur := covase_agreement_current(new.id);
    select * into fst from covase_agreements x where x.vehicle_id = new.id and x.removed_at is null and x.follows_id is null
     order by x.start_date nulls last, x.created_at limit 1;
    -- each part stands on its own: one that is refused does not hold the others back
    if fst.id is not null and pf <> '{}'::jsonb then
      begin
        perform covase_agreement_patch(fst.id, pf);
      exception when others then
        bad := true;
        raise warning 'covase_vehicle_agreement_sync % (first agreement): %', new.id, sqlerrm;
      end;
    end if;
    if cur is not null and pc <> '{}'::jsonb then
      begin
        perform covase_agreement_patch(cur, pc);
      exception when others then
        bad := true;
        raise warning 'covase_vehicle_agreement_sync % (agreement in force): %', new.id, sqlerrm;
      end;
    end if;

    -- a correction the agreement refused (an end date before the start, say): the vehicle goes back to
    -- showing what the agreement holds, so the two never disagree
    if bad then perform covase_agreement_mirror(new.id); end if;

    -- the car went back (or the date it went back was corrected, or cleared)
    if new.de_hire_date is distinct from old.de_hire_date then
      if new.de_hire_date is not null then
        select * into g from covase_agreements x where x.vehicle_id = new.id and x.removed_at is null and x.ended_on is null;
        if found then
          if g.start_date is null or g.start_date <= new.de_hire_date then
            perform covase_agreement_patch(g.id, jsonb_build_object('ended_on', new.de_hire_date, 'end_reason', 'Vehicle returned'));
          end if;
        else
          select * into g from covase_agreements x where x.vehicle_id = new.id and x.removed_at is null
             and x.end_reason = 'Vehicle returned' and x.ended_on is not distinct from old.de_hire_date
           order by x.start_date desc nulls last limit 1;
          if found and (g.start_date is null or g.start_date <= new.de_hire_date) then
            perform covase_agreement_patch(g.id, jsonb_build_object('ended_on', new.de_hire_date));
          end if;
        end if;
      else
        select * into g from covase_agreements x where x.vehicle_id = new.id and x.removed_at is null
           and x.end_reason = 'Vehicle returned' and x.ended_on is not distinct from old.de_hire_date
         order by x.start_date desc nulls last limit 1;
        if found and not exists (select 1 from covase_agreements x where x.vehicle_id = new.id and x.removed_at is null and x.ended_on is null) then
          perform covase_agreement_patch(g.id, jsonb_build_object('ended_on', null, 'end_reason', null));
        end if;
      end if;
    end if;
  exception when others then
    raise warning 'covase_vehicle_agreement_sync %: %', new.id, sqlerrm;
  end;
  return null;
end
$$;
drop trigger if exists trg_vehicle_agreement on covase_vehicles;
create trigger trg_vehicle_agreement
  after insert or update of origin, account_id, funder_id, funders_quote_no, funding_method, contract_type, term_months, annual_mileage,
    contract_mileage, payment_profile, vat_type, finance_rental, service_rental, excess_mileage_ppm, initial_payment, final_payment,
    driver_contribution, commissions, setup_fee, management_fee, other_revenue, costs, delivery_date, renewal_date, de_hire_date,
    order_id, quote_id
  on covase_vehicles for each row when (new.origin is distinct from 'hired')
  execute function covase_vehicle_agreement_sync();

-- A car with only its first agreement can still be deleted as before: that agreement holds nothing the
-- vehicle's own row does not, so it goes with the car (the change log keeps a line). A car that has
-- been extended or amended has history worth keeping, and the delete is refused.
create or replace function covase_vehicle_agreement_gone() returns trigger language plpgsql security definer set search_path=public, pg_temp as
$$
declare n int := 0;
begin
  begin
    select count(*) into n from covase_agreements x where x.vehicle_id = old.id;
    if n = 1 then
      delete from covase_agreements x where x.vehicle_id = old.id;
    end if;
  exception when others then
    raise warning 'covase_vehicle_agreement_gone: %', sqlerrm;
  end;
  if n > 1 then   -- the link between the tables would refuse it anyway; this says why
    raise exception 'This car has been extended or amended, so it cannot be deleted: its agreements are kept.';
  end if;
  return old;
end
$$;
drop trigger if exists trg_vehicle_agreement_gone on covase_vehicles;
create trigger trg_vehicle_agreement_gone before delete on covase_vehicles for each row when (old.origin is distinct from 'hired')
  execute function covase_vehicle_agreement_gone();

-- 5 ── extend, amend, remove, catch up ───────────────────────────────────────────────────
-- Run as the signed-in member, so the usual members-only and test-data rules apply.
-- p_changes: any of funder_id, funder_ref, funding_method, contract_type, term_months, annual_mileage, contract_mileage,
-- payment_profile, vat_type, finance_rental, service_rental, excess_mileage_ppm, initial_payment, final_payment,
-- driver_contribution, commissions, setup_fee, management_fee, other_revenue, costs, end_date.
--   extension: a new agreement. Carries the running terms forward (client, funder, method, type, annual mileage, VAT, rentals,
--              excess rate, driver contribution, management fee); the one-off amounts start empty. Needs a term or an end date.
--   amend:     the same agreement re-written from a date. Carries everything forward, end date included.
create or replace function covase_agreement_change(
  p_vehicle text, p_kind text, p_from date default null, p_changes jsonb default '{}'::jsonb, p_notes text default null
) returns covase_agreements language plpgsql security invoker set search_path=public, pg_temp as
$$
declare
  cur covase_agreements; r covase_agreements; frm date; ch jsonb := '{}'::jsonb; base jsonb; k text;
  allowed text[] := array['funder_id', 'funder_ref', 'funding_method', 'contract_type', 'term_months', 'annual_mileage', 'contract_mileage',
    'payment_profile', 'vat_type', 'finance_rental', 'service_rental', 'excess_mileage_ppm', 'initial_payment', 'final_payment',
    'driver_contribution', 'commissions', 'setup_fee', 'management_fee', 'other_revenue', 'costs', 'end_date'];
  carried text[] := array['account_id', 'funder_id', 'funding_method', 'contract_type', 'annual_mileage', 'vat_type', 'finance_rental',
    'service_rental', 'excess_mileage_ppm', 'driver_contribution', 'management_fee'];
begin
  if p_vehicle is null then raise exception 'Choose the car.'; end if;
  if p_kind is null or p_kind not in ('extension', 'amend') then raise exception 'Choose Extend or Amend.'; end if;
  perform 1 from covase_vehicles v where v.id = p_vehicle for no key update;
  if not found then raise exception 'That vehicle was not found.'; end if;
  select * into cur from covase_agreements g where g.vehicle_id = p_vehicle and g.removed_at is null and g.ended_on is null;
  if not found then
    raise exception 'This car has no agreement that is still running, so there is nothing to extend or amend.';
  end if;
  if cur.start_date is null then
    raise exception 'This agreement has not started yet (the car has no delivery date). Correct it instead.';
  end if;
  frm := coalesce(p_from, case when p_kind = 'extension' then cur.end_date end);
  if frm is null then raise exception 'Choose the date the new terms start.'; end if;
  if frm <= cur.start_date then
    raise exception 'The new terms have to start after %, when the current agreement started. To change that agreement itself, correct it instead.',
      to_char(cur.start_date, 'DD/MM/YYYY');
  end if;
  for k in select jsonb_object_keys(coalesce(p_changes, '{}'::jsonb)) loop
    if k = any(allowed) then ch := ch || jsonb_build_object(k, p_changes -> k); end if;
  end loop;

  if p_kind = 'extension' then
    if nullif(ch ->> 'term_months', '') is null and nullif(ch ->> 'end_date', '') is null then
      raise exception 'Say how long the extension runs: a number of months, or the date it ends.';
    end if;
    base := '{}'::jsonb;
    foreach k in array carried loop base := base || jsonb_build_object(k, to_jsonb(cur) -> k); end loop;
  else
    base := to_jsonb(cur);
    if coalesce(nullif(ch ->> 'end_date', '')::date, cur.end_date) < frm then
      raise exception 'This agreement was due to end on %, before the new terms start. Extend it instead, or give the amend a new end date.',
        to_char(coalesce(nullif(ch ->> 'end_date', '')::date, cur.end_date), 'DD/MM/YYYY');
    end if;
  end if;
  base := (base || ch || jsonb_build_object(
      'id', 'agr-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
      'vehicle_id', p_vehicle, 'follows_id', cur.id, 'kind', p_kind, 'start_date', frm,
      'order_id', null, 'quote_id', null, 'ended_on', null, 'end_reason', null,
      'notes', nullif(btrim(coalesce(p_notes, '')), ''),
      'removed_at', null, 'removed_by', null, 'removed_reason', null,
      'created_at', now(), 'created_by', null, 'updated_at', now(), 'updated_by', null));

  update covase_agreements g set ended_on = frm - 1, end_reason = case when p_kind = 'extension' then 'Extended' else 'Amended' end
   where g.id = cur.id;
  insert into covase_agreements select (jsonb_populate_record(null::covase_agreements, base)).* returning * into r;
  return r;
end
$$;
revoke all on function covase_agreement_change(text, text, date, jsonb, text) from public, anon;
grant execute on function covase_agreement_change(text, text, date, jsonb, text) to authenticated;

-- A wrong extension or amend is taken off (kept, stamped) and the agreement it followed carries on.
create or replace function covase_agreement_remove(p_id text, p_reason text) returns covase_agreements language plpgsql security invoker set search_path=public, pg_temp as
$$
declare a covase_agreements; r covase_agreements;
begin
  select * into a from covase_agreements g where g.id = p_id;
  if not found then raise exception 'That agreement was not found.'; end if;
  if a.removed_at is not null then raise exception 'That agreement has already been removed.'; end if;
  perform 1 from covase_vehicles v where v.id = a.vehicle_id for no key update;
  update covase_agreements g set removed_at = now(), removed_reason = nullif(btrim(coalesce(p_reason, '')), '')
   where g.id = p_id returning * into r;
  return r;
end
$$;
revoke all on function covase_agreement_remove(text, text) from public, anon;
grant execute on function covase_agreement_remove(text, text) to authenticated;

-- An extension or amend dated ahead reaches the vehicle only when its day comes; the fleet screens call
-- this when they load. Only cars with more than one agreement can move with the date.
create or replace function covase_agreement_catch_up() returns integer language plpgsql security definer set search_path=public, pg_temp as
$$
declare r record; n integer := 0;
begin
  if not covase_is_member() then return 0; end if;
  for r in select g.vehicle_id from covase_agreements g where g.removed_at is null group by g.vehicle_id having count(*) > 1 loop
    begin
      if covase_agreement_mirror(r.vehicle_id) then n := n + 1; end if;
    exception when others then
      raise warning 'covase_agreement_catch_up %: %', r.vehicle_id, sqlerrm;
    end;
  end loop;
  return n;
end
$$;
revoke all on function covase_agreement_catch_up() from public, anon;
grant execute on function covase_agreement_catch_up() to authenticated;

-- who may read and write
alter table covase_agreements enable row level security;
drop policy if exists covase_agreements_members on covase_agreements;
create policy covase_agreements_members on covase_agreements for all to authenticated using (covase_is_member()) with check (covase_is_member());

-- 6 ── test data ─────────────────────────────────────────────────────────────────────
-- An agreement is test when its car is: it shows only when its vehicle shows.
drop policy if exists covase_agreements_hide_test on covase_agreements;
create policy covase_agreements_hide_test on covase_agreements as restrictive for select to authenticated
  using ((select covase_test_visible()) or exists (select 1 from covase_vehicles v where v.id = vehicle_id));

-- The three functions below are phase-test-fleet.sql's, re-stated here with agreements added. This
-- file's text is the live one from now on.
create or replace function covase_test_blockers() returns table(kind text, ref text, why text) language sql stable security definer set search_path=public, pg_temp as
$$
  with ta as (select id from covase_accounts where is_test),
       tc as (select id from covase_contacts where is_test),
       tv as (select id from covase_vehicles where is_test),
       tord as (select id from covase_orders where is_test)
  select 'Booking', coalesce(h.job_ref, h.id), 'is for a test client, driver or car'
    from covase_hires h
   where h.client_account_id in (select id from ta) or h.contact_id in (select id from tc)
      or h.driver_contact_id in (select id from tc) or h.vehicle_id in (select id from tv)
  union all
  select 'Movement', coalesce(m.job_ref, m.id), 'is for a test client, supplier or car'
    from covase_movements m
   where m.client_account_id in (select id from ta) or m.supplier_account_id in (select id from ta) or m.vehicle_id in (select id from tv)
  union all
  select 'Fine', coalesce(nullif(btrim(f.issuer_ref), ''), f.id), 'is for a test client, driver or car'
    from covase_fines f
   where f.client_account_id in (select id from ta) or f.driver_contact_id in (select id from tc) or f.vehicle_id in (select id from tv)
  union all
  select 'Accident claim', coalesce(nullif(btrim(c.vehicle_reg), ''), c.id::text), 'is for a test client, driver or car'
    from covase_claims c
   where c.client_account_id in (select id from ta) or c.driver_contact_id in (select id from tc) or c.vehicle_id in (select id from tv)
  union all
  select 'Onboarding case', coalesce(o.case_ref, o.id::text), 'is for a test client or person'
    from covase_onboarding_cases o
   where o.account_id in (select id from ta) or o.contact_id in (select id from tc)
  union all
  select 'Invoice', coalesce(s.invoice_number::text, 'draft: ' || coalesce(s.title, s.id)), 'is made out to a test client'
    from covase_sales_invoices s where s.account_id in (select id from ta)
  union all
  select 'Licence check', l.id::text, 'is recorded against a test client'
    from covase_licence_billing l where l.account_id in (select id from ta)
  union all
  select 'Licence check person', coalesce(nullif(btrim(l.name), ''), l.person_key), 'is filed under a test client'
    from covase_licence_people l where l.account_id in (select id from ta)
  union all
  select 'Supplier invoice', coalesce(nullif(btrim(i.invoice_number), ''), i.id), 'is from a test company'
    from covase_invoices i where i.supplier_account_id in (select id from ta)
  union all
  select 'Outlook calendar', coalesce(o.name, o.id), 'is linked to a test client'
    from covase_outlook_calendars o where o.account_id in (select id from ta)
  union all
  select 'WhatsApp chat', coalesce(nullif(btrim(w.display_name), ''), w.phone_number), 'is linked to a test person'
    from conversation_controls w where w.contact_id in (select id from tc)
  union all
  select 'Login', coalesce(p.email, p.user_id::text), 'is a client login for a test client'
    from covase_profiles p where p.account_id in (select id from ta)
  union all
  select 'Person', btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), 'is a real record filed under a test client'
    from covase_contacts c where not c.is_test and c.account_id in (select id from ta)
  union all
  select 'Vehicle', coalesce(nullif(btrim(v.reg), ''), v.registration, v.id), 'is a real record that uses a test client, funder, dealer or driver'
    from covase_vehicles v
   where not v.is_test and (v.account_id in (select id from ta) or v.funder_id in (select id from ta)
      or v.dealer_id in (select id from ta) or v.driver_id in (select id from tc) or v.order_id in (select id from tord))
  union all
  select 'Order', o.order_ref, 'is a real record that uses a test client, funder, dealer, person or vehicle'
    from covase_orders o
   where not o.is_test and (o.account_id in (select id from ta) or o.funder_account_id in (select id from ta)
      or o.dealer_account_id in (select id from ta) or o.contact_id in (select id from tc)
      or o.driver_contact_id in (select id from tc) or o.vehicle_id in (select id from tv))
  union all
  select 'Quote', q.quote_no, 'is a real quote with a test funder'
    from covase_quotes q
   where q.order_id not in (select id from tord) and q.funder_account_id in (select id from ta)
  union all
  select 'Purchase order', p.po_number, 'is a real purchase order with a test dealer or funder'
    from covase_purchase_orders p
   where p.vehicle_id not in (select id from tv)
     and (p.dealer_account_id in (select id from ta) or p.funder_account_id in (select id from ta) or p.order_id in (select id from tord))
  union all
  select 'Driver history entry', coalesce(nullif(btrim(v.reg), ''), v.registration, v.id), 'is on a real car and names a test person'
    from covase_assignments a join covase_vehicles v on v.id = a.vehicle_id
   where not v.is_test and a.contact_id in (select id from tc)
  union all
  select 'Agreement', coalesce(nullif(btrim(v.reg), ''), v.registration, v.id), 'is on a real car and names a test client, funder, order or quote'
    from covase_agreements g join covase_vehicles v on v.id = g.vehicle_id
   where not v.is_test and (g.account_id in (select id from ta) or g.funder_id in (select id from ta) or g.order_id in (select id from tord)
      or g.quote_id in (select q.id from covase_quotes q where q.order_id in (select id from tord)))
$$;
revoke all on function covase_test_blockers() from public, anon, authenticated;

create or replace function covase_test_status() returns jsonb language plpgsql stable security definer set search_path=public, pg_temp as
$$
declare j jsonb; b jsonb;
begin
  if not covase_is_member() then raise exception 'Sign in first.'; end if;
  select jsonb_build_object(
    'clients',  (select count(*) from covase_accounts where is_test and type = 'client'),
    'others',   (select count(*) from covase_accounts where is_test and type <> 'client'),
    'people',   (select count(*) from covase_contacts where is_test),
    'vehicles', (select count(*) from covase_vehicles where is_test),
    'orders',   (select count(*) from covase_orders where is_test),
    'quotes',   (select count(*) from covase_quotes q join covase_orders o on o.id = q.order_id where o.is_test),
    'pos',      (select count(*) from covase_purchase_orders p join covase_vehicles v on v.id = p.vehicle_id where v.is_test),
    'entries',  (select count(*) from covase_assignments a join covase_vehicles v on v.id = a.vehicle_id where v.is_test),
    'readings', (select count(*) from covase_mileage_readings m join covase_vehicles v on v.id = m.vehicle_id where v.is_test),
    'agreements', (select count(*) from covase_agreements g join covase_vehicles v on v.id = g.vehicle_id where v.is_test)
  ) into j;
  select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'ref', x.ref, 'why', x.why)), '[]'::jsonb)
    into b from (select * from covase_test_blockers() limit 60) x;
  return jsonb_build_object(
    'exists', exists (select 1 from covase_accounts where is_test) or exists (select 1 from covase_vehicles where is_test)
           or exists (select 1 from covase_contacts where is_test) or exists (select 1 from covase_orders where is_test),
    'shown', covase_test_visible(),
    'can_add', covase_is_admin(),
    'can_remove', covase_is_global_admin(),
    'counts', j,
    'blockers', b);
end
$$;
revoke all on function covase_test_status() from public, anon;
grant execute on function covase_test_status() to authenticated;

create or replace function covase_test_remove(p_confirm text) returns jsonb language plpgsql security definer set search_path=public, pg_temp as
$$
declare st jsonb; n_block int; asg text[]; agr text[]; veh text[]; ords text[]; cons text[]; accs text[];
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
  delete from covase_vehicles where is_test;   -- takes their purchase orders and mileage readings
  delete from covase_orders   where is_test;   -- takes their quotes
  delete from covase_contacts where is_test;
  delete from covase_accounts where is_test;   -- takes their other addresses
  -- the change log's lines about test records go with them (made-up records, made-up history)
  if to_regclass('public.covase_audit') is not null then
    delete from covase_audit
     where (table_name = 'covase_assignments' and record_id = any(asg))
        or (table_name = 'covase_agreements'  and record_id = any(agr))
        or (table_name = 'covase_vehicles'    and record_id = any(veh))
        or (table_name = 'covase_orders'      and record_id = any(ords))
        or (table_name = 'covase_contacts'    and record_id = any(cons))
        or (table_name = 'covase_accounts'    and record_id = any(accs));
  end if;
  update covase_profiles set show_test = false where show_test;
  perform set_config('covase.test_fn', '', true);
  return jsonb_build_object('removed', st->'counts');
end
$$;
revoke all on function covase_test_remove(text) from public, anon;
grant execute on function covase_test_remove(text) to authenticated;

-- Made-up examples on the test fleet, so the screens have something to show: a formal extension on a
-- car that ran past its end date (another past-its-end car is left alone on purpose), an extension
-- agreed ahead for a car about to end, and a mileage amend on the car running furthest over its
-- allowance. Each is made once.
create or replace function covase_test_agreement_examples() returns integer language plpgsql security definer set search_path=public, pg_temp as
$$
declare today date := (now() at time zone 'Europe/London')::date; g covase_agreements; n integer := 0; rate numeric; nm integer; frm date;
begin
  -- 1. a formal extension, already running
  begin
    if not exists (select 1 from covase_agreements a join covase_vehicles v on v.id = a.vehicle_id
                    where v.is_test and a.removed_at is null and a.kind = 'extension' and a.start_date <= today) then
      select a.* into g from covase_agreements a join covase_vehicles v on v.id = a.vehicle_id
       where v.is_test and v.status = 'active' and a.removed_at is null and a.ended_on is null and a.follows_id is null
         and a.start_date is not null and a.end_date < today
         and not exists (select 1 from covase_agreements x where x.vehicle_id = a.vehicle_id and x.id <> a.id)
       order by v.id desc limit 1;
      if found then
        perform covase_agreement_change(g.vehicle_id, 'extension', g.end_date,
          jsonb_build_object('term_months', 12, 'finance_rental', round(g.finance_rental * 0.92), 'funder_ref', coalesce(g.funder_ref, 'MQ') || '/EXT'),
          'Test data. Formal extension for 12 months at a lower rental.');
        n := n + 1;
      end if;
    end if;
  exception when others then raise warning 'covase_test_agreement_examples 1: %', sqlerrm;
  end;
  -- 2. an extension agreed ahead: it takes over when the current agreement ends
  begin
    if not exists (select 1 from covase_agreements a join covase_vehicles v on v.id = a.vehicle_id
                    where v.is_test and a.removed_at is null and a.kind = 'extension' and a.start_date > today) then
      select a.* into g from covase_agreements a join covase_vehicles v on v.id = a.vehicle_id
       where v.is_test and v.status = 'active' and a.removed_at is null and a.ended_on is null and a.follows_id is null
         and a.start_date is not null and a.end_date between today + 14 and today + 75
         and not exists (select 1 from covase_agreements x where x.vehicle_id = a.vehicle_id and x.id <> a.id)
       order by a.end_date, v.id limit 1;
      if found then
        perform covase_agreement_change(g.vehicle_id, 'extension', g.end_date,
          jsonb_build_object('term_months', 6, 'funder_ref', coalesce(g.funder_ref, 'MQ') || '/EXT'),
          'Test data. Extension agreed ahead: six more months on the same rentals.');
        n := n + 1;
      end if;
    end if;
  exception when others then raise warning 'covase_test_agreement_examples 2: %', sqlerrm;
  end;
  -- 3. a mileage amend, on the mid-term car running furthest over its allowance
  begin
    if not exists (select 1 from covase_agreements a join covase_vehicles v on v.id = a.vehicle_id
                    where v.is_test and a.removed_at is null and a.kind = 'amend') then
      select a.* into g from covase_agreements a join covase_vehicles v on v.id = a.vehicle_id
        join lateral (select r.odometer, r.reading_date from covase_mileage_readings r where r.vehicle_id = v.id
                       order by r.reading_date desc, r.odometer desc limit 1) m on true
       where v.is_test and v.status = 'active' and a.removed_at is null and a.ended_on is null and a.follows_id is null
         and a.start_date <= today - 270 and a.end_date >= today + 270 and coalesce(a.annual_mileage, 0) > 0
         and m.reading_date > a.start_date + 60
         and not exists (select 1 from covase_agreements x where x.vehicle_id = a.vehicle_id and x.id <> a.id)
       order by (m.odometer::numeric / greatest(m.reading_date - a.start_date, 1) * 365) / a.annual_mileage desc, v.id limit 1;
      if found then
        select m.odometer::numeric / greatest(m.reading_date - g.start_date, 1) * 365 into rate
          from (select r.odometer, r.reading_date from covase_mileage_readings r where r.vehicle_id = g.vehicle_id
                 order by r.reading_date desc, r.odometer desc limit 1) m;
        nm := greatest((ceil(coalesce(rate, 0) / 1000.0) * 1000)::integer, g.annual_mileage + 2000);
        frm := (date_trunc('month', today::timestamp) - interval '2 months')::date;
        perform covase_agreement_change(g.vehicle_id, 'amend', frm,
          jsonb_build_object('annual_mileage', nm, 'finance_rental', round(g.finance_rental * 1.06), 'service_rental', round(g.service_rental * 1.12),
                             'funder_ref', coalesce(g.funder_ref, 'MQ') || '/A1'),
          'Test data. Mileage amend from ' || to_char(g.annual_mileage, 'FM999,999') || ' to ' || to_char(nm, 'FM999,999') || ' miles a year.');
        n := n + 1;
      end if;
    end if;
  exception when others then raise warning 'covase_test_agreement_examples 3: %', sqlerrm;
  end;
  return n;
end
$$;
revoke all on function covase_test_agreement_examples() from public, anon, authenticated;

-- "Add the test fleet" now also makes those examples. The fleet itself is still built by
-- phase-test-fleet.sql's function, untouched: it is renamed covase_test_add_fleet() and called from a
-- thin covase_test_add(). Safe to run again, and safe if phase-test-fleet.sql is run again first.
do $$
begin
  if to_regprocedure('public.covase_test_add()') is not null
     and position('covase_test_add_fleet' in (select p.prosrc from pg_proc p where p.oid = to_regprocedure('public.covase_test_add()'))) = 0 then
    if to_regprocedure('public.covase_test_add_fleet()') is not null then drop function covase_test_add_fleet(); end if;
    alter function covase_test_add() rename to covase_test_add_fleet;
  end if;
end
$$;
revoke all on function covase_test_add_fleet() from public, anon, authenticated;

create or replace function covase_test_add() returns jsonb language plpgsql security definer set search_path=public, pg_temp as
$$
begin
  perform covase_test_add_fleet();   -- admins only, refuses when a fleet is already there; makes each car's agreement as it goes
  begin
    perform covase_test_agreement_examples();
  exception when others then
    raise warning 'covase_test_add examples: %', sqlerrm;
  end;
  return covase_test_status();
end
$$;
revoke all on function covase_test_add() from public, anon;
grant execute on function covase_test_add() to authenticated;

-- 7 ── every lease car that already has terms gets its agreement ─────────────────────────────
do $$
declare r record; made int := 0; failed int := 0;
begin
  for r in select v.id from covase_vehicles v
            where coalesce(v.origin, 'supplied') <> 'hired' and not exists (select 1 from covase_agreements g where g.vehicle_id = v.id)
            order by v.id loop
    begin
      if covase_agreement_ensure(r.id) is not null then made := made + 1; end if;
    exception when others then
      failed := failed + 1;
      raise warning 'agreement not made for %: %', r.id, sqlerrm;
    end;
  end loop;
  raise notice 'agreements made: %, not made: %', made, failed;
  if exists (select 1 from covase_vehicles where is_test) then
    raise notice 'test examples made: %', covase_test_agreement_examples();
  end if;
end
$$;

-- live updates for open screens
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'covase_agreements') then
    alter publication supabase_realtime add table covase_agreements;
  end if;
end
$$;

notify pgrst, 'reload schema';

-- ── rollback ──────────────────────────────────────────────────────────────────────────
-- The vehicles keep the terms of the agreement in force, so dropping this loses the history of
-- extensions and amends and nothing else. renewal_date / lease_start_date / lease_end_date written on
-- vehicles stay as they are. In this order:
--   drop trigger if exists trg_vehicle_agreement on covase_vehicles;
--   drop trigger if exists trg_vehicle_agreement_gone on covase_vehicles;
--   drop function if exists covase_test_add();
--   alter function covase_test_add_fleet() rename to covase_test_add;
--   then run phase-test-fleet.sql again: it puts covase_test_blockers, covase_test_status, covase_test_remove and
--   covase_test_add back as they were, without agreements. Then:
--   delete from covase_audit where table_name = 'covase_agreements';
--   drop function if exists covase_agreement_change(text, text, date, jsonb, text), covase_agreement_remove(text, text);
--   drop table if exists covase_agreements;      (takes its triggers, rules and the realtime entry with it)
--   drop function if exists covase_test_agreement_examples(), covase_agreement_catch_up(), covase_vehicle_agreement_gone(),
--                           covase_vehicle_agreement_sync(), covase_agreement_patch(text, jsonb), covase_agreement_ensure(text),
--                           covase_agreement_after(), covase_agreement_mirror(text), covase_agreement_current(text), covase_agreement_guard();
--   notify pgrst, 'reload schema';
