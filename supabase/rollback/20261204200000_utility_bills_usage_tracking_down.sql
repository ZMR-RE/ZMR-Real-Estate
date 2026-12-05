-- Down for 20261204200000_utility_bills_usage_tracking.sql (ZMRRE-128). Drops only objects that migration created.
drop table if exists utility_bills;
drop function if exists set_utility_bills_updated_at();
alter table leases drop column if exists occupant_count;
alter table utility_records drop column if exists meter_note, drop column if exists shared_unit_ids, drop column if exists meter_scope;
