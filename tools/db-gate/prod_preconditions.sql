-- Read-only checks to run on the target right before applying 20261204100000..400000 (the publisher does not run them).
-- Counts, ids and rent figures only; every statement is a SELECT. Safe to run before 0100 (reads leases, units, properties, payments only).
-- 1. Verified payments with no statement_ref (rows allowed since the check is change-time; the publisher must not rely on them as bank-matched).
select count(*) as verified_without_statement_ref from payments p where (to_jsonb(p) ->> 'verified_at') is not null and coalesce(length(trim(to_jsonb(p) ->> 'statement_ref')), 0) = 0;  -- columns appear in 0200/0300; 0 before them
-- 2. Payments whose account differs from their lease or invoice account (must be 0).
select count(*) as payments_account_mismatch from payments p left join invoices i on i.id = p.invoice_id left join leases l on l.id = coalesce(nullif(to_jsonb(i) ->> 'lease_id', '')::uuid, nullif(to_jsonb(p) ->> 'lease_id', '')::uuid) where (i.id is not null and i.account_id <> p.account_id) or (l.id is not null and l.account_id <> p.account_id);  -- invoices.lease_id (invoicing release) and payments.lease_id (0200) may not exist yet
-- 3. Payments with a capitalised or unknown method (the 300 migration widens the check; the down refuses capitalised words).
select method, count(*) from payments where method is not null group by method order by 2 desc;
-- 4. (Practice only; the table is new in prod, so skip there.) Existing rent_needs_decision rows (the 300 migration refuses to drop a table that holds rows).
select to_regclass('public.rent_needs_decision') is not null as decisions_table_exists, coalesce((xpath('/row/c/text()', query_to_xml('select count(*) as c from public.rent_needs_decision', false, true, '')))[1]::text, '0') as decisions where to_regclass('public.rent_needs_decision') is not null
union all select false, 'table absent (prod before 0300): nothing to check';
-- 5. Leases that start before the tracking start (2026-12-01), by property. Reads only `leases`, which exists before 0100 and 0200.
--    Each such property needs a rent_tracking_start row at 2026-12-01 in the same apply, or older months read late with 0 paid.
select p.id as property_id, p.name as property, count(*) as leases_starting_before_2026_12
from leases l join properties p on p.id = l.property_id
where l.start_date < date '2026-12-01' and not l.archived
group by p.id, p.name order by p.name;
-- 6. The account each of the two LLC properties sits in; any account holding both is flagged (R-070: one account per LLC).
with t as (select p.account_id, p.name from properties p where p.name in ('5336 W Foster Ave', '2169 Ash St'))
select account_id, string_agg(name, ' + ' order by name) as properties, count(distinct name) as llc_properties_in_account,
       case when count(distinct name) > 1 then 'MIXED: both LLC properties in one account' else 'ok' end as flag
from t group by account_id order by 4 desc, 1;
-- 7. Each non-archived lease's unit with rent_amount and grace days, for comparison with the engine totals
--    (5336 Unit 1 2,550; Unit 2 2,750; basement 1,200; 2169-A 2,560; grace 4). Early warning, not a gate: the publisher aborts on a mismatch anyway.
--    grace_days is read through to_jsonb because the column only exists after 0100.
select p.name as property, u.unit_label, l.rent_amount, (to_jsonb(l) ->> 'grace_days') as grace_days, l.start_date, l.end_date
from leases l join units u on u.id = l.unit_id join properties p on p.id = l.property_id
where not l.archived and p.name in ('5336 W Foster Ave', '2169 Ash St')
order by p.name, u.unit_label;
