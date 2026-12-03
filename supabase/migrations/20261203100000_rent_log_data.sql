-- Rent log data (ZMRRE-82, child of ZMRRE-65; approved rent log v2 + Year view,
-- Janki 2026-12-03 01:52). Schema only: NO data is loaded, nothing here sends anything.
--
-- FOLLOW, DON'T FORK. The portfolio spec (PROPERTY-DATA-MODEL-300 s3.11 leases,
-- s3.12 rent_log) was written before this repo's own tenancy and invoicing tables
-- shipped. This repo already has units, tenants, leases, lease_tenants, invoices,
-- invoice_lines, payments and documents. So:
--   * s3.11 leases   -> EXTEND the existing `leases` (and `units`), no second table.
--   * s3.12 rent_log -> the invoice side already exists (`invoices`, one per lease
--     period). What the approved picture needs and the repo lacks is added as three
--     new tables: rent_payments, rent_month_status, rent_messages.
--
-- Field gaps found against the spec and the approved picture (all noted here):
--   1. units.unit_code, units.drive_folder_url   (feed field `unit`, e.g. 5336-U1;
--      unit folder link for the expanded row). Spec s3.2/s3.7 had no unit code.
--   2. leases.grace_days, lease_url/lease_drive_file_id, renewal_outreach_date
--      (generated: (end_date + 1) minus 3 months, R-139). Tenant names come from
--      lease_tenants -> tenants and are NOT copied (one source per fact).
--   3. rent_payments: one row per Zelle/other payment, with the Drive PDF link of
--      its Zelle email (spec had one paid_amount per month, which cannot show
--      3 tenants paying 850 each).
--   4. rent_month_status: stored per-unit-per-month status history for the
--      6-month dots and the 12-month on-time rate. Spec status set
--      (unbilled/billed/paid/partial/unpaid/disputed) replaced by the approved
--      words: due, paid_on_time, paid_in_grace, partly_paid, late.
--   5. rent_messages: invoice / receipt / late_notice state per month:
--      none, drafted, sent (+ sent date). A 'sent' row is a RECORD that Janki or an
--      approved sender sent it; this schema sends nothing.
--
-- Feed alignment (`rent_executor.py status`, prototypes/rent-status-337):
--   feed `unit`    <-> units.unit_code        feed `due_date` <-> rent_month_status.due_on
--   feed `due`     <-> rent_month_status.amount_due   feed `paid` <-> amount_paid
--   feed `pending` = amount_due - amount_paid (derived, not stored)
--   feed state paid    -> paid_on_time | paid_in_grace (by paid_in_full_on vs grace_end_on)
--   feed state partial -> partly_paid;  pending -> due (before grace ends) | late (after)
--   Money is numeric(10,2) like the rest of this repo (the spec's integer cents is
--   not used here, to match invoices/leases and the feed's "2550.00" strings).
--
-- Rules honoured: every table has account_id + RLS (is_account_member); one business
-- per row, same-account checks on every link (R-070); no cross-entity totals stored
-- (views are per unit and security_invoker); a payment counts as paid only when
-- bank_verified (RENT-PROCESS-301); soft void, never hard delete of payments.
-- Notes: v_rent_owed_lines includes the current month's Due row before its due date
-- ("owed" = not yet paid). Feed fields `overpaid` and the property short code ("5336")
-- are derived by the feed/UI, not stored. Writes are owner-only (ZM370); members read.
-- Deliberately NOT done here: audit_log coverage (its table_name check would need a
-- rewrite; follow-up), seeding the 4 verified leases (separate step), any UI.

-- 1. units and leases: extend ------------------------------------------------
alter table units
  add column unit_code text,
  add column drive_folder_url text;
alter table units add constraint units_unit_code_format
  check (unit_code is null or unit_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$');
create unique index units_unit_code_unique on units (account_id, unit_code) where unit_code is not null;

alter table leases
  add column grace_days smallint check (grace_days is null or grace_days between 0 and 31),
  add column lease_url text,
  add column lease_drive_file_id text,
  -- Rule of ZMRRE-82: day after lease end, minus 3 calendar months (R-139).
  add column renewal_outreach_date date generated always as (((end_date + 1) - interval '3 months')::date) stored;

-- 2. shared helpers ----------------------------------------------------------
create or replace function rent_log_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  -- created_by comes from the session for dashboard callers, never from the client.
  if current_user in ('authenticated', 'anon') then
    new.created_by = case when tg_op = 'INSERT' then auth.uid() else old.created_by end;
  end if;
  new.updated_at = now();
  return new;
end $$;

-- Every link on a rent-log row must belong to the row's own account, and
-- property/unit/lease must agree with each other (R-070).
create or replace function rent_log_same_account() returns trigger
language plpgsql set search_path = public as $$
declare u units; l leases; i invoices; v_inv uuid;
begin
  select * into u from units where id = new.unit_id;
  if u.id is null or u.account_id <> new.account_id or u.property_id <> new.property_id then
    raise exception 'The unit must belong to this account and property' using errcode = 'ZM380';
  end if;
  if new.lease_id is not null then
    select * into l from leases where id = new.lease_id;
    if l.id is null or l.account_id <> new.account_id or l.unit_id <> new.unit_id then
      raise exception 'The lease must belong to this account and unit' using errcode = 'ZM381';
    end if;
  end if;
  -- Invoice link (SECURITY INVOKER: an invoice the caller cannot see reads as missing).
  v_inv := nullif(to_jsonb(new) ->> 'invoice_id', '')::uuid;
  if v_inv is not null then
    select * into i from invoices where id = v_inv;
    if i.id is null or i.account_id <> new.account_id or i.property_id <> new.property_id
       or (i.lease_id is not null and new.lease_id is distinct from i.lease_id)
       or date_trunc('month', i.period_start)::date <> new.period_month then
      raise exception 'The invoice must belong to this account, property, lease and month' using errcode = 'ZM382';
    end if;
  end if;
  return new;
end $$;

-- No hard delete of payments: void with a reason instead.
create or replace function rent_payments_no_delete() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'Rent payments are never deleted; void with a reason' using errcode = 'ZM383';
end $$;

-- 3. rent_payments: one row per payment received ------------------------------
create table rent_payments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  property_id uuid not null references properties(id) on delete restrict,
  unit_id uuid not null references units(id) on delete restrict,
  lease_id uuid references leases(id) on delete restrict,
  period_month date not null check (period_month = date_trunc('month', period_month)::date),
  payer_label text,
  amount numeric(10, 2) not null check (amount > 0),
  received_on date not null,
  method text not null default 'zelle' check (method in ('zelle', 'check', 'cash', 'ach', 'other')),
  proof_drive_url text,
  proof_drive_file_id text,
  bank_verified boolean not null default false,
  bank_verified_on date,
  bank_txn_ref text,
  invoice_id uuid references invoices(id) on delete set null,
  voided_at timestamptz,
  void_reason text,
  source_note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) default auth.uid(),
  updated_at timestamptz not null default now(),
  constraint rent_payments_verified_needs_ref
    check (not bank_verified or (bank_txn_ref is not null and bank_verified_on is not null)),
  constraint rent_payments_void_needs_reason
    check (voided_at is null or length(trim(coalesce(void_reason, ''))) > 0)
);
create index rent_payments_unit_period_idx on rent_payments (unit_id, period_month);
create index rent_payments_account_idx on rent_payments (account_id, property_id);
create unique index rent_payments_bank_ref_unique on rent_payments (unit_id, bank_txn_ref)
  where bank_txn_ref is not null and voided_at is null;

