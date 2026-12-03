-- Rent log data (ZMRRE-82) rule checks. DISPOSABLE database only, after
-- supabase/tests/rent_invoicing build.sh + setup.sql (provides fixtures and t()/a()).
-- Run as `authenticated` with a simulated signed-in owner (RLS applies).
\set QUIET on
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-00000000000a';
\set A '''a0000000-0000-0000-0000-00000000000a'''
\set P1 '''a1000000-0000-0000-0000-000000000001'''
\set P2 '''a1000000-0000-0000-0000-000000000002'''
\set U1 '''a4000000-0000-0000-0000-000000000001'''
\set UB '''b4000000-0000-0000-0000-00000000000b'''
\set L1 '''a5000000-0000-0000-0000-000000000001'''

select t('unit code accepted', $q$update units set unit_code = 'T-U1' where id = 'a4000000-0000-0000-0000-000000000001'$q$, 'ok');
select t('unit code unique per account', $q$update units set unit_code = 'T-U1' where id = 'a4000000-0000-0000-0000-000000000002'$q$, '23505');
select a('open-ended lease has no outreach date (not guessed)', $q$(select renewal_outreach_date from leases where id = 'a5000000-0000-0000-0000-000000000002') is null$q$);

select t('payment insert ok', $q$insert into rent_payments (account_id, property_id, unit_id, lease_id, period_month, payer_label, amount, received_on, proof_drive_url) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','a5000000-0000-0000-0000-000000000001','2026-12-01','Tenant A',850,'2026-12-01','https://drive.example.test/x')$q$, 'ok');
select t('period must be first of month', $q$insert into rent_payments (account_id, property_id, unit_id, period_month, amount, received_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-15',1,'2026-12-01')$q$, '23514');
select t('verified payment needs bank ref', $q$insert into rent_payments (account_id, property_id, unit_id, period_month, amount, received_on, bank_verified) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01',1,'2026-12-01',true)$q$, '23514');
select t('unit from another property refused', $q$insert into rent_payments (account_id, property_id, unit_id, period_month, amount, received_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000002','a4000000-0000-0000-0000-000000000001','2026-12-01',1,'2026-12-01')$q$, 'ZM380');
select t('other account unit refused', $q$insert into rent_payments (account_id, property_id, unit_id, period_month, amount, received_on) values ('a0000000-0000-0000-0000-00000000000a','b1000000-0000-0000-0000-00000000000b','b4000000-0000-0000-0000-00000000000b','2026-12-01',1,'2026-12-01')$q$, 'ZM380');
select t('lease of another unit refused', $q$insert into rent_payments (account_id, property_id, unit_id, lease_id, period_month, amount, received_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000002','a5000000-0000-0000-0000-000000000001','2026-12-01',1,'2026-12-01')$q$, 'ZM381');
select t('void needs a reason', $q$update rent_payments set voided_at = now() where amount = 850$q$, '23514');

select t('status ok', $q$insert into rent_month_status (account_id, property_id, unit_id, lease_id, period_month, status, amount_due, amount_paid, due_on, grace_end_on, paid_in_full_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','a5000000-0000-0000-0000-000000000001','2026-11-01','paid_on_time',2550,2550,'2026-11-01','2026-11-05','2026-11-01')$q$, 'ok');
select t('late month stored', $q$insert into rent_month_status (account_id, property_id, unit_id, period_month, status, amount_due, amount_paid, due_on, grace_end_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-10-01','late',2550,0,'2026-10-01','2026-10-05')$q$, 'ok');
select t('one status row per unit month', $q$insert into rent_month_status (account_id, property_id, unit_id, period_month, status, amount_due, due_on, grace_end_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-10-01','due',1,'2026-10-01','2026-10-05')$q$, '23505');
select t('unknown status word refused', $q$insert into rent_month_status (account_id, property_id, unit_id, period_month, status, amount_due, due_on, grace_end_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-09-01','paid',1,'2026-09-01','2026-09-05')$q$, '23514');
select t('paid status needs full amount', $q$insert into rent_month_status (account_id, property_id, unit_id, period_month, status, amount_due, amount_paid, due_on, grace_end_on, paid_in_full_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-08-01','paid_on_time',100,50,'2026-08-01','2026-08-05','2026-08-01')$q$, '23514');
select t('partly paid needs a part payment', $q$insert into rent_month_status (account_id, property_id, unit_id, period_month, status, amount_due, amount_paid, due_on, grace_end_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-07-01','partly_paid',100,0,'2026-07-01','2026-07-05')$q$, '23514');
select a('owed lines itemize unpaid earlier months', $q$(select count(*) from v_rent_owed_lines where unit_id = 'a4000000-0000-0000-0000-000000000001') = 1 and (select owed from v_rent_owed_lines where unit_id = 'a4000000-0000-0000-0000-000000000001') = 2550$q$);

select t('message sent needs a date', $q$insert into rent_messages (account_id, property_id, unit_id, period_month, kind, state) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01','invoice','sent')$q$, '23514');
select t('message drafted has no sent date', $q$insert into rent_messages (account_id, property_id, unit_id, period_month, kind, state, sent_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01','invoice','drafted','2026-12-02')$q$, '23514');
select t('message sent with date ok', $q$insert into rent_messages (account_id, property_id, unit_id, period_month, kind, state, sent_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01','invoice','sent','2026-11-25')$q$, 'ok');
select t('one message per unit month and kind', $q$insert into rent_messages (account_id, property_id, unit_id, period_month, kind, state) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01','invoice','none')$q$, '23505');
select t('message kind restricted', $q$insert into rent_messages (account_id, property_id, unit_id, period_month, kind) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01','demand')$q$, '23514');

-- RLS: account B owner sees none of account A's rows; a viewer outside the account sees none
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-00000000000b';
select a('other account sees no payments', $q$(select count(*) from rent_payments) = 0$q$);
select a('other account sees no status rows', $q$(select count(*) from rent_month_status) = 0 and (select count(*) from v_rent_owed_lines) = 0$q$);
select a('other account sees no messages', $q$(select count(*) from rent_messages) = 0$q$);
select t('other account cannot write into account A (owner-only fires first)', $q$insert into rent_payments (account_id, property_id, unit_id, period_month, amount, received_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01',1,'2026-12-01')$q$, 'ZM370');
reset role;
select a('every new table has account_id and RLS on', $q$(select count(*) from pg_class c join information_schema.columns k on k.table_name = c.relname and k.column_name = 'account_id' and k.table_schema = 'public' where c.relname in ('rent_payments','rent_month_status','rent_messages') and c.relrowsecurity) = 3$q$);
select a('no stored cross-entity total columns', $q$(select count(*) from information_schema.columns where table_schema = 'public' and table_name in ('rent_payments','rent_month_status','rent_messages') and column_name ~ '(total|portfolio|all_units)') = 0$q$);

-- Review fixes (Pooja/Anjali FAIL on e7a10f4) ---------------------------------
reset role;
select set_config('app.invoice_op', 'on', false);
insert into invoices (id, account_id, property_id, billed_to, period_start, period_end, amount_due, due_date, state) values
 ('a9000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001', 'x', '2026-12-01', '2026-12-31', 1, '2026-12-01', 'issued'),
 ('b9000000-0000-0000-0000-0000000000b2', 'b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-00000000000b', 'x', '2026-12-01', '2026-12-31', 1, '2026-12-01', 'issued');
insert into invoices (id, account_id, property_id, lease_id, billed_to, period_start, period_end, amount_due, due_date, state) values
 ('a9000000-0000-0000-0000-0000000000a3', 'a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000002', 'x', '2026-12-01', '2026-12-31', 1, '2026-12-01', 'draft');
select set_config('app.invoice_op', 'off', false);
select a('outreach 2027-08-31 -> 2027-06-01', $q$(select ((date '2027-08-31' + 1) - interval '3 months')::date) = date '2027-06-01'$q$);
select a('outreach 2027-02-12 -> 2026-11-13', $q$(select ((date '2027-02-12' + 1) - interval '3 months')::date) = date '2026-11-13'$q$);
select a('stored outreach for lease ending 2026-12-31 = 2026-10-01', $q$(select renewal_outreach_date from leases where id = 'a5000000-0000-0000-0000-000000000001') = date '2026-10-01'$q$);
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-00000000000a';
select t('invoice: same property, month, no lease ok', $q$insert into rent_messages (account_id, property_id, unit_id, period_month, kind, state, invoice_id) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01','receipt','none','a9000000-0000-0000-0000-0000000000a2')$q$, 'ok');
select t('invoice of another account refused (payment)', $q$insert into rent_payments (account_id, property_id, unit_id, period_month, amount, received_on, invoice_id) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01',1,'2026-12-01','b9000000-0000-0000-0000-0000000000b2')$q$, 'ZM382');
select t('invoice of another account refused (message)', $q$insert into rent_messages (account_id, property_id, unit_id, period_month, kind, invoice_id) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01','late_notice','b9000000-0000-0000-0000-0000000000b2')$q$, 'ZM382');
select t('invoice of another unit lease refused', $q$insert into rent_payments (account_id, property_id, unit_id, lease_id, period_month, amount, received_on, invoice_id) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','a5000000-0000-0000-0000-000000000001','2026-12-01',1,'2026-12-01','a9000000-0000-0000-0000-0000000000a3')$q$, 'ZM382');
select t('invoice of wrong month refused', $q$insert into rent_payments (account_id, property_id, unit_id, period_month, amount, received_on, invoice_id) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01',1,'2026-12-01','a9000000-0000-0000-0000-000000000001')$q$, 'ZM382');
select t('null invoice ok', $q$insert into rent_payments (account_id, property_id, unit_id, period_month, amount, received_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01',2,'2026-12-02')$q$, 'ok');
select t('owner hard delete of a payment refused', $q$delete from rent_payments where amount = 2$q$, 'ZM383');
select t('late with full amount refused', $q$insert into rent_month_status (account_id, property_id, unit_id, period_month, status, amount_due, amount_paid, due_on, grace_end_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000002','2026-06-01','late',100,100,'2026-06-01','2026-06-05')$q$, '23514');
select t('due with full amount refused', $q$insert into rent_month_status (account_id, property_id, unit_id, period_month, status, amount_due, amount_paid, due_on, grace_end_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000002','2026-06-01','due',100,100,'2026-06-01','2026-06-05')$q$, '23514');
select t('client created_by ignored', $q$insert into rent_payments (account_id, property_id, unit_id, period_month, amount, received_on, created_by) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01',3,'2026-12-02','dddddddd-0000-0000-0000-00000000000d')$q$, 'ok');
select a('created_by = signed-in owner', $q$(select created_by from rent_payments where amount = 3) = 'aaaaaaaa-0000-0000-0000-00000000000a'$q$);

-- owner-only writes, member reads (manager = cccc, viewer = dddd)
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-00000000000c';
select a('manager can read payments', $q$(select count(*) from rent_payments) > 0$q$);
select t('manager insert refused', $q$insert into rent_payments (account_id, property_id, unit_id, period_month, amount, received_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01',5,'2026-12-02')$q$, 'ZM370');
select t('manager update refused', $q$update rent_payments set bank_verified = false where amount = 3$q$, 'ZM370');
select t('manager delete refused', $q$delete from rent_messages$q$, 'ZM370');
select t('manager status rewrite refused', $q$update rent_month_status set status = 'late' where true$q$, 'ZM370');
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-00000000000d';
select a('viewer can read status', $q$(select count(*) from rent_month_status) > 0$q$);
select t('viewer insert refused', $q$insert into rent_messages (account_id, property_id, unit_id, period_month, kind, state, sent_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000002','2026-12-01','invoice','sent','2026-12-01')$q$, 'ZM370');
select t('viewer update refused', $q$update rent_messages set note = 'x'$q$, 'ZM370');
select t('viewer delete refused', $q$delete from rent_month_status$q$, 'ZM370');
reset role;
