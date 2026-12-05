# Migration gate (backup, restore, compare)

R-001 level 2: a database change needs a scripted backup, restore and compare before it counts.

```
python3 -I tools/db-gate/migration_gate.py \
  --target-url-file <mode-600 file holding the target URL> \
  --migration supabase/migrations/<ts>_<name>.sql \
  --rollback  supabase/rollback/<ts>_<name>_down.sql [--apply]
```
Without `--apply` the target is only read. Practice and production use their own URL file, filled
by the owner through masked input (see supabase/APPLY-20260929020000.md). Never `--linked` for Practice.
Needs postgresql@17 client/server binaries (PG_BIN) and `supabase` for the history repair on --apply.
Output is counts and table names only. Local proof run: see ZMRRE-82.
