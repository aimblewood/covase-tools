-- phase-test-fleet.sql
-- Test data for building the new fleet modules on (Foundations, part 3).
--
-- Simon, 16 Dec 2026: "i like the idea of building the modules first, then using some
-- placeholder data to populate and test ... when we are satisfied the system is good to go
-- and the data is clean, we blow away the test data and import over from dynamics."
--
-- What this adds
--   1. A mark, is_test, on clients / people / vehicles / orders. It is set only by the
--      functions below, or inherited when a record is made for a test client. The browser
--      can never set or clear it.
--   2. Test data is HIDDEN from everyone unless they switch it on for their own login
--      (covase_profiles.show_test). Hidden means hidden in the database, so it cannot leak
--      into the booking, movement or invoice screens, the pickers, Ask or the connector.
--   3. covase_test_add()     an admin adds a made-up fleet: 3 clients, 2 funders, 3 dealers,
--                            80 people, 60 vehicles at every stage, orders, quotes, purchase
--                            orders, driver histories and mileage readings.
--      covase_test_remove()  the global admin removes every marked record and what hangs off
--                            it. It refuses, and says why, while any real record (a booking,
--                            a movement, a fine, an invoice ...) points at a test one.
--      covase_test_status()  what is there, and what would block a removal.
--      covase_test_show()    a member switches test data on or off for their own login.
--
-- What it leaves alone
--   No real record is changed. Bookings, movements, fines, claims, invoices and their
--   triggers and functions are not touched. For a login with test data off (everyone, to
--   begin with) every screen reads exactly what it read before.
--
-- Worth knowing
--   * It adds nine security rules (RESTRICTIVE select policies) on the shared clients /
--     people / vehicles / orders tables and five tables that hang off them. They only ever
--     hide rows marked is_test; with no test data they hide nothing. Dropping the nine
--     policies switches the hiding off without removing anything.
--   * Anything that reads with the service key (the Siri path of Ask, n8n) is NOT hidden
--     from test data. Test registrations carry a Q in the last three letters, VINs start
--     TESTVEH, emails end .example and phones are in the reserved drama ranges, so a test
--     record can always be told apart.
--   * An order, quote or purchase order made by hand for a test client takes the next real
--     CVO / QT / PO number.
--   * A login with test data ON can pick a test client on a real booking, movement, fine or
--     invoice. Nothing real is ever removed: covase_test_remove() lists such records and
--     refuses until they are moved off the test one.
--   * Removal also takes the change log's lines about test records (made-up records,
--     made-up history), and switches test data off on every login.
--
-- Needs phase-hire-cars-in-fleet.sql and phase-driver-history.sql first (both live).
-- Applied AFTER the screens are live (js/42-test-data.js), with Simon at his desk: it creates
-- security rules, so the Supabase connector asks him to confirm.
-- Safe to run twice. Rollback at the bottom.
--
-- Applied 17 Dec 2026.
-- SINCE phase-agreements.sql: covase_test_blockers / covase_test_status / covase_test_remove are
-- re-stated there with agreements added, and this file's covase_test_add() is renamed
-- covase_test_add_fleet() behind a thin covase_test_add() that also makes the agreement examples.
-- If this file is ever run again once that one is in, run phase-agreements.sql straight after it.

-- 1 ── the mark, and the per-login switch ──────────────────────────────────────────────
alter table covase_accounts add column if not exists is_test boolean not null default false;
alter table covase_contacts add column if not exists is_test boolean not null default false;
alter table covase_vehicles add column if not exists is_test boolean not null default false;
alter table covase_orders   add column if not exists is_test boolean not null default false;
alter table covase_profiles add column if not exists show_test boolean not null default false;
comment on column covase_accounts.is_test   is 'Test data: made up, hidden unless a login switches test data on, removed by covase_test_remove(). Set only by the test functions.';
comment on column covase_contacts.is_test   is 'Test data. Set by the test functions, or inherited when the person is added to a test client.';
comment on column covase_vehicles.is_test   is 'Test data. Set by the test functions, or inherited when the vehicle is added for a test client.';
comment on column covase_orders.is_test     is 'Test data. Set by the test functions, or inherited when the order is made for a test client.';
comment on column covase_profiles.show_test is 'This login sees test data. Switched by covase_test_show().';
create index if not exists idx_accounts_test on covase_accounts (id) where is_test;
create index if not exists idx_contacts_test on covase_contacts (id) where is_test;
create index if not exists idx_vehicles_test on covase_vehicles (id) where is_test;
create index if not exists idx_orders_test   on covase_orders   (id) where is_test;

-- The mark cannot be typed in. On a new record it is worked out (test client -> test record);
-- on a change it stays as it was. Only the functions below, which set covase.test_fn for
-- their own transaction, may say otherwise. Fails open: a save never fails because of this.
create or replace function covase_test_mark_guard() returns trigger language plpgsql security definer set search_path=public, pg_temp as
$$
declare parent boolean;
begin
  if coalesce(current_setting('covase.test_fn', true), '') = '1' then return new; end if;
  if tg_op = 'UPDATE' then
    new.is_test := old.is_test;
    return new;
  end if;
  new.is_test := false;
  begin
    if tg_table_name <> 'covase_accounts' then
      if new.account_id is not null then
        select a.is_test into parent from covase_accounts a where a.id = new.account_id;
        new.is_test := coalesce(parent, false);
      end if;
    end if;
  exception when others then
    new.is_test := false;
    raise warning 'covase_test_mark_guard: %', sqlerrm;
  end;
  return new;
