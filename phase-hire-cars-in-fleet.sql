-- phase-hire-cars-in-fleet.sql
-- Foundations, part 1 (16 Dec 2026). Simon: short-hire cars "are part of the fleet, just not the
-- leased fleet. they need to be fully visible alongside all the other vehicles even though they
-- have their own different origin and processes."
--
-- What it does
--   1. covase_vehicles.origin  = supplied | adopted | hired   (every existing row = supplied)
--      covase_vehicles.hire_supplier = the supplier's name, for a hired car
--   2. covase_hires.vehicle_id and covase_movements.vehicle_id  (jobs linked to the vehicle by record)
--   3. A hire car gets ONE vehicle record as soon as its booking has a usable registration.
--      The record is kept in step with its bookings by triggers on covase_hires:
--        status   active   = a booking for it is on hire now
--                 ordered  = booked, not out yet
--                 returned = every booking is off-hired or cancelled
--        client, driver, supplier, make / model, fuel, P11D, CO2, dates = from the booking that
--        speaks for the car (on hire now, else booked, else the most recent).
--      Nothing is typed twice and nothing on the booking is changed except vehicle_id.
--   4. Movements and fines are linked to a vehicle when exactly one vehicle has that registration
--      (unique match or refuse). They never create a vehicle.
--
-- WHEN TO RUN: only once the screens that know about origin are live (js/40-hire-cars.js and the
-- origin checks in 05 / 11 / 12). Run before that and the old Lease fleet board shows every hire car.
-- Proven 16 Dec 2026 in one rolled-back run on the live database: 137 hire cars, 145 of 158 bookings linked.
--
-- Safety: every trigger body is wrapped so that a failure in here can never stop a booking,
-- movement or fine from saving; the worst case is a missing link.
-- Idempotent. Rollback at the bottom.

-- 1 ── columns ────────────────────────────────────────────────────────────────────────────────
alter table covase_vehicles add column if not exists origin text not null default 'supplied';
do $$ begin
  if not exists (select 1 from pg_constraint where conname='covase_vehicles_origin_check') then
    alter table covase_vehicles add constraint covase_vehicles_origin_check check (origin in ('supplied','adopted','hired'));
  end if;
end $$;
alter table covase_vehicles add column if not exists hire_supplier text;
alter table covase_hires     add column if not exists vehicle_id text references covase_vehicles(id) on delete set null;
alter table covase_movements add column if not exists vehicle_id text references covase_vehicles(id) on delete set null;
create index if not exists idx_hires_vehicle     on covase_hires(vehicle_id);
create index if not exists idx_movements_vehicle on covase_movements(vehicle_id);
create index if not exists idx_vehicles_origin   on covase_vehicles(origin);

-- 2 ── small helpers ──────────────────────────────────────────────────────────────────────────
create or replace function covase_reg_norm(t text) returns text language sql immutable as
$$ select upper(regexp_replace(coalesce(t,''),'[^A-Za-z0-9]','','g')) $$;

-- a registration worth making a record for: letters and digits, 4-10 long, not TBC / TBA
create or replace function covase_reg_usable(t text) returns boolean language sql immutable as
$$ select covase_reg_norm(t) ~ '[0-9]' and covase_reg_norm(t) ~ '[A-Z]'
      and length(covase_reg_norm(t)) between 4 and 10 and covase_reg_norm(t) !~ '^(TBC|TBA)' $$;

create index if not exists idx_vehicles_reg_norm on covase_vehicles (covase_reg_norm(registration));
-- the table has two registration columns (the vehicle form writes reg, imports and older rows registration): match on either
create index if not exists idx_vehicles_reg_norm2 on covase_vehicles (covase_reg_norm(reg));

-- bookings spell fuel many ways; vehicles allow only a fixed list
create or replace function covase_fuel_std(t text) returns text language sql immutable as
$$ select case when t is null or btrim(t)='' then null
     when t ~* 'phev|plug'      then 'PHEV'
     when t ~* 'hybrid'         then 'Hybrid'
     when t ~* 'electric|bev'   then 'Electric'
     when t ~* 'diesel'         then 'Diesel'
     when t ~* 'petrol'         then 'Petrol'
     when t ~* 'hydrogen'       then 'Hydrogen'
     else null end $$;

create or replace function covase_make_of(t text) returns text language sql immutable as
$$ select case when t is null or btrim(t)='' then null
     when btrim(t) ~* '^(land rover|alfa romeo|aston martin|mercedes benz)(\s|$)' then substring(btrim(t) from '^(\S+\s+\S+)')
     else split_part(btrim(t),' ',1) end $$;
