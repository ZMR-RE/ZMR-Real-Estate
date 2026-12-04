-- ZMRRE-114 scale seed, PRACTICE ONLY (project gxgvrktzpxhtqklupvif, account 2cc7edbb-7e9b-4c94-9782-10f27e7c4bd7). Note: ZMRRE-89 SEED.
-- 50 fictional properties, 200 units, 200 leases, up to 1,400 invoices and their payments. Deterministic ids
-- (md5 of a fixed label), so it can be re-run (on conflict do nothing) and removed exactly.
-- Identify seed rows: properties.name starts 'ZMRRE-89 SEED', units.unit_code starts 'S89-', invoices.notes and
-- payments.notes = 'ZMRRE-89 SEED'. Needs migration 20261204200000 (payments proof columns).
-- Scenario by unit index n (0..199), s = n % 10, months 2026-06 to 2026-12:
--   s 0-4 paid on time every month (n%20=0: two half payments, second 2 days after due)
--   s 5 pays 3 days after due (paid in grace); s 6 pays half in Nov and Dec (partial); s 7 pays nothing in Nov and Dec
--   s 8 pays nothing in Dec; s 9 has no Dec invoice (month is still due from the lease)
--   n%9=0: due day 3 and grace 0; all others due day 1, grace 5.
insert into properties (id, account_id, name, address, city, state, zip, status)
select md5('ZMRRE-89 SEED prop ' || i)::uuid, '2cc7edbb-7e9b-4c94-9782-10f27e7c4bd7'::uuid, 'ZMRRE-89 SEED Property ' || lpad(i::text, 2, '0'),
       (100 + i) || ' Seed Test St', 'Seedville', 'IL', '60000', 'active'
from generate_series(1, 50) i on conflict (id) do nothing;
-- @@
insert into units (id, account_id, property_id, unit_label, status, unit_code)
select md5('ZMRRE-89 SEED unit ' || n)::uuid, '2cc7edbb-7e9b-4c94-9782-10f27e7c4bd7'::uuid, md5('ZMRRE-89 SEED prop ' || (n / 4 + 1))::uuid,
       'U' || (n % 4 + 1), 'occupied', 'S89-' || lpad((n / 4 + 1)::text, 2, '0') || '-' || (n % 4 + 1)
from generate_series(0, 199) n on conflict (id) do nothing;
-- @@
insert into leases (id, account_id, property_id, unit_id, rent_amount, start_date, end_date, archived, grace_days)
select md5('ZMRRE-89 SEED lease ' || n)::uuid, '2cc7edbb-7e9b-4c94-9782-10f27e7c4bd7'::uuid, md5('ZMRRE-89 SEED prop ' || (n / 4 + 1))::uuid,
       md5('ZMRRE-89 SEED unit ' || n)::uuid, 800 + (n % 15) * 50, date '2026-06-01',
       case when n % 7 = 0 then date '2027-05-31' end, false, case when n % 9 = 0 then 0 else 5 end
from generate_series(0, 199) n on conflict (id) do nothing;
-- @@
insert into lease_billing_terms (lease_id, account_id, due_day)
select md5('ZMRRE-89 SEED lease ' || n)::uuid, '2cc7edbb-7e9b-4c94-9782-10f27e7c4bd7'::uuid, case when n % 9 = 0 then 3 else 1 end
from generate_series(0, 199) n on conflict (lease_id) do nothing;
-- @@
alter table invoices disable trigger invoices_guard;
-- @@
insert into invoices (id, account_id, property_id, lease_id, billed_to, period_start, period_end, amount_due, due_date, notes, state, number, issued_at)
select md5('ZMRRE-89 SEED inv ' || n || m::date::text)::uuid, '2cc7edbb-7e9b-4c94-9782-10f27e7c4bd7'::uuid, md5('ZMRRE-89 SEED prop ' || (n / 4 + 1))::uuid,
       md5('ZMRRE-89 SEED lease ' || n)::uuid, 'ZMRRE-89 SEED tenant', m::date, (m + interval '1 month - 1 day')::date,
       800 + (n % 15) * 50, m::date + case when n % 9 = 0 then 2 else 0 end, 'ZMRRE-89 SEED', 'issued',
       'ZMRRE89SEED-' || lpad(n::text, 3, '0') || '-' || to_char(m, 'YYMM'), m::timestamptz
