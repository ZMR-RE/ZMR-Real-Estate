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
-- days_late (Rahul ruling): late = today - due_on; paid_late = paid_in_full_on - due_on; every other status 0.
-- Payments are summed by lease and month straight from payments (with or without an invoice); each row counts once.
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
-- Ledger shape (Rahul ruling 2026-12-04, line 6): every payment carries a lease and a month. invoice_id is optional.
alter table payments
  add column lease_id uuid references leases(id) on delete restrict,
  add column period_month date check (period_month is null or period_month = date_trunc('month', period_month)::date);
-- @@
update payments p set lease_id = i.lease_id, period_month = date_trunc('month', i.period_start::timestamp)::date
  from invoices i where i.id = p.invoice_id;
-- @@
alter table payments alter column invoice_id drop not null;
-- @@
alter table payments add constraint payments_has_invoice_or_lease_month
  check (invoice_id is not null or (lease_id is not null and period_month is not null));
-- @@
create index payments_lease_month_idx on payments (lease_id, period_month);
-- @@
create or replace function payments_invoice_state_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.invoice_id is null then return new; end if;
  perform 1 from invoices where id = new.invoice_id and state = 'issued' for share;
  if not found then
    raise exception 'Payments can only be recorded against an issued invoice' using errcode = 'ZM316';
  end if;
  return new;
end $$;
-- @@
create or replace function payments_ledger_fill() returns trigger
language plpgsql set search_path = public as $$
declare i invoices; l leases;
begin
  if new.paid_date > current_date then
    raise exception 'A payment cannot be dated in the future' using errcode = 'ZM392';
  end if;
  if new.invoice_id is not null then
    select * into i from invoices where id = new.invoice_id;
    if i.id is null or i.account_id <> new.account_id then
      raise exception 'The invoice must belong to this account' using errcode = 'ZM388';
    end if;
    if (new.lease_id is not null and i.lease_id is not null and new.lease_id <> i.lease_id)
       or (new.period_month is not null and new.period_month <> date_trunc('month', i.period_start::timestamp)::date) then
      raise exception 'The payment lease and month must match its invoice' using errcode = 'ZM388';
    end if;
    if i.lease_id is null and new.lease_id is not null then
      select * into l from leases where id = new.lease_id;
      if l.id is null or l.account_id <> new.account_id or l.property_id <> i.property_id then
        raise exception 'The lease must be in this account and on the invoice property' using errcode = 'ZM388';
      end if;
    end if;
    new.lease_id := coalesce(i.lease_id, new.lease_id);
    new.period_month := date_trunc('month', i.period_start::timestamp)::date;
  else
    select * into l from leases where id = new.lease_id;
    if l.id is null or l.account_id <> new.account_id then
      raise exception 'The lease must belong to this account' using errcode = 'ZM389';
    end if;
    if exists (select 1 from invoices where lease_id = new.lease_id and state = 'issued'
               and date_trunc('month', period_start::timestamp)::date = new.period_month) then
      raise exception 'This lease and month has an issued invoice; attach the payment to it' using errcode = 'ZM390';
    end if;
  end if;
  return new;
end $$;
-- @@
create trigger payments_ledger_fill before insert or update of invoice_id, lease_id, period_month, paid_date on payments
  for each row execute function payments_ledger_fill();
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
              when current_date > grace_end_on then 'late'
              when amount_paid > 0 then 'partly_paid'
              else 'due' end as status
  from calc c
)
select account_id, property_id, unit_id, lease_id, period_month, invoice_id, status,
       amount_due, amount_paid, greatest(amount_due - amount_paid, 0) as balance,
       due_on, grace_end_on,
       case when amount_paid >= amount_due then full_on end as paid_in_full_on,
       case when status = 'late' then greatest(current_date - due_on, 0)
            when status = 'paid_late' then greatest(full_on - due_on, 0)
            else 0 end as days_late,
       payment_count, verified_amount, invoice_id is not null as has_invoice,
       null::timestamptz as computed_at
from st;
-- @@
comment on view rent_month_status is 'One row per lease and month, computed from leases, lease_billing_terms, issued invoices and payments (ZMRRE-114). Per unit only, RLS of the caller applies; never summed across units or entities here.';
-- @@
revoke all on rent_month_status from anon;
