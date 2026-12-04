-- Rollback for 20261204200000_rent_payments_ledger_status_view (ZMRRE-114).
-- Statements separated by "-- @@". Refuses if proof columns hold data (ZM387) or any payment has no invoice (ZM391).
do $$
begin
  if exists (select 1 from payments where proof_drive_url is not null or verified_by is not null or verified_at is not null) then
    raise exception 'Rollback refused: payments proof columns hold data' using errcode = 'ZM387';
  end if;
  if exists (select 1 from payments where invoice_id is null) then
    raise exception 'Rollback refused: payments without an invoice exist' using errcode = 'ZM391';
  end if;
end $$;
-- @@
drop view if exists rent_month_status;
-- @@
alter table rent_month_status_legacy rename to rent_month_status;
-- @@
comment on table rent_month_status is null;
-- @@
drop trigger if exists payments_ledger_fill on payments;
-- @@
drop function if exists payments_ledger_fill();
-- @@
create or replace function payments_invoice_state_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  perform 1 from invoices where id = new.invoice_id and state = 'issued' for share;
  if not found then
    raise exception 'Payments can only be recorded against an issued invoice' using errcode = 'ZM316';
  end if;
  return new;
end $$;
-- @@
alter table payments drop constraint if exists payments_has_invoice_or_lease_month;
-- @@
drop index if exists payments_lease_month_idx;
-- @@
alter table payments alter column invoice_id set not null;
-- @@
alter table payments drop column if exists lease_id, drop column if exists period_month;
-- @@
alter table payments drop constraint if exists payments_verified_needs_time;
-- @@
alter table payments drop constraint if exists payments_method_check;
-- @@
drop index if exists payments_invoice_idx;
-- @@
alter table payments drop column if exists verified_at, drop column if exists verified_by, drop column if exists proof_drive_url;
