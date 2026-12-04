-- Read-only checks to run on the target before applying 20261204300000 (the publisher does not run them). Counts only.
-- 1. Verified payments with no statement_ref (rows allowed since the check is change-time; the publisher must not rely on them as bank-matched).
select count(*) as verified_without_statement_ref from payments where verified_at is not null and (statement_ref is null or length(trim(statement_ref)) = 0);
-- 2. Payments whose account differs from their lease or invoice account (must be 0).
select count(*) as payments_account_mismatch from payments p left join leases l on l.id = p.lease_id left join invoices i on i.id = p.invoice_id where (l.id is not null and l.account_id <> p.account_id) or (i.id is not null and i.account_id <> p.account_id);
-- 3. Payments with a capitalised or unknown method (the 300 migration widens the check; the down refuses capitalised words).
select method, count(*) from payments where method is not null group by method order by 2 desc;
-- 4. (Practice only; the table is new in prod, so skip there.) Existing rent_needs_decision rows (the 300 migration refuses to drop a table that holds rows).
select count(*) as decisions from rent_needs_decision;
-- 5. Months the status view would generate for leases that start before payments were published (informs rent_tracking_start rows).
select count(*) as lease_months_before_2026_12 from rent_month_status where period_month < date '2026-12-01';
