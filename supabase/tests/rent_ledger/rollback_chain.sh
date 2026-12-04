#!/bin/bash
# usage: rollback_chain.sh <repo> -- after build + setup + rent_ledger/tests.sql on the disposable DB (127.0.0.1:${ZMR_TEST_PORT:-55434}).
# Rolls the whole rent log stack back in reverse order: 20261204300000 (ZMRRE-109 port), then 20261204200000 (ZMRRE-114),
# then 20261203100000 (ZMRRE-82). Each step must be refused with data and succeed when empty; 82's own guard script runs last.
set -u
export LC_ALL=${LC_ALL:-en_US.UTF-8}
D=$(cd "$(dirname "$0")" && pwd)
P="/opt/homebrew/opt/postgresql@17/bin/psql -h 127.0.0.1 -p ${ZMR_TEST_PORT:-55434} -U postgres -d zmr -X -At -q"
bash $D/rollback_guard.sh "$1" || { echo "CHAIN FAIL at 20261204300000"; exit 1; }
RF=$( ($P -c "begin" -f "$1/supabase/rollback/20261204200000_rent_payments_ledger_status_view_down.sql" -c "rollback") 2>&1 | grep -c "Rollback refused" )   # 114 refuses while no-invoice payments exist
$P -c "delete from payments where invoice_id is null"
R=$( ($P -v ON_ERROR_STOP=1 -1 -f "$1/supabase/rollback/20261204200000_rent_payments_ledger_status_view_down.sql") 2>&1 | grep -c -i error )
T=$($P -c "select relkind from pg_class where relname = 'rent_month_status'")
echo "20261204200000 refused with no-invoice payments: $([ "$RF" -ge 1 ] && echo PASS || echo FAIL); down ok when none: $([ "$R" -eq 0 ] && echo PASS || echo FAIL); rent_month_status is a table again: $([ "$T" = r ] && echo PASS || echo FAIL)"
[ "$RF" -ge 1 ] && [ "$R" -eq 0 ] && [ "$T" = r ] || exit 1
bash $D/../rent_log_data/rollback_guard.sh "$1" || { echo "CHAIN FAIL at 20261203100000"; exit 1; }
echo "CHAIN PASS"
