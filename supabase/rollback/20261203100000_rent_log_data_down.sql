-- Rollback for 20261203100000_rent_log_data (ZMRRE-82). Run it ONLY while the new
-- tables are empty (before any rent data is loaded); it drops them. Afterwards run
-- `supabase migration repair --status reverted 20261203100000` with the target's own
-- connection (--db-url for Practice, --linked only for production from its checkout).
-- The existing tables are only touched by dropping the columns this migration added.
-- Guard: refuse to drop anything that holds data (ZM384).
do $$
begin
  if exists (select 1 from rent_payments) or exists (select 1 from rent_month_status)
     or exists (select 1 from rent_messages)
     or exists (select 1 from units where unit_code is not null or drive_folder_url is not null)
     or exists (select 1 from leases where grace_days is not null or lease_url is not null
                or lease_drive_file_id is not null) then
    raise exception 'Rollback refused: rent log tables or added columns hold data' using errcode = 'ZM384';
  end if;
end $$;
drop view if exists v_rent_unit_ontime_12mo;
drop view if exists v_rent_owed_lines;
drop table if exists rent_messages;
drop table if exists rent_month_status;
drop table if exists rent_payments;
drop function if exists rent_log_same_account();
drop function if exists rent_payments_no_delete();
drop function if exists rent_log_touch();
alter table leases
  drop column if exists renewal_outreach_date,
  drop column if exists lease_drive_file_id,
  drop column if exists lease_url,
  drop column if exists grace_days;
drop index if exists units_unit_code_unique;
alter table units drop constraint if exists units_unit_code_format;
alter table units
  drop column if exists drive_folder_url,
  drop column if exists unit_code;