from generate_series(0, 199) n cross join (select (date '2026-06-01' + k * interval '1 month')::date as m from generate_series(0, 6) k) ms
where not (n % 10 = 9 and m::date = date '2026-12-01')
on conflict (id) do nothing;
-- @@
alter table invoices enable trigger invoices_guard;
-- @@
insert into payments (id, account_id, invoice_id, amount, paid_date, method, notes, proof_drive_url, verified_at, statement_ref)
select md5('ZMRRE-89 SEED pay ' || n || m::date::text || k)::uuid, '2cc7edbb-7e9b-4c94-9782-10f27e7c4bd7'::uuid, md5('ZMRRE-89 SEED inv ' || n || m::date::text)::uuid,
       amt, least(pdate, date '2026-12-04'), (array['zelle', 'check', 'ach'])[1 + n % 3], 'ZMRRE-89 SEED',
       case when n % 3 = 0 then 'https://drive.example.invalid/ZMRRE-89-SEED/' || n || '/' || to_char(m, 'YYYY-MM') end,
       case when m <= date '2026-10-01' then (pdate + 2)::timestamptz end,
       case when m <= date '2026-10-01' then 'ZMRRE-89 SEED stmt ' || n end
from (
  select n, m::date as m, 1 as k, s,
    case when s = 0 and n % 20 = 0 then rent / 2
         when s = 6 and m >= date '2026-11-01' then rent / 2
         when s = 7 and m >= date '2026-11-01' then null
         when s = 8 and m >= date '2026-12-01' then null
         else rent end as amt,
    case when s = 5 then least(due + 3, date '2026-12-04') else due end as pdate
  from (select n, m, n % 10 as s, (800 + (n % 15) * 50)::numeric as rent, m::date + case when n % 9 = 0 then 2 else 0 end as due
        from generate_series(0, 199) n cross join (select (date '2026-06-01' + k * interval '1 month')::date as m from generate_series(0, 6) k) ms
        where not (n % 10 = 9 and m::date = date '2026-12-01')) b
  union all
  select n, m::date, 2, 0, rent / 2, due + 2
  from (select n, m, (800 + (n % 15) * 50)::numeric as rent, m::date + case when n % 9 = 0 then 2 else 0 end as due
        from generate_series(0, 199) n cross join (select (date '2026-06-01' + k * interval '1 month')::date as m from generate_series(0, 6) k) ms
        where n % 20 = 0) c
) q
where amt is not null
on conflict (id) do nothing;
-- @@
-- Two payments with NO invoice (Dec 2026 has no invoice for n = 19 and 29): n=19 pays in full on time, n=29 pays half.
insert into payments (id, account_id, lease_id, period_month, amount, paid_date, method, notes)
select md5('ZMRRE-89 SEED pay-noinv ' || n)::uuid, '2cc7edbb-7e9b-4c94-9782-10f27e7c4bd7'::uuid, md5('ZMRRE-89 SEED lease ' || n)::uuid, date '2026-12-01',
       case n when 19 then 1000 else 750 end, date '2026-12-01' + (n - 19) / 10, 'zelle', 'ZMRRE-89 SEED'
from (values (19), (29)) v(n) on conflict (id) do nothing;
-- @@
-- Property inserts auto-create a 'Unit 1' per property (trigger); remove them so the seed is exactly 200 units.
delete from units where property_id in (select id from properties where name like 'ZMRRE-89 SEED %') and unit_code is null and unit_label = 'Unit 1';
