-- ZMRRE-128 (extends roadmap 7.12 -> 7.56): utility usage vs occupancy.
-- Additive only. No drops, no backfill, no defaults that invent data:
-- unknown stays null, never 0. PRACTICE ONLY until a separate scoped
-- production release after independent review.

-- Meter scope: whether a utility record's usage can be pinned on one tenant.
-- building = one meter for the whole building; shared = a subset of units;
-- unit = one unit only. Null = not yet recorded (unknown).
alter table utility_records
  add column meter_scope text check (meter_scope is null or meter_scope in ('building', 'shared', 'unit')),
  add column shared_unit_ids uuid[],
  add column meter_note text;

-- People on the lease, for usage per person. Null = unknown.
alter table leases
  add column occupant_count integer check (occupant_count is null or occupant_count >= 0);

create table utility_bills (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  property_id uuid not null references properties(id) on delete cascade,
  utility_record_id uuid not null references utility_records(id) on delete cascade,
  period_end date not null,
  usage numeric(12, 2) check (usage is null or usage >= 0),
  usage_unit text,
  cost numeric(10, 2),
  source_document_id uuid references documents(id) on delete set null,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index utility_bills_account_record_idx on utility_bills (account_id, utility_record_id, period_end);

alter table utility_bills enable row level security;

create policy "members can manage their utility bills"
  on utility_bills for all
  using (is_account_member(account_id))
  with check (is_account_member(account_id));

create or replace function set_utility_bills_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger utility_bills_set_updated_at
  before update on utility_bills
  for each row
  execute function set_utility_bills_updated_at();