end
$$;
drop trigger if exists trg_test_mark on covase_accounts;
create trigger trg_test_mark before insert or update of is_test on covase_accounts for each row execute function covase_test_mark_guard();
drop trigger if exists trg_test_mark on covase_contacts;
create trigger trg_test_mark before insert or update of is_test on covase_contacts for each row execute function covase_test_mark_guard();
drop trigger if exists trg_test_mark on covase_vehicles;
create trigger trg_test_mark before insert or update of is_test on covase_vehicles for each row execute function covase_test_mark_guard();
drop trigger if exists trg_test_mark on covase_orders;
create trigger trg_test_mark before insert or update of is_test on covase_orders for each row execute function covase_test_mark_guard();

-- 2 ── hidden unless switched on ───────────────────────────────────────────────────────
create or replace function covase_test_visible() returns boolean language sql stable security definer set search_path=public, pg_temp as
$$ select coalesce((select p.show_test from covase_profiles p where p.user_id = auth.uid() and p.active), false) $$;
revoke all on function covase_test_visible() from public, anon;
grant execute on function covase_test_visible() to authenticated;

-- RESTRICTIVE = on top of the members-only rule, never instead of it. FOR SELECT, so saving is
-- not affected; a row a login cannot see it cannot change either.
drop policy if exists covase_accounts_hide_test on covase_accounts;
create policy covase_accounts_hide_test on covase_accounts as restrictive for select to authenticated
  using (not is_test or (select covase_test_visible()));
drop policy if exists covase_contacts_hide_test on covase_contacts;
create policy covase_contacts_hide_test on covase_contacts as restrictive for select to authenticated
  using (not is_test or (select covase_test_visible()));
drop policy if exists covase_vehicles_hide_test on covase_vehicles;
create policy covase_vehicles_hide_test on covase_vehicles as restrictive for select to authenticated
  using (not is_test or (select covase_test_visible()));
drop policy if exists covase_orders_hide_test on covase_orders;
create policy covase_orders_hide_test on covase_orders as restrictive for select to authenticated
  using (not is_test or (select covase_test_visible()));

-- What hangs off them shows only when the record it hangs off shows. The inner query runs as
-- the reader, so a hidden vehicle is simply not there.
drop policy if exists covase_quotes_hide_test on covase_quotes;
create policy covase_quotes_hide_test on covase_quotes as restrictive for select to authenticated
  using ((select covase_test_visible()) or exists (select 1 from covase_orders o where o.id = order_id));
drop policy if exists covase_purchase_orders_hide_test on covase_purchase_orders;
create policy covase_purchase_orders_hide_test on covase_purchase_orders as restrictive for select to authenticated
  using ((select covase_test_visible()) or exists (select 1 from covase_vehicles v where v.id = vehicle_id));
drop policy if exists covase_assignments_hide_test on covase_assignments;
create policy covase_assignments_hide_test on covase_assignments as restrictive for select to authenticated
  using ((select covase_test_visible()) or exists (select 1 from covase_vehicles v where v.id = vehicle_id));
drop policy if exists covase_mileage_readings_hide_test on covase_mileage_readings;
create policy covase_mileage_readings_hide_test on covase_mileage_readings as restrictive for select to authenticated
  using ((select covase_test_visible()) or exists (select 1 from covase_vehicles v where v.id = vehicle_id));
drop policy if exists covase_account_addresses_hide_test on covase_account_addresses;
create policy covase_account_addresses_hide_test on covase_account_addresses as restrictive for select to authenticated
  using ((select covase_test_visible()) or exists (select 1 from covase_accounts a where a.id = account_id));

create or replace function covase_test_show(p_on boolean) returns boolean language plpgsql security definer set search_path=public, pg_temp as
$$
begin
  if not covase_is_member() then raise exception 'Sign in first.'; end if;
  update covase_profiles set show_test = coalesce(p_on, false) where user_id = auth.uid();
  return coalesce(p_on, false);
end
$$;
revoke all on function covase_test_show(boolean) from public, anon;
grant execute on function covase_test_show(boolean) to authenticated;

-- 3 ── what would stop a removal ───────────────────────────────────────────────────────
-- Any real record that points at a test one. Nothing real is ever removed: it is listed.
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
    'readings', (select count(*) from covase_mileage_readings m join covase_vehicles v on v.id = m.vehicle_id where v.is_test)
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

-- 4 ── remove it all ───────────────────────────────────────────────────────────────────
-- Marked records only, and what hangs off them (quotes, purchase orders, driver history,
-- mileage readings, other addresses). Stops, changing nothing, if anything real is attached.
create or replace function covase_test_remove(p_confirm text) returns jsonb language plpgsql security definer set search_path=public, pg_temp as
$$
declare st jsonb; n_block int; asg text[]; veh text[]; ords text[]; cons text[]; accs text[];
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

  delete from covase_assignments where id = any(asg);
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