-- 4. rent_month_status: per-unit month history ---------------------------------
create table rent_month_status (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  property_id uuid not null references properties(id) on delete restrict,
  unit_id uuid not null references units(id) on delete restrict,
  lease_id uuid references leases(id) on delete restrict,
  period_month date not null check (period_month = date_trunc('month', period_month)::date),
  status text not null check (status in ('due', 'paid_on_time', 'paid_in_grace', 'partly_paid', 'late')),
  amount_due numeric(10, 2) not null check (amount_due >= 0),
  amount_paid numeric(10, 2) not null default 0 check (amount_paid >= 0),
  due_on date not null,
  grace_end_on date not null,
  paid_in_full_on date,
  computed_by text not null default 'manual' check (computed_by in ('rent_executor', 'manual')),
  computed_at timestamptz not null default now(),
  source_note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (unit_id, period_month),
  constraint rent_month_status_grace_after_due check (grace_end_on >= due_on),
  constraint rent_month_status_paid_shape check (
    (status in ('paid_on_time', 'paid_in_grace') and amount_paid >= amount_due and paid_in_full_on is not null)
    or (status not in ('paid_on_time', 'paid_in_grace') and paid_in_full_on is null)),
  constraint rent_month_status_unpaid_shape check (
    status not in ('due', 'late') or amount_paid < amount_due),
  constraint rent_month_status_partial_shape check (
    status <> 'partly_paid' or (amount_paid > 0 and amount_paid < amount_due))
);
create index rent_month_status_account_idx on rent_month_status (account_id, property_id, period_month);