create or replace function covase_model_of(t text) returns text language sql immutable as
$$ select nullif(btrim(substr(btrim(coalesce(t,'')), length(coalesce(covase_make_of(t),''))+1)),'') $$;

-- the one vehicle with this registration, or NULL when there is none or more than one
create or replace function covase_vehicle_by_reg(t text) returns text language plpgsql stable security definer set search_path=public as
$$ declare n text; cnt int; vid text;
begin
  if not covase_reg_usable(t) then return null; end if;
  n := covase_reg_norm(t);
  select count(*), min(id) into cnt, vid from covase_vehicles where covase_reg_norm(registration)=n or covase_reg_norm(reg)=n;
  if cnt=1 then return vid; end if;
  return null;
end $$;
-- only the triggers below use it (they run as the owner); it must not be callable from the browser
revoke all on function covase_vehicle_by_reg(text) from public, anon, authenticated;

-- 3 ── a hire car's record follows its bookings ───────────────────────────────────────────────
create or replace function covase_hire_vehicle_refresh(vid text) returns void language plpgsql security definer set search_path=public as
$$ declare v covase_vehicles%rowtype; h covase_hires%rowtype; st text; acc text; drv text; nm text; mk text; md text; fu text; p11 numeric; co2 int; cc int; ev numeric; dor date; dd date; dh date;
begin
  select * into v from covase_vehicles where id=vid;
  if not found or v.origin is distinct from 'hired' then return; end if;
  select * into h from covase_hires
   where vehicle_id=vid and coalesce(hire_status,'')<>'cancelled'
   order by case hire_status when 'active' then 0 when 'booked' then 1 when 'requested' then 1 when 'pending' then 1 else 2 end,
            start_date desc nulls last, created_at desc
   limit 1;
  if not found then
    update covase_vehicles set status='returned', updated_at=now() where id=vid and status is distinct from 'returned';
    return;
  end if;
  st  := case when h.hire_status='active' then 'active' when h.hire_status in ('pending','requested','booked') then 'ordered' else 'returned' end;
  acc := (select id from covase_accounts where id=h.client_account_id);
  drv := (select id from covase_contacts where id=h.driver_contact_id);
  nm  := coalesce(nullif(btrim(h.make_model),''), v.name);
  mk  := coalesce(covase_make_of(h.make_model), v.manufacturer);
  md  := coalesce(covase_model_of(h.make_model), v.model);
  fu  := coalesce(covase_fuel_std(h.fuel_type), v.fuel_type);
  p11 := coalesce(h.p11d_value, v.p11d_value);
  co2 := coalesce(h.co2_emissions, h.co2_gkm, v.co2_emissions);
  cc  := coalesce(h.engine_cc, v.engine_cc);
  ev  := coalesce(h.ev_range::numeric, v.ev_range);
  dor := coalesce(h.date_of_registration, v.date_of_registration);
  dd  := h.start_date;
  dh  := case when st='returned' then coalesce(h.collection_date, h.end_date) else null end;
  update covase_vehicles set
     status=st, account_id=acc, driver_id=drv, hire_supplier=h.supplier, name=nm, manufacturer=mk, model=md,
     fuel_type=fu, p11d_value=p11, co2_emissions=co2, engine_cc=cc, ev_range=ev, date_of_registration=dor,
     delivery_date=dd, de_hire_date=dh, updated_at=now()
   where id=vid
     and (status, account_id, driver_id, hire_supplier, name, manufacturer, model, fuel_type, p11d_value, co2_emissions, engine_cc, ev_range, date_of_registration, delivery_date, de_hire_date)
         is distinct from (st, acc, drv, h.supplier, nm, mk, md, fu, p11, co2, cc, ev, dor, dd, dh);
end $$;
revoke all on function covase_hire_vehicle_refresh(text) from public, anon, authenticated;

create or replace function covase_hire_link_vehicle() returns trigger language plpgsql security definer set search_path=public as
$$ declare n text; cnt int; vid text; st text;
begin
  begin
    if tg_op='UPDATE' and new.vehicle_reg is not distinct from old.vehicle_reg and new.vehicle_id is not null then return new; end if;
    if not covase_reg_usable(new.vehicle_reg) then new.vehicle_id := null; return new; end if;
    n := covase_reg_norm(new.vehicle_reg);
    select count(*), min(id) into cnt, vid from covase_vehicles where covase_reg_norm(registration)=n or covase_reg_norm(reg)=n;
    if cnt=1 then
      new.vehicle_id := vid;
    elsif cnt=0 and coalesce(new.hire_status,'')<>'cancelled' then
      vid := 'veh-h-'||n;
      st  := case when new.hire_status='active' then 'active' when new.hire_status in ('pending','requested','booked') then 'ordered' else 'returned' end;
      insert into covase_vehicles (id, registration, reg, origin, status, source, name, hire_supplier)
      values (vid, n, n, 'hired', st, 'Short hire', nullif(btrim(new.make_model),''), new.supplier)
      on conflict (id) do nothing;
      new.vehicle_id := vid;
    else
      new.vehicle_id := null;      -- more than one vehicle with this registration: refuse
    end if;
  exception when others then
    raise warning 'covase_hire_link_vehicle: %', sqlerrm;
  end;
  return new;