-- 5 ── add the made-up fleet ───────────────────────────────────────────────────────────
-- Every date is worked out from today, so the fleet always looks current. Registrations
-- carry a Q among the last three letters, which DVLA never issues, so none can be a real
-- car's; VINs start TESTVEH; phone numbers are Ofcom's reserved drama numbers; emails end
-- .example. Nothing here can match or reach a real person, car or company.
create or replace function covase_test_add() returns jsonb language plpgsql security definer set search_path=public, pg_temp as
$$
declare
  today date := (now() at time zone 'Europe/London')::date;
  fn text[] := array['Aisha','Tom','Priya','Owen','Greta','Marcus','Sofia','Daniel','Hannah','Imran','Chloe','Rhys','Naomi','Callum','Fatima','George','Leila','Ben','Zara','Ewan','Maya','Joseph','Agnieszka','Kwame','Ruth','Patrick','Mei','Andrew','Sian','Tariq','Ellie','Douglas','Anita','Felix','Morag','Samir','Helen','Jacob','Olga','Nathan'];
  ln text[] := array['Rahman','Ashby','Nair','Pryce','Lindqvist','Okafor','Marlow','Fenn','Whitcombe','Hussain','Darby','Evans','Castell','Reid','Aziz','Thorne','Haddad','Sorrell','Kapoor','Muir','Lowry','Bancroft','Nowak','Mensah','Ellery','Quinn','Chen','Stroud','Bevan','Farouk','Hartley','Garrow','Desai','Winter','Sinclair','Khoury','Pemberton','Vance','Petrova','Yeo'];
  towns text[] := array['Leeds','Bristol','Nottingham','Reading','Sheffield','Cardiff','Norwich','Chester'];
  streets text[] := array['Orchard Lane','Mill Road','Station Approach','Church Walk','Kingfisher Close','Victoria Terrace','Beech Avenue','Harbour View'];
  colours text[] := array['Glacier White','Mythos Black','Navarra Blue','Manhattan Grey','Chronos Grey','Tango Red','Moonstone Silver','Pine Green'];
  letters text := 'ABCDEFGHJKLMNOPRSTUVWXY';
  -- make, model, derivative, fuel, body, gearbox, P11D, CO2, electric range, engine / battery, kind, finance rental, service rental
  cat jsonb := '[
    ["Audi","Q3","35 TFSI Sport","Petrol","SUV","Automatic",36480,139,null,"1.5","Car",412,38],
    ["Audi","A3","40 TFSI e Sport","PHEV","Hatchback","Automatic",39995,7,88,"1.5 PHEV","Car",438,36],
    ["BMW","i4","eDrive35 Sport","Electric","Saloon","Automatic",51215,0,299,"210kW 70.3kWh","Car",525,34],
    ["BMW","3 Series","330e M Sport","PHEV","Saloon","Automatic",47685,19,62,"2.0 PHEV","Car",498,41],
    ["Kia","EV6","Air RWD","Electric","SUV","Automatic",45520,0,361,"168kW 84kWh","Car",472,33],
    ["Kia","Sportage","1.6T GDi HEV GT-Line","Hybrid","SUV","Automatic",37670,129,null,"1.6 HEV","Car",415,37],
    ["Tesla","Model 3","Long Range RWD","Electric","Saloon","Automatic",44990,0,436,"235kW 79kWh","Car",489,31],
    ["Volkswagen","Golf","1.5 TSI Life","Petrol","Hatchback","Manual",27760,122,null,"1.5","Car",318,35],
    ["Volkswagen","ID.4","Pro Match","Electric","SUV","Automatic",44360,0,339,"210kW 77kWh","Car",455,32],
    ["Skoda","Octavia","2.0 TDI SE L","Diesel","Estate","Automatic",33230,116,null,"2.0","Car",352,39],
    ["Skoda","Enyaq","85 Edition","Electric","SUV","Automatic",44540,0,359,"210kW 77kWh","Car",449,32],
    ["Hyundai","Tucson","1.6T Hybrid Premium","Hybrid","SUV","Automatic",38560,131,null,"1.6 HEV","Car",421,37],
    ["MG","MG4","SE Long Range","Electric","Hatchback","Automatic",29440,0,281,"150kW 64kWh","Car",329,29],
    ["Toyota","Corolla","1.8 Hybrid Icon","Hybrid","Hatchback","Automatic",30795,100,null,"1.8 HEV","Car",335,33],
    ["Volvo","XC40","B3 Plus","Petrol","SUV","Automatic",38840,146,null,"2.0","Car",431,40],
    ["Mercedes-Benz","A-Class","A250e AMG Line","PHEV","Hatchback","Automatic",41855,21,51,"1.3 PHEV","Car",462,42],
    ["Ford","Transit Custom","300 L1 Limited 2.0 EcoBlue","Diesel","Van","Manual",36120,189,null,"2.0","LCV",398,46],
    ["Ford","E-Transit Custom","320 L1 Trend","Electric","Van","Automatic",46950,0,209,"100kW 64kWh","LCV",512,41],
    ["Vauxhall","Vivaro Electric","L1 Prime 75kWh","Electric","Van","Automatic",44055,0,217,"100kW 75kWh","LCV",489,40],
    ["Volkswagen","Caddy","Cargo Commerce Plus 2.0 TDI","Diesel","Van","Manual",27340,131,null,"2.0","LCV",322,43]]'::jsonb;
  -- client: id, name, reg prefix, email domain, contacts from/to (k), vehicles from/to (n), management fee
  cl jsonb := '[
    ["tst-acc-nt","Northfield Trust","NT","northfield.example",0,33,1,26,15],
    ["tst-acc-al","Alder Tools","AL","aldertools.example",34,57,27,44,12.5],
    ["tst-acc-bw","Brightwater Energy","BW","brightwater.example",58,79,45,60,14]]'::jsonb;
  -- what each vehicle is up to. Anything not listed is on fleet.
  pipeline jsonb := '{"22":"order_to_dealer","23":"contracts_sent","24":"delivery_booked","25":"delivered","26":"order_complete",
                      "42":"order_confirmed","43":"contracts_signed","44":"sent_for_payout","59":"order_to_dealer","60":"order_confirmed"}'::jsonb;
  back int[] := array[20,21,40,41,57,58];
  ci int; c jsonb; k int; n int; cid text; vid text; car jsonb; ix int; kind text; stage text;
  acc text; pre text; dom text; k0 int; k1 int; n0 int; n1 int; fee numeric;
  cur int; drv text; drv2 text; term int; ann int; fct numeric; del date; ren date; dehire date; rc date;
  reg text; yy int; mm int; age text; isback boolean; fin numeric; svc numeric; p11d numeric;
  funder text; dealer text; delm int; d1 date; d2 date; d3 date; m int; ord_id text; qid text; seq int := 0; poseq int := 0;
  stages text[] := array['order_to_dealer','order_confirmed','contracts_sent','contracts_signed','delivery_booked','delivered','sent_for_payout','order_complete','on_fleet','off_hire'];
  si int; v_status text; v_first text; v_last text; sc int;
  recv date; otd date; ocf date; csent date; csign date; rdrv jsonb := '{}'::jsonb;
