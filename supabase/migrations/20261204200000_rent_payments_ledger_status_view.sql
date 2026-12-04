-- ZMRRE-114 (R0, child of ZMRRE-89): `payments` is the one rent ledger; one status view.
-- Practice first. Production apply is on hold (ZMRRE-82 / Janki list item 427); nothing here goes to production.
-- Schema only: NO data is loaded and nothing here sends anything.
-- Statements are separated by lines containing only "-- @@" (each can run as one statement via the Composio SQL tool).
--
-- 1. payments gets the proof fields (method already exists; now constrained to the rent-process words).
-- 2. The ZMRRE-82 table `rent_month_status` is RENAMED to rent_month_status_legacy (data kept, nothing dropped;
--    the older v_rent_* views stay bound to it) and `rent_month_status` becomes a VIEW computed per lease and month
--    from leases, lease_billing_terms, issued invoices and payments. A month with no invoice is still due from
--    the lease rent and due day (lease_billing_terms.due_day, default 1; grace = leases.grace_days, default 0).
-- Status rules (deterministic, per lease and month; today = current_date):
--   paid >= due:  paid_in_full_on <= due_on -> paid_on_time; <= grace_end_on -> paid_in_grace;
--                 later -> paid_late (balance 0; six statuses, Rahul ruling 2026-12-04)
--   paid <  due:  today > grace_end_on -> late; else paid > 0 -> partly_paid; else due
-- days_late: paid in full -> full-payment date minus due_on; past grace and unpaid/short -> today minus due_on; inside grace and unpaid -> 0.
-- computed_at is a null placeholder so the existing Rent page select keeps working until R1 replaces it.
-- Archived leases and leases without rent_amount produce no rows. Window: 24 months back to next month.

alter table payments
  add column proof_drive_url text,
  add column verified_by uuid references auth.users(id) on delete set null,
  add column verified_at timestamptz;
-- @@
alter table payments add constraint payments_method_check
  check (method is null or method in ('zelle', 'check', 'cash', 'ach', 'other'));
-- @@
alter table payments add constraint payments_verified_needs_time
  check (verified_by is null or verified_at is not null);
-- @@
create index if not exists payments_invoice_idx on payments (invoice_id);
-- @@
comment on column payments.proof_drive_url is 'Drive link to the proof (for example the Zelle email PDF). Rent process 301 evidence.';
-- @@
comment on column payments.verified_at is 'Set when the payment was matched to a bank statement line (bank-verified).';
-- @@
alter table rent_month_status rename to rent_month_status_legacy;
-- @@
comment on table rent_month_status_legacy is 'ZMRRE-82 stored status table, superseded by the view rent_month_status (ZMRRE-114). Data kept for comparison; do not write.';
-- @@
create view rent_month_status with (security_invoker = true) as
with months as (
  select l.id as lease_id, l.account_id, l.property_id, l.unit_id, l.rent_amount, coalesce(l.grace_days, 0) as grace_days,
         coalesce(b.due_day, 1) as due_day, gs::date as period_month
  from leases l
  left join lease_billing_terms b on b.lease_id = l.id
  cross join lateral generate_series(
    greatest(date_trunc('month', l.start_date::timestamp), date_trunc('month', current_date::timestamp) - interval '24 months'),
    least(coalesce(date_trunc('month', l.end_date::timestamp), date_trunc('month', current_date::timestamp) + interval '1 month'),
          date_trunc('month', current_date::timestamp) + interval '1 month'),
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
  select i.lease_id, date_trunc('month', i.period_start::timestamp)::date as pm, p.amount, p.paid_date, p.verified_at,
         sum(p.amount) over (partition by i.lease_id, date_trunc('month', i.period_start::timestamp)
                             order by p.paid_date, p.created_at, p.id) as cum
  from payments p join invoices i on i.id = p.invoice_id
  where i.lease_id is not null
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
)
select account_id, property_id, unit_id, lease_id, period_month, invoice_id,
       case when amount_paid >= amount_due and full_on is not null and full_on <= due_on then 'paid_on_time'
            when amount_paid >= amount_due and full_on is not null and full_on <= grace_end_on then 'paid_in_grace'
            when amount_paid >= amount_due and amount_due = 0 then 'paid_on_time'
            when amount_paid >= amount_due then 'paid_late'
            when current_date > grace_end_on then 'late'
            when amount_paid > 0 then 'partly_paid'
            else 'due' end as status,
       amount_due, amount_paid, greatest(amount_due - amount_paid, 0) as balance,
       due_on, grace_end_on,
       case when amount_paid >= amount_due then full_on end as paid_in_full_on,
       case when amount_paid >= amount_due then greatest(full_on - due_on, 0)
            when current_date > grace_end_on then greatest(current_date - due_on, 0)
            else 0 end as days_late,
       payment_count, verified_amount, invoice_id is not null as has_invoice,
       null::timestamptz as computed_at
from calc;
-- @@
comment on view rent_month_status is 'One row per lease and month, computed from leases, lease_billing_terms, issued invoices and payments (ZMRRE-114). Per unit only, RLS of the caller applies; never summed across units or entities here.';
-- @@
revoke all on rent_month_status from anon;
