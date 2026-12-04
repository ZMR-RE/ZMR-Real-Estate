-- Rollback for 20261204200000_rent_payments_ledger_status_view (ZMRRE-114).
-- Statements separated by "-- @@". Refuses if the proof columns hold data (ZM387).
do $$
begin
  if exists (select 1 from payments where proof_drive_url is not null or verified_by is not null or verified_at is not null) then
    raise exception 'Rollback refused: payments proof columns hold data' using errcode = 'ZM387';
  end if;
end $$;
-- @@
drop view if exists rent_month_status;
-- @@
alter table rent_month_status_legacy rename to rent_month_status;
-- @@
comment on table rent_month_status is null;
-- @@
alter table payments drop constraint if exists payments_verified_needs_time;
-- @@
alter table payments drop constraint if exists payments_method_check;
-- @@
drop index if exists payments_invoice_idx;
-- @@
alter table payments drop column if exists verified_at, drop column if exists verified_by, drop column if exists proof_drive_url;