begin
  if not covase_is_admin() then raise exception 'Only an admin can add the test fleet.'; end if;
  if exists (select 1 from covase_accounts where is_test) or exists (select 1 from covase_vehicles where is_test) then
    raise exception 'The test fleet is already here. Remove it first if you want a fresh one.';
  end if;
  perform set_config('covase.test_fn', '1', true);

  -- funders and dealers
  insert into covase_accounts (id, company_name, type, status, is_test, contact_name, contact_email, contact_phone, address_line1, town, postcode, notes, ordering_route, account_manager) values
    ('tst-acc-f1', 'Meridian Lease',          'funder', 'active', true, 'Dealer Support', 'support@meridianlease.example', '01632 960101', '1 Quay Street',   'Bristol',    null, 'Test data: a made-up funder.', null, null),
    ('tst-acc-f2', 'Harbour Vehicle Finance', 'funder', 'active', true, 'Broker Desk',    'brokers@harbourvf.example',     '01632 960102', '40 Dock Road',    'Liverpool',  null, 'Test data: a made-up funder.', null, null),
    ('tst-acc-d1', 'Castlegate Motors',       'dealer', 'active', true, 'Fleet Sales',    'fleet@castlegate.example',      '01632 960111', '12 Castle Gate',  'York',       null, 'Test data: a made-up dealer. Takes a purchase order by email.', 'email_po', null),
    ('tst-acc-d2', 'Fenwick Vans',            'dealer', 'active', true, 'Van Centre',     'orders@fenwickvans.example',    '01632 960112', 'Unit 3 Fen Way',  'Peterborough', null, 'Test data: a made-up dealer. Orders go on its own website.', 'online_platform', null),
    ('tst-acc-d3', 'Rowan EV Centre',         'dealer', 'active', true, 'EV Team',        'ev@rowanev.example',            '01632 960113', '8 Rowan Park',    'Milton Keynes', null, 'Test data: a made-up dealer. The funder places the order.', 'funder_placed', null);
  insert into covase_account_addresses (id, account_id, kind, label, address_line1, town, postcode) values
    ('tst-adr-f1r', 'tst-acc-f1', 'registration', 'Registered keeper', 'Meridian Lease Ltd, 1 Quay Street',            'Bristol',   'BS1 9ZZ'),
    ('tst-adr-f1i', 'tst-acc-f1', 'invoice',      'Invoices',          'Meridian Lease Ltd, Accounts Payable, PO Box 7', 'Bristol',   'BS1 9ZY'),
    ('tst-adr-f2r', 'tst-acc-f2', 'registration', 'Registered keeper', 'Harbour Vehicle Finance, 40 Dock Road',        'Liverpool', 'L1 9ZZ'),
    ('tst-adr-f2i', 'tst-acc-f2', 'invoice',      'Invoices',          'Harbour Vehicle Finance, Purchase Ledger, 40 Dock Road', 'Liverpool', 'L1 9ZZ');

  for ci in 0..2 loop
    c := cl->ci; acc := c->>0; pre := c->>2; dom := c->>3;
    k0 := (c->>4)::int; k1 := (c->>5)::int; n0 := (c->>6)::int; n1 := (c->>7)::int; fee := (c->>8)::numeric;

    insert into covase_accounts (id, company_name, type, status, is_test, contact_name, contact_email, contact_phone, address_line1, town, payment_method, payment_terms, account_manager, notes)
    values (acc, c->>1, 'client', 'active', true, fn[k0 % 40 + 1] || ' ' || ln[(k0 + 7 * (k0 / 40)) % 40 + 1],
            'fleet@' || dom, '01632 9600' || lpad((20 + ci)::text, 2, '0'), (10 + ci) || ' ' || streets[ci + 1], towns[ci + 1],
            'BACS', '28 days', null, 'Test data: a made-up client.');

    -- people: the first is the fleet manager, the rest drive
    for k in k0..k1 loop
      v_first := fn[k % 40 + 1]; v_last := ln[(k + 7 * (k / 40)) % 40 + 1];
      insert into covase_contacts (id, account_id, first_name, last_name, email, mobile, job_title, job_description, is_driver, is_primary_contact, is_fleet_contact,
                                   contact_type, employee_status, status, address_type, address_line1, town, employee_number, is_test)
      values ('tst-con-' || lpad(k::text, 3, '0'), acc, v_first, v_last,
              lower(v_first || '.' || v_last) || '@' || dom, '07700 900' || lpad(k::text, 3, '0'),
              case when k = k0 then 'Fleet Manager' else null end, case when k = k0 then 'Fleet Manager' else null end,
              k <> k0, k = k0, k = k0,
              case when k = k0 then 'fleet manager' else 'driver' end, 'employed', 'active', 'home',
              (3 + k % 60) || ' ' || streets[k % 8 + 1], towns[(k / 3) % 8 + 1], 'E' || lpad((1000 + k)::text, 5, '0'), true);
    end loop;

    cur := k0;  -- the next driver to hand a car to
    for n in n0..n1 loop
      vid := 'tst-veh-' || lpad(n::text, 3, '0');
      -- which car: Northfield cars; Alder one van in three; Brightwater mostly vans
      ix := case when ci = 0 then (n * 3) % 16
                 when ci = 1 then case when n % 3 = 0 then 16 + n % 4 else (n * 5) % 16 end
                 else case when n % 4 = 0 then (n * 7) % 16 else 16 + n % 4 end end;
      car := cat->ix; kind := car->>10; p11d := (car->>6)::numeric;
      fin := (car->>11)::numeric + (n % 5) * 6; svc := (car->>12)::numeric + (n % 3) * 2;
      funder := case when n % 3 = 0 then 'tst-acc-f2' else 'tst-acc-f1' end;
      dealer := case when kind = 'LCV' then 'tst-acc-d2' when car->>3 = 'Electric' then 'tst-acc-d3' else 'tst-acc-d1' end;
      term := case n % 4 when 0 then 48 when 3 then 24 else 36 end;
      ann  := (array[8000, 10000, 12000, 15000, 20000])[n % 5 + 1];
      fct  := (array[0.72, 0.90, 0.97, 1.00, 1.04, 1.08, 1.18, 1.30])[n % 8 + 1];
      stage := coalesce(pipeline->>(n::text), 'on_fleet');
      isback := n = any(back);
      if isback then stage := 'off_hire'; end if;
      si := array_position(stages, stage);

      -- the delivery date everything else hangs off
      if stage = 'on_fleet' then
        del := today - (60 + (n * 97) % (term * 30 - 150));   -- somewhere in its term, at least three months from the end
        if n in (3, 30, 47) then del := (today + 45 - make_interval(months => term))::date; end if;   -- renewal in six weeks
        if n in (7, 33)     then del := (today - 60 - make_interval(months => term))::date; end if;   -- running on past the end
      elsif isback then
        del := (today - (30 + (n * 13) % 120) - make_interval(months => term))::date;
      elsif si >= 6 then
        del := today - (case stage when 'delivered' then 6 when 'sent_for_payout' then 11 else 20 end);
      else
        -- still to come: the expected date, nearer the further along it is
        del := today + (array[70, 50, 30, 18, 3])[si] + n % (array[30, 30, 20, 14, 9])[si];
      end if;
      ren := (del + make_interval(months => term))::date;
      dehire := case when isback then ren + (n % 9) end;
      delm := 8 + n % 17;

      -- the steps on the way in. A car that has arrived: counted back from its delivery. One still
      -- on its way: counted back from the day it reached the stage it is at (three weeks ago for
      -- the two stuck ones), so nothing that has happened is dated in the future.
      if si >= 6 then
        recv := del - 118; otd := del - 112; ocf := del - 104; csent := del - 38; csign := del - 31;
      else
        sc := case when n in (23, 42) then 21 else 2 + n % 9 end;
        otd   := today - sc - (si - 1) * 12; recv := otd - 6;
        ocf   := case when si >= 2 then today - sc - (si - 2) * 12 end;
        csent := case when si >= 3 then today - sc - (si - 3) * 12 end;
        csign := case when si >= 4 then today - sc - (si - 4) * 12 end;
      end if;

      -- registration: only once the car has arrived
      if si >= 6 then
        yy := extract(year from del)::int % 100; mm := extract(month from del)::int;
        age := lpad((case when mm between 3 and 8 then yy when mm >= 9 then yy + 50 else yy - 1 + 50 end)::text, 2, '0');
        reg := pre || age || substr(letters, n % 23 + 1, 1) || 'Q' || substr(letters, (n / 23 + n * 3) % 23 + 1, 1);
      else
        reg := null;
      end if;
      v_status := case when isback then 'returned' when si >= 6 then 'active' else 'ordered' end;

      -- who it is for. A car on order has its driver chosen; pool cars have none.
      drv := null;
      if not (stage = 'on_fleet' and n in (10, 50)) then
        cur := cur + 1; if cur > k1 then cur := k0 + 1; end if;
        drv := 'tst-con-' || lpad(cur::text, 3, '0');
      end if;
      if n in (3, 30, 33, 47) then rdrv := rdrv || jsonb_build_object(n::text, drv); end if;   -- their next car is being ordered, further down

      insert into covase_vehicles (id, is_test, origin, source, registration, reg, name, account_id, driver_id, funder_id, dealer_id,
          vehicle_type, manufacturer, make, model, derivative, fuel_type, body_style, transmission, engine_size, exterior_colour, chassis_number,
          p11d_value, co2_emissions, co2_gkm, ev_range, otr,
          term_months, annual_mileage, contract_mileage, payment_profile, funding_method, contract_type, vat_type,
          finance_rental, service_rental, excess_mileage_ppm, initial_payment, commissions, setup_fee, management_fee, other_revenue, costs,
          funders_quote_no, covase_po_number,
          order_received_date, order_to_dealer_date, order_confirmed_date, contracts_sent_date, contracts_signed_date, expected_delivery_date,
          registration_date, date_of_registration, delivery_date, lease_start_date, lease_end_date, sent_for_payment_date, paid_out_date,
          renewal_date, de_hire_date, mot_1_due,
          status, lease_stage, stage_changed_at, stage_checklist, notes)
      values (vid, true, case when n in (14, 36) then 'adopted' else 'supplied' end, 'Test data',
          coalesce(reg, 'TBC-' || vid), reg, (car->>0) || ' ' || (car->>1), acc,
          case when si < 6 then drv end,   -- once delivered the driver comes from the driver history
          funder, dealer,
          kind, car->>0, car->>0, car->>1, car->>2, car->>3, car->>4, car->>5, car->>9, colours[n % 8 + 1],
          case when si >= 6 then 'TESTVEH' || lpad(n::text, 10, '0') end,
          p11d, (car->>7)::int, (car->>7)::int, (car->>8)::numeric, p11d - 55,
          term, ann, ann * term / 12, '3+' || (term - 1), 'Contract Hire',
          case when kind = 'LCV' and n % 2 = 0 then 'Non Maintenance' else 'Full Maintenance' end, 'excluding VAT',
          fin, svc, 8 + n % 8, (fin + svc) * 3, 350 + (n * 37) % 560, 250, fee, 0, (n % 4) * 40,
          'MQ' || (480000 + n * 113), null,
          recv, otd, ocf, csent, csign, del,
          case when si >= 6 then del - 3 end, case when si >= 6 then del - 3 end, case when si >= 6 then del end,
          case when si >= 6 then del end, case when si >= 6 then ren - 1 end,
          case when si >= 7 then del + 2 end, case when si >= 8 then del + 9 end,
          case when si >= 6 then ren end, dehire, case when si >= 6 then (del - 3 + interval '3 years')::date end,
          v_status, stage,
          case when si >= 9 then null when si = 8 then (del + 9)::timestamptz when si = 7 then (del + 2)::timestamptz
               when si = 6 then del::timestamptz else now() - make_interval(days => sc) end,
          '{}'::jsonb, 'Test data: a made-up vehicle.');

      -- the order it came from, for every car still on its way in
      if si <= 8 then
        seq := seq + 1; ord_id := 'tst-ord-w' || lpad(seq::text, 2, '0'); qid := 'tst-qt-w' || lpad(seq::text, 2, '0');
        insert into covase_orders (id, is_test, order_ref, title, account_id, driver_contact_id, contact_id, source, territory, owner, stage,
                                   expected_delivery_date, funder_account_id, dealer_account_id, vehicle_id, won_at, created_at, notes)
        values (ord_id, true, 'CVO-T' || lpad(seq::text, 2, '0'), (car->>0) || ' ' || (car->>1) || ' for ' || (select first_name || ' ' || last_name from covase_contacts where id = drv),
                acc, drv, 'tst-con-' || lpad(k0::text, 3, '0'), 'Existing renewal', 'UK', null, 'won',
                del, funder, dealer, vid, recv::timestamptz, (recv - 11)::timestamptz, 'Test data.');
        insert into covase_quotes (id, quote_no, order_id, status, quote_date, vehicle_type, manufacturer, model, derivative, engine_size, fuel_type, transmission, body_style,
                                   exterior_colour, co2_emissions, p11d_value, otr, ev_range, funder_account_id, funders_quote_no, funding_method, contract_type,
                                   term_months, annual_mileage, payment_profile, excess_mileage_ppm, vat_type, finance_rental, service_rental,
                                   commissions, setup_fee, management_fee, other_revenue, costs, notes)
        values (qid, 'QT T' || lpad(seq::text, 2, '0'), ord_id, 'accepted', recv - 6, kind, car->>0, car->>1, car->>2, car->>9, car->>3, car->>5, car->>4,
                colours[n % 8 + 1], (car->>7)::int, p11d, p11d - 55, (car->>8)::numeric, funder, 'MQ' || (480000 + n * 113), 'Contract Hire',
                case when kind = 'LCV' and n % 2 = 0 then 'Non Maintenance' else 'Full Maintenance' end,
                term, ann, '3+' || (term - 1), 8 + n % 8, 'excluding VAT', fin, svc, 350 + (n * 37) % 560, 250, fee, 0, (n % 4) * 40, 'Test data.');
        update covase_orders set chosen_quote_id = qid where id = ord_id;
        update covase_vehicles set order_id = ord_id, quote_id = qid where id = vid;
        -- a purchase order, where the dealer takes one by email
        if dealer = 'tst-acc-d1' then
          poseq := poseq + 1;
          insert into covase_purchase_orders (id, po_number, vehicle_id, order_id, dealer_account_id, funder_account_id, status, po_date, dealer_quote_ref,
                                              vehicle_description, otr, registration_address, invoice_address, delivery_contact, delivery_phone, delivery_address,
                                              sent_at, confirmed_at, notes)
          select 'tst-po-' || lpad(poseq::text, 2, '0'), 'PO T' || lpad(poseq::text, 2, '0'), vid, ord_id, dealer, funder,
                 case when ocf is not null then 'confirmed' else 'sent' end, otd, 'CG-' || (7000 + n),
                 concat_ws(' ', car->>0, car->>1, car->>2, colours[n % 8 + 1]), p11d - 55,
                 (select concat_ws(', ', a.address_line1, a.town, a.postcode) from covase_account_addresses a where a.account_id = funder and a.kind = 'registration'),
                 (select concat_ws(', ', a.address_line1, a.town, a.postcode) from covase_account_addresses a where a.account_id = funder and a.kind = 'invoice'),
                 x.first_name || ' ' || x.last_name, x.mobile, concat_ws(', ', x.address_line1, x.town),
                 otd::timestamptz, ocf::timestamptz, 'Test data.'
            from covase_contacts x where x.id = drv;
          update covase_vehicles set covase_po_number = 'PO T' || lpad(poseq::text, 2, '0') where id = vid;
        end if;
      end if;

      -- driver history and mileage: only for cars that have arrived. One car (delivered, n = 25)
      -- is left without a history on purpose, to try "Start the history".
      if si >= 6 and n <> 25 then
        rc := least(coalesce(dehire, today), today);   -- the last day there is anything to say about
        if stage = 'on_fleet' and n in (10, 50) then
          insert into covase_assignments (id, vehicle_id, contact_id, no_driver_reason, start_date, start_reason, allocation_type, start_mileage, notes)
          values ('tst-asg-' || lpad(n::text, 3, '0') || 'a', vid, null, 'Pool car', del, 'New vehicle', 'pool', delm, 'Shared by the depot.');
        elsif stage = 'on_fleet' and (n % 8 = 0 or n in (5, 11, 35, 37, 53)) and rc - del > 200 then
          -- two drivers. d1 = the first driver's last day, d2 = the second driver's first day
          d1 := del + ((rc - del) * 3 / 5);
          d2 := case when n in (11, 35) then d1 + 20      -- a stretch nobody recorded
                     when n in (5, 37, 53) then d1 + 10   -- nine days between drivers, recorded as such
                     else d1 + 1 end;
          cur := cur + 1; if cur > k1 then cur := k0 + 1; end if;
          drv2 := 'tst-con-' || lpad(cur::text, 3, '0');
          insert into covase_assignments (id, vehicle_id, contact_id, start_date, end_date, start_reason, end_reason, allocation_type, start_mileage, end_mileage)
          values ('tst-asg-' || lpad(n::text, 3, '0') || 'a', vid, drv, del, d1, 'New vehicle', 'Driver left', 'permanent',
                  delm, delm + round(ann * fct * (d1 - del) / 365.0)::int);
          update covase_contacts set employee_status = 'leaver', status = 'left' where id = drv;
          insert into covase_mileage_readings (id, vehicle_id, reading_date, odometer, source, notes)
          values ('tst-mlg-' || lpad(n::text, 3, '0') || '-h', vid, d1, delm + round(ann * fct * (d1 - del) / 365.0)::int, 'handover', 'Driver change');
          if n in (5, 37, 53) then
            insert into covase_assignments (id, vehicle_id, contact_id, no_driver_reason, start_date, end_date, allocation_type)
            values ('tst-asg-' || lpad(n::text, 3, '0') || 'n', vid, null, 'Between drivers', d1 + 1, d2 - 1, 'permanent');
          end if;
          insert into covase_assignments (id, vehicle_id, contact_id, start_date, start_reason, allocation_type, start_mileage)
          values ('tst-asg-' || lpad(n::text, 3, '0') || 'b', vid, drv2, d2, 'New starter', 'permanent',
                  delm + round(ann * fct * (d2 - del) / 365.0)::int);
        else
          insert into covase_assignments (id, vehicle_id, contact_id, start_date, end_date, start_reason, end_reason, allocation_type, start_mileage, end_mileage)
          values ('tst-asg-' || lpad(n::text, 3, '0') || 'a', vid, drv, del, dehire, 'New vehicle',
                  case when isback then 'Vehicle returned' end, 'permanent', delm,
                  case when isback then delm + round(ann * fct * (dehire - del) / 365.0)::int end);
        end if;

        -- odometer readings: at delivery, then roughly every seven months
        insert into covase_mileage_readings (id, vehicle_id, reading_date, odometer, source, notes)
        values ('tst-mlg-' || lpad(n::text, 3, '0') || '-0', vid, del, delm, 'handover', 'Delivery');
        m := 0; d3 := del + 190 + n % 40;
        while d3 < rc - 20 loop
          m := m + 1;
          insert into covase_mileage_readings (id, vehicle_id, reading_date, odometer, source)
          values ('tst-mlg-' || lpad(n::text, 3, '0') || '-' || m, vid, d3, delm + round(ann * fct * (d3 - del) / 365.0)::int,
                  (array['service', 'driver', 'mot', 'manual'])[m % 4 + 1]);
          d3 := d3 + 200 + (n * 7 + m * 13) % 50;
        end loop;
        if isback then
          insert into covase_mileage_readings (id, vehicle_id, reading_date, odometer, source, notes)
          values ('tst-mlg-' || lpad(n::text, 3, '0') || '-x', vid, dehire, delm + round(ann * fct * (dehire - del) / 365.0)::int, 'handover', 'Collected');
        end if;
      end if;
    end loop;
  end loop;

  -- orders still being worked: enquiries, quoting, quotes sent, one lost
  for k in 1..9 loop
    ci := (k - 1) % 3; c := cl->ci; acc := c->>0; k0 := (c->>4)::int; k1 := (c->>5)::int;
    stage := (array['enquiry', 'quoting', 'proposal_sent', 'enquiry', 'quoting', 'proposal_sent', 'enquiry', 'quoting', 'lost'])[k];
    car := cat->((k * 5) % 20);
    -- a renewal is for a driver whose car is coming to its end; new business is for someone without a car
    drv := case k when 2 then rdrv->>'30' when 4 then rdrv->>'3' when 6 then rdrv->>'47' when 8 then rdrv->>'33'
                  else 'tst-con-' || lpad((k1 - case when k in (1, 3) then 2 else 1 end)::text, 3, '0') end;
    ord_id := 'tst-ord-o' || lpad(k::text, 2, '0');
    funder := case when k % 2 = 0 then 'tst-acc-f2' else 'tst-acc-f1' end;
    insert into covase_orders (id, is_test, order_ref, title, account_id, driver_contact_id, contact_id, source, territory, stage, lost_reason, lost_at,
                               expected_delivery_date, decision_timeframe, funder_account_id, created_at, notes)
    values (ord_id, true, 'CVO-T' || lpad((seq + k)::text, 2, '0'),
            (car->>0) || ' ' || (car->>1) || ' for ' || (select first_name || ' ' || last_name from covase_contacts where id = drv),
            acc, drv, 'tst-con-' || lpad(k0::text, 3, '0'), case when k % 2 = 0 then 'Existing renewal' else 'New business' end, 'UK', stage,
            case when stage = 'lost' then 'Client went elsewhere' end, case when stage = 'lost' then now() - interval '9 days' end,
            today + 60 + k * 9, case when k % 2 = 0 then 'This month' else 'This week' end,
            case when stage <> 'enquiry' then funder end, now() - make_interval(days => 3 + k * 4), 'Test data.');
    if stage <> 'enquiry' then
      for m in 1..(1 + k % 2) loop
        term := case m when 1 then 36 else 48 end;
        fin := (car->>11)::numeric + case m when 1 then 0 else -31 end; svc := (car->>12)::numeric;
        insert into covase_quotes (id, quote_no, order_id, status, quote_date, vehicle_type, manufacturer, model, derivative, engine_size, fuel_type, transmission, body_style,
                                   co2_emissions, p11d_value, otr, ev_range, funder_account_id, funders_quote_no, funding_method, contract_type,
                                   term_months, annual_mileage, payment_profile, excess_mileage_ppm, vat_type, finance_rental, service_rental,
                                   commissions, setup_fee, management_fee, other_revenue, costs, notes)
        values ('tst-qt-o' || lpad(k::text, 2, '0') || m, 'QT T' || lpad((seq + k)::text, 2, '0') || chr(96 + m), ord_id,
                case when stage = 'quoting' then 'draft' when stage = 'lost' then 'declined' else 'sent' end, today - 2 - k * 3,
                car->>10, car->>0, car->>1, car->>2, car->>9, car->>3, car->>5, car->>4,
                (car->>7)::int, (car->>6)::numeric, (car->>6)::numeric - 55, (car->>8)::numeric, funder, 'MQ' || (495000 + k * 71 + m), 'Contract Hire', 'Full Maintenance',
                term, 10000, '3+' || (term - 1), 10, 'excluding VAT', fin, svc, 420 + k * 35, 250, 15, 0, 0, 'Test data.');
      end loop;
    end if;
  end loop;

  -- whoever adds it wants to see it
  update covase_profiles set show_test = true where user_id = auth.uid();
  perform set_config('covase.test_fn', '', true);   -- the mark is closed again for whatever follows in this transaction
  return covase_test_status();
