-- ZMRRE-109 follow-up (Rahul row 294, Pooja items 7 and 9): rent tracking start per property or unit.
-- Practice first; prod apply stays on ZMRRE-82 / Janki list item 427. Schema and view only: NO data is loaded.
-- Statements are separated by lines containing only "-- @@".
--   rent_tracking_start (account_id, property_id, optional unit_id, start_month): rent_month_status ignores months before
--       the latest matching start_month (unit row or property row). With no row, behaviour is unchanged. Payments are only
--       published from 2026-12, so months before the start must not read as late with 0 paid. Backfilling older payments is
--       bookkeeping and needs Janki, not part of this change.
--   Writes are owner-only (a0_owner_only), same-account checks, RLS member read. A payment dated in a month before the start
--       shows in v_rent_payments_unmapped (check_payments), never silently.
--   Prod precondition (row 259), read-only, run at apply time (the publisher does not run it); see tools/db-gate/prod_preconditions.sql.

create table rent_tracking_start (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  property_id uuid not null references properties(id) on delete restrict,
  unit_id uuid references units(id) on delete restrict,
  start_month date not null check (start_month = date_trunc('month', start_month)::date),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) default auth.uid(),
  updated_at timestamptz not null default now()
);
-- @@
create unique index rent_tracking_start_unique on rent_tracking_start (account_id, property_id, coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid));
-- @@
alter table rent_tracking_start enable row level security;
-- @@
create policy "members manage their rent tracking start" on rent_tracking_start for all
  using (is_account_member(account_id)) with check (is_account_member(account_id));
-- @@
create or replace function rent_tracking_start_same_account() returns trigger
language plpgsql set search_path = public as $$
declare p properties; u units;
begin
  select * into p from properties where id = new.property_id;
  if p.id is null or p.account_id <> new.account_id then
    raise exception 'The property must belong to this account' using errcode = 'ZM385';
  end if;
  if new.unit_id is not null then
    select * into u from units where id = new.unit_id;
    if u.id is null or u.account_id <> new.account_id or u.property_id <> new.property_id then
      raise exception 'The unit must belong to this account and property' using errcode = 'ZM380';
    end if;
  end if;
  return new;
end $$;
-- @@
create trigger rent_tracking_start_same_account before insert or update on rent_tracking_start
  for each row execute function rent_tracking_start_same_account();
-- @@
create trigger rent_tracking_start_touch before insert or update on rent_tracking_start
  for each row execute function rent_log_touch();
-- @@
create trigger a0_owner_only before insert or update or delete on rent_tracking_start
  for each row execute function require_account_owner();
-- @@
comment on table rent_tracking_start is 'Months before start_month are ignored by rent_month_status for the property (unit_id null) or the unit. No row means no limit.';
-- @@
create or replace view rent_month_status with (security_invoker = true) as
with months as (
  select l.id as lease_id, l.account_id, l.property_id, l.unit_id, l.rent_amount, coalesce(l.grace_days, 0) as grace_days,
         coalesce(b.due_day, 1) as due_day, gs::date as period_month
  from leases l
  left join lease_billing_terms b on b.lease_id = l.id
  cross join lateral generate_series(
    greatest(date_trunc('month', l.start_date::timestamp), date_trunc('month', (now() at time zone 'America/Chicago')::date::timestamp) - interval '24 months',
             (select max(ts.start_month)::timestamp from rent_tracking_start ts
               where ts.account_id = l.account_id and (ts.unit_id = l.unit_id or (ts.unit_id is null and ts.property_id = l.property_id)))),
    least(coalesce(date_trunc('month', l.end_date::timestamp), date_trunc('month', (now() at time zone 'America/Chicago')::date::timestamp) + interval '1 month'),
          date_trunc('month', (now() at time zone 'America/Chicago')::date::timestamp) + interval '1 month'),
    interval '1 month') gs
  where not l.archived and l.rent_amount is not null
), inv as (
  select distinct on (lease_id, pm) lease_id, date_trunc('month', period_start::timestamp)::date as pm,
         id as invoice_id, amount_due, due_date
  from invoices
  where lease_id is not null and state = 'issued'
  order by lease_id, date_trunc('month', period_start::timestamp)::date, issued_at desc nulls last, created_at desc
), base as (
  select m.*, i.invoice_id,
         coalesce(i.amount_due, m.rent_amount) as amount_due,
         coalesce(i.due_date, m.period_month + (least(m.due_day, extract(day from (m.period_month + interval '1 month - 1 day'))::int) - 1)) as due_on
  from months m
  left join inv i on i.lease_id = m.lease_id and i.pm = m.period_month
), pay as (
  select p.lease_id, p.period_month as pm, p.amount, p.paid_date, p.verified_at,
         sum(p.amount) over (partition by p.lease_id, p.period_month order by p.paid_date, p.created_at, p.id) as cum
  from payments p
  where p.lease_id is not null and p.period_month is not null
), paysum as (
  select lease_id, pm, sum(amount) as paid, count(*) as payment_count,
         coalesce(sum(amount) filter (where verified_at is not null), 0) as verified_amount
  from pay group by lease_id, pm
), fullpay as (
  select b.lease_id, b.period_month, min(p.paid_date) as full_on
  from base b join pay p on p.lease_id = b.lease_id and p.pm = b.period_month and p.cum >= b.amount_due
  group by b.lease_id, b.period_month
), calc as (
  select b.account_id, b.property_id, b.unit_id, b.lease_id, b.period_month, b.invoice_id,
         b.amount_due, coalesce(s.paid, 0) as amount_paid, b.due_on, (b.due_on + b.grace_days) as grace_end_on,
         coalesce(s.payment_count, 0) as payment_count, coalesce(s.verified_amount, 0) as verified_amount,
         f.full_on
  from base b
  left join paysum s on s.lease_id = b.lease_id and s.pm = b.period_month
  left join fullpay f on f.lease_id = b.lease_id and f.period_month = b.period_month
), st as (
  select c.*,
         case when amount_paid >= amount_due and full_on is not null and full_on <= due_on then 'paid_on_time'
              when amount_paid >= amount_due and full_on is not null and full_on <= grace_end_on then 'paid_in_grace'
              when amount_paid >= amount_due and amount_due = 0 then 'paid_on_time'
              when amount_paid >= amount_due then 'paid_late'
              when (now() at time zone 'America/Chicago')::date > grace_end_on then 'late'
              when amount_paid > 0 then 'partly_paid'
              else 'due' end as status
  from calc c
)
select account_id, property_id, unit_id, lease_id, period_month, invoice_id, status,
       amount_due, amount_paid, greatest(amount_due - amount_paid, 0) as balance,
       due_on, grace_end_on,
       case when amount_paid >= amount_due then full_on end as paid_in_full_on,
       case when status = 'late' then greatest((now() at time zone 'America/Chicago')::date - due_on, 0)
            when status = 'paid_late' then greatest(full_on - due_on, 0)
            else 0 end as days_late,
       payment_count, verified_amount, invoice_id is not null as has_invoice,
       null::timestamptz as computed_at
from st;
-- @@
comment on view rent_month_status is 'One row per lease and month from leases, lease_billing_terms, issued invoices and payments (ZMRRE-114). Months before a rent_tracking_start row for the unit or property are not generated. Per unit only, RLS of the caller applies; never summed across units or entities here.';
