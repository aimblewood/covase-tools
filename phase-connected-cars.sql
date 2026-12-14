-- ══════════════════════════════════════════════════════════════════════════
-- phase-connected-cars.sql — somewhere to keep connected-car data on a vehicle
-- Simon, 14 Dec 2026.  Groundwork for the link to Alan's Orbis (connected-car
-- telemetry, bought per car per month through High Mobility).  Nothing here
-- talks to Orbis; it only gives the data a home on the vehicle record.
--
--   covase_vehicles.connected_car    is this car connected in Orbis (yes / no)
--   covase_vehicles.connected_info   who marked it and when; later, what the
--                                    car can report (varies by maker)
--   covase_vehicle_readings          one row per value a car reported.  Generic
--                                    on purpose: data_point is free text, so a
--                                    maker that offers more points needs no new
--                                    columns.
--   covase_vehicle_latest_readings   newest row per vehicle and data point.
--
-- Alan's rule (his handoff note, 7 Dec 2026): a mileage or emissions figure is
-- never shown without its source.  So `source` is compulsory and limited to
-- car / manual / projected / assumed / unknown, and `taken_at` is when the car
-- reported the value, kept apart from `fetched_at` (when we asked).
--
-- Units: Orbis sends kilometres and levels of 0.0–1.0.  Convert ONCE, where the
-- value is fetched, and store what staff read: miles and per cent.  `unit` says
-- which, on every row.
--
-- Members can READ readings; nothing in the browser can write them (no write
-- policy, no write grant) — they arrive through a server function with the
-- service key, so the history cannot be edited from a screen.  A mileage typed
-- by hand goes in covase_mileage_readings as before.
--
-- Idempotent.  Rollback at the bottom.
-- ══════════════════════════════════════════════════════════════════════════

alter table covase_vehicles add column if not exists connected_car boolean not null default false;
alter table covase_vehicles add column if not exists connected_info jsonb not null default '{}'::jsonb;

create table if not exists covase_vehicle_readings (
  id          bigint generated always as identity primary key,
  vehicle_id  text not null references covase_vehicles(id) on delete cascade,
  data_point  text not null,                -- e.g. odometer, battery_level, fuel_level, estimated_range
  value_num   numeric,                      -- the value when it is a number
  value_text  text,                         -- the value when it is not (a warning, a state)
  unit        text,                         -- mi, %, bar, kWh …  as stored, after conversion
  taken_at    timestamptz not null,         -- when the car reported it
  source      text not null default 'unknown'
              check (source in ('car','manual','projected','assumed','unknown')),
  provider    text not null default 'orbis',
  fetched_at  timestamptz not null default now(),
  fetched_by  text,
  raw         jsonb,                        -- what arrived, untouched
  constraint covase_vehicle_readings_value check (value_num is not null or value_text is not null),
  constraint covase_vehicle_readings_once unique (vehicle_id, data_point, taken_at, source)
);
create index if not exists covase_vehicle_readings_latest on covase_vehicle_readings (vehicle_id, data_point, taken_at desc);

alter table covase_vehicle_readings enable row level security;
drop policy if exists covase_vehicle_readings_read on covase_vehicle_readings;
create policy covase_vehicle_readings_read on covase_vehicle_readings for select to authenticated using (covase_is_member());
revoke all on covase_vehicle_readings from anon, authenticated;
grant select on covase_vehicle_readings to authenticated;

create or replace view covase_vehicle_latest_readings with (security_invoker = true) as
  select distinct on (vehicle_id, data_point) *
  from covase_vehicle_readings
  order by vehicle_id, data_point, taken_at desc, fetched_at desc;
revoke all on covase_vehicle_latest_readings from anon, authenticated;
grant select on covase_vehicle_latest_readings to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='covase_vehicle_readings') then
    alter publication supabase_realtime add table covase_vehicle_readings;
  end if;
end $$;

-- ── Rollback ──────────────────────────────────────────────────────────────
-- alter publication supabase_realtime drop table covase_vehicle_readings;
-- drop view if exists covase_vehicle_latest_readings;
-- drop table if exists covase_vehicle_readings;
-- alter table covase_vehicles drop column if exists connected_info;
-- alter table covase_vehicles drop column if exists connected_car;