end
$$;
revoke all on function covase_test_add() from public, anon;
grant execute on function covase_test_add() to authenticated;

notify pgrst, 'reload schema';

-- ── rollback ──────────────────────────────────────────────────────────────────────────
-- Remove the test data first (covase_test_remove), then:
--   drop policy if exists covase_accounts_hide_test on covase_accounts;
--   drop policy if exists covase_contacts_hide_test on covase_contacts;
--   drop policy if exists covase_vehicles_hide_test on covase_vehicles;
--   drop policy if exists covase_orders_hide_test on covase_orders;
--   drop policy if exists covase_quotes_hide_test on covase_quotes;
--   drop policy if exists covase_purchase_orders_hide_test on covase_purchase_orders;
--   drop policy if exists covase_assignments_hide_test on covase_assignments;
--   drop policy if exists covase_mileage_readings_hide_test on covase_mileage_readings;
--   drop policy if exists covase_account_addresses_hide_test on covase_account_addresses;
--   drop trigger if exists trg_test_mark on covase_accounts;
--   drop trigger if exists trg_test_mark on covase_contacts;
--   drop trigger if exists trg_test_mark on covase_vehicles;
--   drop trigger if exists trg_test_mark on covase_orders;
--   drop function if exists covase_test_add(), covase_test_remove(text), covase_test_status(), covase_test_blockers(),
--                           covase_test_show(boolean), covase_test_visible(), covase_test_mark_guard();
--   alter table covase_accounts drop column if exists is_test;   (and contacts, vehicles, orders)
--   alter table covase_profiles drop column if exists show_test;
-- The quickest way to switch the hiding off without removing anything is to drop the nine policies.
