-- ZMRRE-109 port onto the ZMRRE-114 ledger (Rahul ruling 2026-12-04: `payments` is the single rent ledger).
-- Retires the ZMRRE-109 table-based guards (rent_payments / rent_month_status table / v_rent_payment_sum_guard never go to
-- production). Practice first; prod apply stays on ZMRRE-82 / Janki list item 427. Schema and views only: NO data is loaded,
-- nothing here sends anything. Statements are separated by lines containing only "-- @@".
--
--   F3  Chicago date everywhere: the 114 view is replaced with (now() at time zone 'America/Chicago')::date instead of
--       the DB date (UTC on Supabase), and every view below uses it too.
--   F2  payments.statement_ref (bank statement account plus line) and payments.notice_key (the Zelle/Gmail notice key the
--       publisher upserts on, unique per account). A payment is bank-verified (verified_at set) only with a non-blank
--       statement_ref. Enforced by a trigger (not a table check) only when verified_at or statement_ref is set or changed, so
--       older verified rows without a statement_ref (Practice seed, unknown prod count) can still be updated (for example notice_key).
--   F1  rent_needs_decision (account_id, RLS, owner-only, same-account, no delete ZM386) with reasons incl. overpaid and
--       unapproved_sender.
--   rent_state (v_rent_property_status), per property, first match wins:
--       needs_decision, check_payments, no_rent_data, owed, no_current_month, all_paid.
--       owed = a month that is late, partly_paid or due with balance > 0 and due_on <= Chicago today.
--       DATABASE-ONLY states (the rent_status feed has no equivalent): check_payments, no_rent_data, no_current_month.
--   check_payments is the one guard kept from 109 (Rahul item 3): v_rent_payments_unmapped lists payments that no
--       rent_month_status row counts (a payment with no lease, or a month outside the view window). v_rent_payment_sum_guard
--       is dropped: status is computed from payments, so a stored-vs-payments mismatch cannot exist.
--   Legacy v_rent_* views are rebuilt on the 114 view (same columns the Rent page reads). The ZMRRE-82 tables rent_payments,
--       rent_messages and rent_month_status_legacy are left in place, untouched (they hold Practice data).
--   Fix to 114: payments.method check is now case-insensitive. The existing Record payment screen writes pick-list words such as
--       'Check' (the old-client test failed on the lowercase-only check). Other free-text methods are still refused: open question.
--   F3 also: payments_ledger_fill (ZM392 future-dated payment check, added to 114 with the DB date) now compares with the Chicago date.
--   payments app guard (Anjali r4, ZMRRE-82 decisions now that payments replaces rent_payments): viewers cannot write (ZM370);
--       no hard delete from the app (ZM383); verified_at, verified_by, statement_ref and notice_key are owner-only (ZM370).
--       Managers can still record an ordinary payment: the existing release control in rent_invoicing/owner_only.sql says so, so
--       making all payment writes owner-only is a decision for Rahul or Janki, not made here. Service-role scripts are unaffected.
--   Publisher-opened decision rows (note starts 'publisher:') cannot be resolved or re-noted by an app role (ZM394): they are
--       answered through Rahul's resolve in the rent cycle (service role). Chosen over a UI-only rule so it holds for any client.
--   A payment cannot change account: app roles get ZM395 in payments_app_guard, and the payments_ledger_fill trigger now also
--       fires on account_id so the service role gets ZM388/ZM389 when the account no longer matches the invoice or lease.
--   Wording: notice-only month reads "Paid, received (not bank-checked)"; after the statement match "bank_verified".

drop view if exists v_rent_property_status;
-- @@
drop view if exists v_rent_month_evidence;
-- @@
drop view if exists v_rent_payment_sum_guard;
-- @@
drop view if exists v_rent_owed_lines;
-- @@
drop view if exists v_rent_unit_ontime_12mo;
-- @@
do $$
begin
  if to_regclass('public.rent_needs_decision') is not null then
    if exists (select 1 from public.rent_needs_decision limit 1) then
      raise exception 'Migration refused: rent_needs_decision already holds rows' using errcode = 'ZM384';
    end if;
    drop table public.rent_needs_decision;
  end if;
