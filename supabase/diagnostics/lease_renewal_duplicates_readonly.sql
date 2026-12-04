-- ZMRRE-100 step 1. READ-ONLY. Counts duplicate auto-generated lease-renewal reminders.
-- No tenant names, titles or ids are selected.
select count(*) as duplicate_groups, coalesce(sum(n - 1), 0) as surplus_rows
from (
  select lease_id, type, count(*) as n
  from public.action_items
  where source_label = 'Auto-generated: lease renewal' and lease_id is not null
  group by lease_id, type
  having count(*) > 1
) d;
