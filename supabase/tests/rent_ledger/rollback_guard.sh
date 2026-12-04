#!/bin/bash
# usage: rollback_guard.sh <repo> -- after build + setup + rent_ledger/tests.sql on the disposable DB (127.0.0.1:${ZMR_TEST_PORT:-55434}).
# The 20261204300000 down must be refused (ZM384) with data, keep every object even when the runner does NOT stop on
# error, and succeed once empty; it must restore the 114 view (current_date) and the ZMRRE-82 legacy views.
set -u
export LC_ALL=${LC_ALL:-en_US.UTF-8}
P="/opt/homebrew/opt/postgresql@17/bin/psql -h 127.0.0.1 -p ${ZMR_TEST_PORT:-55434} -U postgres -d zmr -X -At -q"
D=$1/supabase/rollback/20261204300000_rent_ledger_guards_down.sql
OBJ="select count(*) from pg_class where relname in ('rent_needs_decision','v_rent_payments_unmapped','v_rent_month_evidence','v_rent_property_status','v_rent_owed_lines','v_rent_unit_ontime_12mo')"
ok() { [ "$1" = "$2" ] && echo PASS || echo FAIL; }
R1=$( ($P -c "begin" -f $D -c "rollback") 2>&1 | grep -c 'Rollback refused' )            # decisions exist
$P -f $D >/dev/null 2>&1                                                                  # plain run, no ON_ERROR_STOP
K1=$($P -c "$OBJ")
$P -c "update rent_needs_decision set resolved_at = resolved_at" >/dev/null 2>&1
$P -c "alter table rent_needs_decision disable trigger rent_needs_decision_no_delete" -c "delete from rent_needs_decision" -c "alter table rent_needs_decision enable trigger rent_needs_decision_no_delete"
R2=$( ($P -c "begin" -f $D -c "rollback") 2>&1 | grep -c 'Rollback refused' )            # statement_ref / notice_key data alone
$P -c "update payments set statement_ref = null, notice_key = null, verified_at = null"
R3=$( ($P -v ON_ERROR_STOP=1 -1 -f $D) 2>&1 | grep -c -i error )                         # clean when empty
G=$($P -c "select count(*) from pg_class where relname in ('rent_needs_decision','v_rent_payments_unmapped','v_rent_month_evidence','v_rent_property_status')")
V=$($P -c "select pg_get_viewdef('rent_month_status'::regclass) ~* 'current_date'")
L=$($P -c "select pg_get_viewdef('v_rent_owed_lines'::regclass) like '%rent_month_status_legacy%'")
C=$($P -c "select count(*) from information_schema.columns where table_name = 'payments' and column_name in ('statement_ref','notice_key')")
echo "refused with decisions: $([ "$R1" -ge 1 ] && echo PASS || echo FAIL); objects kept after unguarded run (6): $(ok "$K1" 6); refused on statement_ref/notice_key data alone: $([ "$R2" -ge 1 ] && echo PASS || echo FAIL)"
echo "ok when empty: $([ "$R3" -eq 0 ] && echo PASS || echo FAIL); new objects gone (0): $(ok "$G" 0); 114 view restored with current_date: $(ok "$V" t); legacy owed view back on legacy table: $(ok "$L" t); payments columns gone (0): $(ok "$C" 0)"
[ "$R1" -ge 1 ] && [ "$K1" = 6 ] && [ "$R2" -ge 1 ] && [ "$R3" -eq 0 ] && [ "$G" = 0 ] && [ "$V" = t ] && [ "$L" = t ] && [ "$C" = 0 ]
