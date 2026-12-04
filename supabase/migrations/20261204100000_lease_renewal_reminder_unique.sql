-- ZMRRE-100: one auto-generated renewal reminder per (lease_id, type).
-- ensureLeaseRenewalReminders runs on page mount; two tabs or a re-mount could insert twice
-- because only the plain action_items_lease_idx existed.
--
-- This migration NEVER deletes rows. If duplicates already exist it aborts so the owner can
-- decide what to do with real records (level 4). Run supabase/diagnostics/
-- lease_renewal_duplicates_readonly.sql first.
do $$
declare v_groups integer;
begin
  select count(*) into v_groups from (
    select 1 from public.action_items
    where source_label = 'Auto-generated: lease renewal' and lease_id is not null
    group by lease_id, type having count(*) > 1
  ) d;
  if v_groups > 0 then
    raise exception 'Duplicate auto-generated lease renewal reminders exist (% groups). Resolve them first; nothing was changed.', v_groups;
  end if;
end $$;

create unique index if not exists action_items_auto_lease_renewal_uniq
  on public.action_items (lease_id, type)
  where source_label = 'Auto-generated: lease renewal' and lease_id is not null;
