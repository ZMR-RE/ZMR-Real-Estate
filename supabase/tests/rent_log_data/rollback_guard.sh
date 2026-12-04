#!/bin/bash
# usage: rollback_guard.sh <repo> -- after run.sh-style build + tests on the disposable DB (127.0.0.1:${ZMR_TEST_PORT:-55434}).
# Rollback must be refused (ZM384) while data exists, and succeed once the tables are empty.
set -u
export LC_ALL=${LC_ALL:-en_US.UTF-8}
P="/opt/homebrew/opt/postgresql@17/bin/psql -h 127.0.0.1 -p ${ZMR_TEST_PORT:-55434} -U postgres -d zmr -X -At -q"
DOWN=$1/supabase/rollback/20261203100000_rent_log_data_down.sql
R1=$( ($P -c "begin" -f $DOWN -c "rollback") 2>&1 | grep -c 'Rollback refused' )
$P -c "truncate rent_payments, rent_month_status, rent_messages; update units set unit_code = null, drive_folder_url = null; update leases set grace_days = null, lease_url = null, lease_drive_file_id = null"
R2=$( ($P -v ON_ERROR_STOP=1 -1 -f $DOWN) 2>&1 | grep -c -i error )
echo "rollback refused with data: $([ "$R1" -ge 1 ] && echo PASS || echo FAIL); rollback ok when empty: $([ "$R2" -eq 0 ] && echo PASS || echo FAIL)"
[ "$R1" -ge 1 ] && [ "$R2" -eq 0 ]