end $$;

create or replace function covase_hire_after_vehicle() returns trigger language plpgsql security definer set search_path=public as
$$ begin
  begin
    if tg_op in ('INSERT','UPDATE') and new.vehicle_id is not null then perform covase_hire_vehicle_refresh(new.vehicle_id); end if;
    if tg_op='UPDATE' and old.vehicle_id is not null and old.vehicle_id is distinct from new.vehicle_id then perform covase_hire_vehicle_refresh(old.vehicle_id); end if;
    if tg_op='DELETE' and old.vehicle_id is not null then perform covase_hire_vehicle_refresh(old.vehicle_id); end if;
  exception when others then
    raise warning 'covase_hire_after_vehicle: %', sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists trg_hire_link_vehicle  on covase_hires;
drop trigger if exists trg_hire_after_vehicle on covase_hires;
create trigger trg_hire_link_vehicle  before insert or update on covase_hires for each row execute function covase_hire_link_vehicle();
create trigger trg_hire_after_vehicle after insert or update or delete on covase_hires for each row execute function covase_hire_after_vehicle();

-- 4 ── movements and fines: link only, never create ───────────────────────────────────────────
create or replace function covase_job_link_vehicle() returns trigger language plpgsql security definer set search_path=public as
$$ begin
  begin
    if tg_op='INSERT' then
      if new.vehicle_id is null then new.vehicle_id := covase_vehicle_by_reg(new.vehicle_reg); end if;
    elsif new.vehicle_id is not distinct from old.vehicle_id and new.vehicle_reg is distinct from old.vehicle_reg then
      new.vehicle_id := covase_vehicle_by_reg(new.vehicle_reg);   -- the registration changed and nobody chose a vehicle by hand
    end if;
  exception when others then
    raise warning 'covase_job_link_vehicle: %', sqlerrm;
  end;
  return new;
end $$;

drop trigger if exists trg_movement_link_vehicle on covase_movements;
drop trigger if exists trg_fine_link_vehicle     on covase_fines;
create trigger trg_movement_link_vehicle before insert or update on covase_movements for each row execute function covase_job_link_vehicle();
create trigger trg_fine_link_vehicle     before insert or update on covase_fines     for each row execute function covase_job_link_vehicle();

-- 5 ── bring the existing bookings in (run once; safe to run again) ───────────────────────────
-- The booking's own "last changed" time is left alone: its updated_at trigger is off for this one statement.
do $$ begin
  alter table covase_hires disable trigger trg_hires_updated_at;
  update covase_hires set vehicle_id = null where vehicle_id is null and covase_reg_usable(vehicle_reg);
  alter table covase_hires enable trigger trg_hires_updated_at;
end $$;
update covase_movements m set vehicle_id = covase_vehicle_by_reg(m.vehicle_reg)
 where m.vehicle_id is null and covase_vehicle_by_reg(m.vehicle_reg) is not null;
update covase_fines f set vehicle_id = covase_vehicle_by_reg(f.vehicle_reg)
 where f.vehicle_id is null and covase_vehicle_by_reg(f.vehicle_reg) is not null;

-- ROLLBACK (by hand, in this order)
--   drop trigger if exists trg_hire_link_vehicle on covase_hires;
--   drop trigger if exists trg_hire_after_vehicle on covase_hires;
--   drop trigger if exists trg_movement_link_vehicle on covase_movements;
--   drop trigger if exists trg_fine_link_vehicle on covase_fines;
--   update covase_fines set vehicle_id=null where vehicle_id like 'veh-h-%';
--   alter table covase_hires drop column if exists vehicle_id;
--   alter table covase_movements drop column if exists vehicle_id;
--   delete from covase_vehicles where origin='hired';
--   alter table covase_vehicles drop column if exists hire_supplier, drop column if exists origin;
--   drop function if exists covase_hire_link_vehicle(), covase_hire_after_vehicle(), covase_job_link_vehicle(),
--        covase_hire_vehicle_refresh(text), covase_vehicle_by_reg(text), covase_make_of(text), covase_model_of(text), covase_fuel_std(text);
--   (covase_reg_norm / covase_reg_usable: drop idx_vehicles_reg_norm and idx_vehicles_reg_norm2 first)