-- 5. rent_messages: invoice / receipt / late notice state ------------------------
create table rent_messages (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  property_id uuid not null references properties(id) on delete restrict,
  unit_id uuid not null references units(id) on delete restrict,
  lease_id uuid references leases(id) on delete restrict,
  period_month date not null check (period_month = date_trunc('month', period_month)::date),
  kind text not null check (kind in ('invoice', 'receipt', 'late_notice')),
  state text not null default 'none' check (state in ('none', 'drafted', 'sent')),
  drafted_at timestamptz,
  sent_on date,
  invoice_id uuid references invoices(id) on delete set null,
  drive_url text,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (unit_id, period_month, kind),
  constraint rent_messages_sent_date check ((state = 'sent') = (sent_on is not null))
);
create index rent_messages_account_idx on rent_messages (account_id, property_id, period_month);

-- 6. RLS, same-account and updated_at triggers ----------------------------------
alter table rent_payments enable row level security;
alter table rent_month_status enable row level security;
alter table rent_messages enable row level security;

create policy "members manage their rent payments" on rent_payments for all
  using (is_account_member(account_id)) with check (is_account_member(account_id));
create policy "members manage their rent month status" on rent_month_status for all
  using (is_account_member(account_id)) with check (is_account_member(account_id));
create policy "members manage their rent messages" on rent_messages for all
  using (is_account_member(account_id)) with check (is_account_member(account_id));

create trigger rent_payments_same_account before insert or update on rent_payments
  for each row execute function rent_log_same_account();
create trigger rent_month_status_same_account before insert or update on rent_month_status
  for each row execute function rent_log_same_account();
create trigger rent_messages_same_account before insert or update on rent_messages
  for each row execute function rent_log_same_account();

create trigger rent_payments_touch before insert or update on rent_payments
  for each row execute function rent_log_touch();
create trigger rent_month_status_touch before insert or update on rent_month_status
  for each row execute function rent_log_touch();
create trigger rent_messages_touch before insert or update on rent_messages
  for each row execute function rent_log_touch();
create trigger rent_payments_no_delete before delete on rent_payments
  for each row execute function rent_payments_no_delete();

-- Owner-only writes, member reads (Sept 30 rule, 20261002160000, ZM370). The owner
-- check applies to authenticated/anon only, so service-role scripts (rent_executor)
-- still write. Trigger name sorts first so the ownership message wins.
create trigger a0_owner_only before insert or update or delete on rent_payments
  for each row execute function require_account_owner();
create trigger a0_owner_only before insert or update or delete on rent_month_status
  for each row execute function require_account_owner();
create trigger a0_owner_only before insert or update or delete on rent_messages
  for each row execute function require_account_owner();

-- 7. read views: per unit only, RLS of the caller applies -----------------------
-- Owed lines: every unpaid or short month for a unit, itemized (earlier months
-- included). Never summed across units or entities.
create view v_rent_owed_lines with (security_invoker = true) as
  select account_id, property_id, unit_id, period_month, status,
         amount_due, amount_paid, (amount_due - amount_paid) as owed, due_on, grace_end_on
  from rent_month_status
  where status <> 'paid_on_time' and status <> 'paid_in_grace' and amount_due > amount_paid;

-- 12-month on-time rate inputs per unit (rate = on_time / months_counted; a unit
-- with no rows has no rate, not 0%).
create view v_rent_unit_ontime_12mo with (security_invoker = true) as
  select account_id, property_id, unit_id,
         count(*) filter (where status in ('paid_on_time', 'paid_in_grace', 'partly_paid', 'late')) as months_counted,
         count(*) filter (where status = 'paid_on_time') as months_on_time
  from rent_month_status
  where period_month >= (date_trunc('month', current_date) - interval '11 months')::date
    and period_month <= date_trunc('month', current_date)::date
    and not (status = 'due' and period_month = date_trunc('month', current_date)::date)
  group by account_id, property_id, unit_id;
