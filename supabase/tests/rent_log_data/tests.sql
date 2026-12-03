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
select a('renewal outreach = lease end minus 90 days', $q$(select renewal_outreach_date from leases where id = 'a5000000-0000-0000-0000-000000000001') = date '2026-12-31' - 90$q$);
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
select t('other account cannot write into account A (same-account check fires before RLS)', $q$insert into rent_payments (account_id, property_id, unit_id, period_month, amount, received_on) values ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','a4000000-0000-0000-0000-000000000001','2026-12-01',1,'2026-12-01')$q$, 'ZM380');
reset role;
select a('every new table has account_id and RLS on', $q$(select count(*) from pg_class c join information_schema.columns k on k.table_name = c.relname and k.column_name = 'account_id' and k.table_schema = 'public' where c.relname in ('rent_payments','rent_month_status','rent_messages') and c.relrowsecurity) = 3$q$);
select a('no stored cross-entity total columns', $q$(select count(*) from information_schema.columns where table_schema = 'public' and table_name in ('rent_payments','rent_month_status','rent_messages') and column_name ~ '(total|portfolio|all_units)') = 0$q$);
