-- ZMRRE-128: first date from which occupancy is recorded for this utility's property.
-- Null = unknown = no usage comparisons. Additive, nullable, no backfill. Practice only until a scoped release.
alter table utility_records add column occupancy_known_from date;
