-- phase-supplier-bank.sql — where a supplier's bank details live (bank link, step 3)
--
-- Simon, 21 Dec 2026: "go" to step 3 of the bank link, preparing supplier payments. Orbis
-- prepares the list of who to pay; the money only ever moves when a person makes the payment at
-- the bank. Until now a supplier's bank details sat as free text in the account's Notes.
--
-- What this adds:
--   covase_supplier_bank — one row per account (id = the account's id): the name on the bank
--   account, sort code, account number, an optional reference the supplier asks for, where the
--   details came from, and who checked them with the supplier and when.
--
-- Rules, all kept by the database whatever the browser sends:
--   • Every member can READ a supplier's details (they are needed to make a payment), but only
--     for an account that login can see (so the made-up test fleet's accounts stay hidden).
--   • Only an ADMIN can add or change them. Nobody can delete from the browser.
--   • "Checked with the supplier" is stamped by the database with the admin's own name and the
--     time. If the name, sort code or account number changes, the check is cleared unless the
--     same save says they have been checked again. A changed account number can therefore never
--     ride on an old check: the payments window refuses to tick a supplier whose details are
--     unchecked.
--   • Every change is written to the change log (covase_audit), old value and new.
--
-- NEEDS: covase_is_member(), covase_is_admin(), covase_actor_name(), covase_audit_capture()
-- (all live). Additive and idempotent: a second run changes nothing.

create table if not exists covase_supplier_bank (
  id             text primary key references covase_accounts(id) on delete cascade,
  payee_name     text not null check (btrim(payee_name) <> ''),
  sort_code      text not null check (sort_code ~ '^[0-9]{6}$'),
  account_number text not null check (account_number ~ '^[0-9]{8}$'),
  reference      text,
  source         text,
  checked_at     timestamptz,
  checked_by     text,
  created_at     timestamptz not null default now(),
  created_by     text,
  updated_at     timestamptz not null default now(),
  updated_by     text
);
comment on table covase_supplier_bank is 'Bank details for paying a supplier. id = covase_accounts.id. Members read, admins write, nobody deletes from the browser; checked_* is stamped by the database.';

create or replace function covase_supplier_bank_guard() returns trigger language plpgsql security definer set search_path=public, pg_temp as
$$
declare who text; moved boolean;
begin
  begin who := covase_actor_name(); exception when others then who := null; end;
  new.payee_name := btrim(new.payee_name);
  new.reference := nullif(btrim(coalesce(new.reference,'')), '');
  new.source := nullif(btrim(coalesce(new.source,'')), '');
  new.updated_at := now(); new.updated_by := who;
  if tg_op = 'INSERT' then
    new.created_at := now(); new.created_by := who;
    if new.checked_at is not null then new.checked_at := now(); new.checked_by := who; else new.checked_by := null; end if;
    return new;
  end if;
  new.id := old.id; new.created_at := old.created_at; new.created_by := old.created_by;
  moved := new.payee_name is distinct from old.payee_name or new.sort_code is distinct from old.sort_code or new.account_number is distinct from old.account_number;
  if new.checked_at is null then
    new.checked_by := null;                                   -- the check was taken off
  elsif new.checked_at is distinct from old.checked_at then
    new.checked_at := now(); new.checked_by := who;           -- checked (again) in this save
  elsif moved then
    new.checked_at := null; new.checked_by := null;           -- details changed, old check does not carry over
  else
    new.checked_by := old.checked_by;                         -- untouched
  end if;
  return new;
end
$$;
revoke all on function covase_supplier_bank_guard() from public, anon, authenticated;

drop trigger if exists covase_supplier_bank_guard on covase_supplier_bank;
create trigger covase_supplier_bank_guard before insert or update on covase_supplier_bank for each row execute function covase_supplier_bank_guard();
create or replace trigger covase_supplier_bank_audit after insert or update or delete on covase_supplier_bank for each row execute function covase_audit_capture();

alter table covase_supplier_bank enable row level security;
revoke all on covase_supplier_bank from anon, authenticated;
grant select, insert, update on covase_supplier_bank to authenticated;

drop policy if exists covase_supplier_bank_read on covase_supplier_bank;
create policy covase_supplier_bank_read on covase_supplier_bank for select to authenticated
  using (covase_is_member() and exists (select 1 from covase_accounts a where a.id = covase_supplier_bank.id));
drop policy if exists covase_supplier_bank_add on covase_supplier_bank;
create policy covase_supplier_bank_add on covase_supplier_bank for insert to authenticated
  with check (covase_is_admin());
drop policy if exists covase_supplier_bank_change on covase_supplier_bank;
create policy covase_supplier_bank_change on covase_supplier_bank for update to authenticated
  using (covase_is_admin()) with check (covase_is_admin());

-- ROLLBACK (removes the table and every bank detail kept in it; the change log keeps its lines):
--   drop table if exists covase_supplier_bank;
--   drop function if exists covase_supplier_bank_guard();