end $$;
-- @@
create or replace view rent_month_status with (security_invoker = true) as
with months as (
  select l.id as lease_id, l.account_id, l.property_id, l.unit_id, l.rent_amount, coalesce(l.grace_days, 0) as grace_days,
         coalesce(b.due_day, 1) as due_day, gs::date as period_month
  from leases l
  left join lease_billing_terms b on b.lease_id = l.id
  cross join lateral generate_series(
    greatest(date_trunc('month', l.start_date::timestamp), date_trunc('month', (now() at time zone 'America/Chicago')::date::timestamp) - interval '24 months'),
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
revoke all on rent_month_status from anon;
-- @@
create or replace function payments_ledger_fill() returns trigger
language plpgsql set search_path = public as $$
declare i invoices; l leases;
begin
  if new.paid_date > (now() at time zone 'America/Chicago')::date then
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
alter table payments drop constraint payments_method_check;
-- @@
alter table payments add constraint payments_method_check
  check (method is null or lower(btrim(method)) in ('zelle', 'check', 'cash', 'ach', 'other'));
-- @@
alter table payments add column statement_ref text, add column notice_key text;
-- @@
create unique index payments_notice_key_unique on payments (account_id, notice_key) where notice_key is not null;
-- @@
create or replace function payments_verified_needs_statement() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.verified_at is not null
     and (tg_op = 'INSERT' or new.verified_at is distinct from old.verified_at or new.statement_ref is distinct from old.statement_ref)
     and (new.statement_ref is null or length(trim(new.statement_ref)) = 0) then
    raise exception 'A bank-verified payment needs a statement_ref' using errcode = '23514';
  end if;
  return new;
end $$;
-- @@
drop trigger if exists payments_ledger_fill on payments;
-- @@
create trigger payments_ledger_fill before insert or update of invoice_id, lease_id, period_month, paid_date, account_id on payments
  for each row execute function payments_ledger_fill();
-- @@
create trigger payments_verified_needs_statement before insert or update on payments
  for each row execute function payments_verified_needs_statement();
-- @@
create or replace function payments_app_guard() returns trigger
language plpgsql set search_path = public as $$
declare acct uuid := case when tg_op = 'DELETE' then old.account_id else new.account_id end;
begin
  if current_user not in ('authenticated', 'anon') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if exists (select 1 from account_members m where m.account_id = acct and m.user_id = auth.uid() and m.role = 'viewer') then
    raise exception 'Viewers cannot change payments' using errcode = 'ZM370';
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Payments are never deleted from the app' using errcode = 'ZM383';
  end if;
  if tg_op = 'UPDATE' and new.account_id is distinct from old.account_id then
    raise exception 'A payment cannot be moved to another account' using errcode = 'ZM395';
  end if;
  if (tg_op = 'INSERT' and (new.verified_at is not null or new.verified_by is not null or new.statement_ref is not null or new.notice_key is not null))
     or (tg_op = 'UPDATE' and (new.verified_at is distinct from old.verified_at or new.verified_by is distinct from old.verified_by
                               or new.statement_ref is distinct from old.statement_ref or new.notice_key is distinct from old.notice_key)) then
    perform invoice_require_owner(acct);
  end if;
  -- A bank-verified payment cannot be changed under its evidence: money fields on a verified row are owner-only,
  -- and the owner must clear verified_at in the same update so a changed payment is never left bank-verified.
  if tg_op = 'UPDATE' and old.verified_at is not null
     and (new.amount is distinct from old.amount or new.paid_date is distinct from old.paid_date
          or new.lease_id is distinct from old.lease_id or new.period_month is distinct from old.period_month
          or new.invoice_id is distinct from old.invoice_id or new.account_id is distinct from old.account_id) then
    perform invoice_require_owner(acct);
    if new.verified_at is not null then
      raise exception 'Clear verified_at when changing a bank-verified payment' using errcode = 'ZM393';
    end if;
  end if;
  return new;
end $$;
-- @@
create trigger a0_payments_app_guard before insert or update or delete on payments
  for each row execute function payments_app_guard();
-- @@
comment on column payments.statement_ref is 'Bank statement account plus line the RE Bookkeeper matched (spec 3.12). Required before a payment is bank-verified (verified_at).';
-- @@
comment on column payments.notice_key is 'Zelle/Gmail notice key the publisher upserts on (unique per account). Never overwrite it with the statement line.';
-- @@
create table rent_needs_decision (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  property_id uuid not null references properties(id) on delete restrict,
  unit_id uuid references units(id) on delete restrict,
  period_month date check (period_month is null or period_month = date_trunc('month', period_month)::date),
  reason text not null check (reason in ('unmatched_payment', 'amount_dispute', 'lease_terms_unclear', 'overpaid', 'unapproved_sender', 'other')),
  note text,
  opened_on date not null default (now() at time zone 'America/Chicago')::date,
  resolved_at timestamptz,
  resolved_note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) default auth.uid(),
  updated_at timestamptz not null default now(),
  constraint rent_needs_decision_resolved_note check (resolved_at is null or length(trim(coalesce(resolved_note, ''))) > 0)
);
-- @@
create index rent_needs_decision_open_idx on rent_needs_decision (account_id, property_id) where resolved_at is null;
-- @@
alter table rent_needs_decision enable row level security;
-- @@
create policy "members manage their rent needs decision" on rent_needs_decision for all
  using (is_account_member(account_id)) with check (is_account_member(account_id));
-- @@
create or replace function rent_needs_decision_same_account() returns trigger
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
create or replace function rent_needs_decision_no_delete() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'Needs-decision items are never deleted; resolve with a note' using errcode = 'ZM386';
end $$;
-- @@
create trigger rent_needs_decision_same_account before insert or update on rent_needs_decision
  for each row execute function rent_needs_decision_same_account();
-- @@
create trigger rent_needs_decision_touch before insert or update on rent_needs_decision
  for each row execute function rent_log_touch();
-- @@
create trigger a0_owner_only before insert or update or delete on rent_needs_decision
  for each row execute function require_account_owner();
-- @@
create trigger rent_needs_decision_no_delete before delete on rent_needs_decision
  for each row execute function rent_needs_decision_no_delete();
-- @@
create or replace function rent_needs_decision_publisher_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and current_user in ('authenticated', 'anon') and coalesce(old.note, '') like 'publisher:%'
     and (new.resolved_at is distinct from old.resolved_at or new.resolved_note is distinct from old.resolved_note
          or new.note is distinct from old.note) then
    raise exception 'Publisher items are answered through Rahul (the rent cycle resolve), not from the app' using errcode = 'ZM394';
  end if;
  return new;
end $$;
-- @@
create trigger rent_needs_decision_publisher_guard before update on rent_needs_decision
  for each row execute function rent_needs_decision_publisher_guard();
-- @@
comment on table rent_needs_decision is 'Open rent items that need an owner decision, per property. Only counts are read by v_rent_property_status; keep note free of tenant private detail.';
-- @@
create view v_rent_owed_lines with (security_invoker = true) as
  select account_id, property_id, unit_id, period_month, status,
         amount_due, amount_paid, balance as owed, due_on, grace_end_on
  from rent_month_status
  where status in ('late', 'partly_paid', 'due') and balance > 0
    and due_on <= (now() at time zone 'America/Chicago')::date;
-- @@
comment on view v_rent_owed_lines is 'Unpaid or short months per unit (late, partly_paid, due with balance > 0), earlier months itemized. Only months already due (due_on <= Chicago today): a prepayment toward a future month is not owed early. Never summed across units or entities.';
-- @@
create view v_rent_unit_ontime_12mo with (security_invoker = true) as
  select account_id, property_id, unit_id,
         count(*) filter (where status in ('paid_on_time', 'paid_in_grace', 'paid_late', 'partly_paid', 'late')) as months_counted,
         count(*) filter (where status = 'paid_on_time') as months_on_time
  from rent_month_status
  where period_month >= (date_trunc('month', (now() at time zone 'America/Chicago')) - interval '11 months')::date
    and period_month <= date_trunc('month', (now() at time zone 'America/Chicago'))::date
    and not (status = 'due' and period_month = date_trunc('month', (now() at time zone 'America/Chicago'))::date)
  group by account_id, property_id, unit_id;
-- @@
create view v_rent_month_evidence with (security_invoker = true) as
  select account_id, property_id, unit_id, lease_id, period_month, status, amount_paid,
         verified_amount as bank_verified_amount,
         case when amount_paid = 0 then 'none'
              when verified_amount >= amount_paid then 'bank_verified'
              else 'received_notice_only' end as evidence
  from rent_month_status;
-- @@
comment on view v_rent_month_evidence is 'Wording rule: a notice-only month reads "Paid, received (not bank-checked)". Never call a month closed or "all paid" without the evidence word beside it (RENT-PROCESS-301 front sheet item 2). evidence = received_notice_only until the RE Bookkeeper sets verified_at and statement_ref at the statement match; then bank_verified.';
-- @@
create view v_rent_payments_unmapped with (security_invoker = true) as
  select p.account_id, coalesce(l.property_id, i.property_id) as property_id, p.id as payment_id, p.invoice_id, p.amount, p.paid_date,
         case when p.lease_id is null then 'no_lease' else 'month_not_in_status_view' end as problem
  from payments p
  left join leases l on l.id = p.lease_id
  left join invoices i on i.id = p.invoice_id
  where not exists (
    select 1 from rent_month_status s
    where s.lease_id = p.lease_id and s.period_month = p.period_month);
-- @@
comment on view v_rent_payments_unmapped is 'Payments that no rent_month_status row counts (a payment with no lease, or a lease month outside the status window). Empty means every payment is in a month status. The one guard kept from ZMRRE-109.';
-- @@
create view v_rent_property_status with (security_invoker = true) as
  with decs as (
    select property_id, count(*) as open_decisions from rent_needs_decision where resolved_at is null group by property_id
  ), unm as (
    select property_id, count(*) as unmapped_payments from v_rent_payments_unmapped group by property_id
  ), st as (
    select property_id,
           count(*) as months_tracked,
           count(*) filter (where period_month = date_trunc('month', (now() at time zone 'America/Chicago'))::date) as current_month_rows,
           count(*) filter (where status in ('late', 'partly_paid', 'due') and balance > 0
                              and due_on <= (now() at time zone 'America/Chicago')::date) as owed_lines,
           count(*) filter (where amount_paid > 0 and verified_amount < amount_paid) as months_notice_only
    from rent_month_status group by property_id
  )
  select pr.account_id, pr.id as property_id,
         coalesce(s.months_tracked, 0) as months_tracked,
         coalesce(s.owed_lines, 0) as owed_lines,
         coalesce(d.open_decisions, 0) as open_decisions,
         coalesce(u.unmapped_payments, 0) as unmapped_payments,
         coalesce(s.months_notice_only, 0) as months_notice_only,
         coalesce(s.current_month_rows, 0) > 0 as has_current_month,
         case when coalesce(d.open_decisions, 0) > 0 then 'needs_decision'
              when coalesce(u.unmapped_payments, 0) > 0 then 'check_payments'
              when coalesce(s.months_tracked, 0) = 0 then 'no_rent_data'
              when coalesce(s.owed_lines, 0) > 0 then 'owed'
              when coalesce(s.current_month_rows, 0) = 0 then 'no_current_month'
              else 'all_paid' end as rent_state
  from properties pr
  left join st s on s.property_id = pr.id
  left join decs d on d.property_id = pr.id
  left join unm u on u.property_id = pr.id;
-- @@
comment on view v_rent_property_status is 'Per property only, never summed across properties or entities. rent_state order: needs_decision, check_payments, no_rent_data, owed, no_current_month, all_paid. owed = a late, partly_paid or due month with balance > 0 and due_on <= Chicago today. all_paid only when a rent_month_status row exists for the current Chicago month and nothing above applies. no_current_month = "No rent due yet / not updated". DATABASE-ONLY states (the rent_status feed has no equivalent): check_payments, no_rent_data, no_current_month. months_notice_only is informational: paid, received (not bank-checked).';
-- @@
revoke all on v_rent_owed_lines, v_rent_unit_ontime_12mo, v_rent_month_evidence, v_rent_payments_unmapped, v_rent_property_status from anon;
