-- Rollback for 20261204300000_rent_ledger_guards (ZMRRE-109 port). ONE do block: the guard and every change run as one
-- statement, so a refusal (ZM384) aborts everything even without ON_ERROR_STOP and when run statement by statement (Composio).
-- Refuses while rent_needs_decision holds rows or payments.statement_ref / notice_key hold data. Restores the 114 view
-- (current_date version) and the ZMRRE-82 v_rent_* views bound to rent_month_status_legacy.
-- Afterwards, on the target's own connection: `supabase migration repair --status reverted 20261204300000`.
do $down$
begin
  if exists (select 1 from rent_needs_decision)
     or exists (select 1 from payments where statement_ref is not null or notice_key is not null) then
    raise exception 'Rollback refused: rent_needs_decision or payments.statement_ref / notice_key hold data' using errcode = 'ZM384';
  end if;
  if exists (select 1 from payments where method is not null and method not in ('zelle', 'check', 'cash', 'ach', 'other')) then
    raise exception 'Rollback refused: payments.method holds capitalised words the strict check would reject' using errcode = 'ZM384';
  end if;
  drop view if exists v_rent_property_status;
  drop view if exists v_rent_payments_unmapped;
  drop view if exists v_rent_month_evidence;
  drop view if exists v_rent_unit_ontime_12mo;
  drop view if exists v_rent_owed_lines;
  drop table if exists rent_needs_decision;
  drop function if exists rent_needs_decision_same_account();
  drop function if exists rent_needs_decision_no_delete();
  drop function if exists rent_needs_decision_publisher_guard();
  drop trigger if exists payments_ledger_fill on payments;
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
  create trigger payments_ledger_fill before insert or update of invoice_id, lease_id, period_month, paid_date on payments
    for each row execute function payments_ledger_fill();
  drop trigger if exists payments_verified_needs_statement on payments;
  drop function if exists payments_verified_needs_statement();
  drop trigger if exists a0_payments_app_guard on payments;
  drop function if exists payments_app_guard();
  alter table payments drop constraint if exists payments_method_check;
  alter table payments add constraint payments_method_check check (method is null or method in ('zelle', 'check', 'cash', 'ach', 'other'));
  drop index if exists payments_notice_key_unique;
  alter table payments drop column if exists statement_ref, drop column if exists notice_key;
  create or replace view rent_month_status with (security_invoker = true) as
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
  create view v_rent_owed_lines with (security_invoker = true) as
    select account_id, property_id, unit_id, period_month, status,
           amount_due, amount_paid, (amount_due - amount_paid) as owed, due_on, grace_end_on
    from rent_month_status_legacy
    where status <> 'paid_on_time' and status <> 'paid_in_grace' and amount_due > amount_paid;
  create view v_rent_unit_ontime_12mo with (security_invoker = true) as
    select account_id, property_id, unit_id,
           count(*) filter (where status in ('paid_on_time', 'paid_in_grace', 'partly_paid', 'late')) as months_counted,
           count(*) filter (where status = 'paid_on_time') as months_on_time
    from rent_month_status_legacy
    where period_month >= (date_trunc('month', current_date) - interval '11 months')::date
      and period_month <= date_trunc('month', current_date)::date
      and not (status = 'due' and period_month = date_trunc('month', current_date)::date)
    group by account_id, property_id, unit_id;
end $down$;
