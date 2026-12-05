#!/usr/bin/env python3
"""Backup, restore and compare gate for ONE Supabase migration (R-001 level 2).

Usage:
  migration_gate.py --target-url-file FILE --migration FILE --rollback FILE [--apply] [--keep]

  FILE for --target-url-file holds one Postgres connection URL (mode 600, filled by
  the owner through masked input, never printed, never committed). Never use the
  CLI `--linked` link for Practice: it points at production.

Steps (stops at the first failure; exit 0 only if every step passes):
  1. Fingerprint every existing public table of the TARGET (row count + md5 of rows,
     projected on the columns that exist now). Read-only.
  2. pg_dump the target's public schema + data to a temp file (the backup).
  3. Restore the dump into a throwaway local scratch cluster; its fingerprint must
     equal step 1 (the backup is proven restorable and complete).
  4. On the scratch copy: apply the migration; existing tables must be unchanged;
     check new tables (empty, RLS on); apply the rollback; fingerprint must equal
     step 1 and the new objects must be gone; re-apply the migration.
  5. Only with --apply: apply the migration to the TARGET in ONE transaction, record
     it with `supabase migration repair --status applied`, re-fingerprint the
     existing tables (must equal step 1), read back new tables (exist, empty, RLS on).
Without --apply the target is only read (steps 1-2). Output carries counts and table
names only, never row values. Temp files live in a private temp dir and are deleted
unless --keep.
"""
import difflib, argparse, hashlib, json, os, re, shutil, subprocess, sys, tempfile, time

os.environ.setdefault("LC_ALL", "en_US.UTF-8")  # macOS postgres refuses to start without a valid locale
PG = os.environ.get("PG_BIN", "/opt/homebrew/opt/postgresql@17/bin")
SCRATCH_PORT = os.environ.get("GATE_SCRATCH_PORT", "55441")
BOOTSTRAP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "scratch_bootstrap.sql")


def sh(cmd, check=True, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if check and r.returncode != 0:
        raise RuntimeError("%s failed: %s" % (os.path.basename(cmd[0]), r.stderr.strip()[:500]))
    return r


def psql(url, sql=None, file=None, one_tx=False, tuples=True):
    cmd = [PG + "/psql", url, "-X", "-q", "-v", "ON_ERROR_STOP=1"]
    if tuples:
        cmd += ["-At"]
    if one_tx:
        cmd += ["-1"]
    cmd += ["-f", file] if file else ["-c", sql]
    return sh(cmd).stdout


def tables_and_columns(url):
    out = psql(url, """select c.table_name, string_agg(quote_ident(c.column_name), ',' order by c.ordinal_position)
        from information_schema.columns c join information_schema.tables t
          on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
        where c.table_schema = 'public' group by c.table_name order by 1""")
    return {l.split("|")[0]: l.split("|")[1] for l in out.splitlines() if l}


def fingerprint(url, spec):
    """spec: {table: 'col1,col2'}; same projection is used before and after."""
    res = {}
    for t, cols in spec.items():
        q = ("select count(*) || ':' || md5(coalesce(string_agg(r::text, '|' order by r::text), '')) "
             'from (select %s from public."%s") r' % (cols, t))
        res[t] = psql(url, q).strip()
    return res


def schema_dump(url):
    out = sh([PG + "/pg_dump", url, "-n", "public", "--schema-only", "--no-owner", "--no-privileges"]).stdout
    return "\n".join(l for l in out.splitlines() if not l.startswith("\\restrict") and not l.startswith("\\unrestrict"))


def diff(a, b):
    return sorted(t for t in a if a[t] != b.get(t))


def new_objects(url, tables):
    out = {}
    for t in tables:
        out[t] = psql(url, "select (select count(*) from public.%s)::text || ':' || "
                           "(select relrowsecurity::text from pg_class where oid = 'public.%s'::regclass)" % (t, t)).strip()
    return out


class Scratch:
    def __init__(self, tmp):
        self.dir = os.path.join(tmp, "pgdata")
        self.url = "postgresql://postgres@127.0.0.1:%s/postgres" % SCRATCH_PORT

    def start(self):
        sh([PG + "/initdb", "-D", self.dir, "-U", "postgres", "--auth=trust", "-E", "UTF8", "--locale=C"])
        sh([PG + "/pg_ctl", "-D", self.dir, "-o", "-p %s -k '' -c listen_addresses=127.0.0.1" % SCRATCH_PORT,
            "-l", os.path.join(self.dir, "pg.log"), "-w", "start"])

    def stop(self):
        sh([PG + "/pg_ctl", "-D", self.dir, "-m", "fast", "stop"], check=False)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--target-url-file", required=True)
    ap.add_argument("--migration", required=True)
    ap.add_argument("--rollback", required=True)
    ap.add_argument("--new-tables", help="comma list; default: tables created by the migration file")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--keep", action="store_true")
    ap.add_argument("--result", help="write the JSON result here")
    a = ap.parse_args()
    t0 = time.time()
    if os.stat(a.target_url_file).st_mode & 0o077:
        sys.exit("refusing: target url file must be mode 600")
    target = open(a.target_url_file).read().strip()
    mig_sql = open(a.migration).read()
    version = os.path.basename(a.migration).split("_")[0]
    new_tables = (a.new_tables.split(",") if a.new_tables
                  else re.findall(r"^create table (\w+) \(", mig_sql, re.M))
    tmp = tempfile.mkdtemp(prefix="migration-gate-")
    os.chmod(tmp, 0o700)
    scratch = Scratch(tmp)
    result = {"migration": os.path.basename(a.migration), "steps": {}, "mismatches": 0, "applied_to_target": False}
    ok = False
    spec = {}
    try:
        spec = tables_and_columns(target)
        before = fingerprint(target, spec)
        already = [t for t in new_tables if t in spec]
        if already:
            raise RuntimeError("new tables already exist on target: %s" % already)
        result["steps"]["1_fingerprint_target"] = "%d tables" % len(spec)

        dump = os.path.join(tmp, "backup.dump")
        sh([PG + "/pg_dump", target, "-n", "public", "-Fc", "--no-owner", "--no-privileges", "-f", dump])
        result["steps"]["2_backup"] = "dump %d bytes sha256 %s" % (
            os.path.getsize(dump), hashlib.sha256(open(dump, "rb").read()).hexdigest()[:16])

        scratch.start()
        psql(scratch.url, "create database gate", tuples=False)
        s_url = scratch.url.rsplit("/", 1)[0] + "/gate"
        psql(s_url, file=BOOTSTRAP, tuples=False)
        ids = psql(target, "select id from auth.users").split()
        for i in ids:
            psql(s_url, "insert into auth.users (id) values ('%s') on conflict do nothing" % i, tuples=False)
        psql(s_url, "drop schema public cascade", tuples=False)  # the dump recreates it
        sh([PG + "/pg_restore", "-d", s_url, "--no-owner", "--no-privileges", "--exit-on-error", dump])
        bad = diff(before, fingerprint(s_url, spec))
        result["steps"]["3_restore_matches_backup"] = "%d tables compared, mismatches %d" % (len(spec), len(bad))
        if bad:
            result["mismatches"] += len(bad)
            raise RuntimeError("restored copy differs from target: %s" % bad)

        schema_before = schema_dump(s_url)
        psql(s_url, file=a.migration, one_tx=True, tuples=False)
        bad = diff(before, fingerprint(s_url, spec))
        nt = new_objects(s_url, new_tables)
        if bad or any(v != "0:true" for v in nt.values()):
            result["mismatches"] += len(bad)
            raise RuntimeError("scratch apply: changed=%s new=%s" % (bad, nt))
        psql(s_url, file=a.rollback, one_tx=True, tuples=False)
        gone = psql(s_url, "select count(*) from pg_class where relname = any('{%s}') and relnamespace = 'public'::regnamespace"
                    % ",".join(new_tables)).strip()
        bad = diff(before, fingerprint(s_url, spec))
        sdiff = [l for l in difflib.unified_diff(schema_before.splitlines(), schema_dump(s_url).splitlines(), lineterm="", n=0)
                 if l[:1] in "+-" and l[:3] not in ("+++", "---")]
        result["steps"]["4a_schema_dump_diff_after_rollback"] = "%d differing lines" % len(sdiff)
        if sdiff:
            raise RuntimeError("schema differs after rollback (leftover objects): %s" % sdiff[:6])
        if bad or gone != "0":
            result["mismatches"] += len(bad)
            raise RuntimeError("scratch rollback: changed=%s leftover_new_tables=%s" % (bad, gone))
        psql(s_url, file=a.migration, one_tx=True, tuples=False)
        result["steps"]["4_scratch_apply_rollback_reapply"] = (
            "%d existing tables unchanged after apply and after rollback; %d new tables empty with RLS on"
            % (len(spec), len(new_tables)))

        if a.apply:
            psql(target, file=a.migration, one_tx=True, tuples=False)
            result["applied_to_target"] = True
            if shutil.which("supabase") and not os.environ.get("GATE_SKIP_REPAIR"):
                sh(["supabase", "migration", "repair", "--status", "applied", version, "--db-url", target])
            bad = diff(before, fingerprint(target, spec))
            nt = new_objects(target, new_tables)
            result["steps"]["5_target_apply_readback"] = "changed=%s new=%s" % (bad, nt)
            if bad or any(v != "0:true" for v in nt.values()):
                result["mismatches"] += len(bad)
                raise RuntimeError("target after apply: changed=%s new=%s" % (bad, nt))
        ok = True
    except Exception as e:
        result["error"] = str(e)[:600]
    finally:
        scratch.stop()
        if not a.keep:
            shutil.rmtree(tmp, ignore_errors=True)
    result["tables_compared"] = len(spec)
    result["seconds"] = round(time.time() - t0, 1)
    result["verdict"] = "PASS" if ok else "FAIL"
    if a.result:
        json.dump(result, open(a.result, "w"), indent=1)
    print("GATE %s: %s tables compared, mismatches = %d, applied_to_target=%s, %.1fs%s" % (
        result["verdict"], result["tables_compared"], result["mismatches"], result["applied_to_target"],
        result["seconds"], "" if ok else " | " + result.get("error", "")))
    for k, v in result["steps"].items():
        print("  " + k + ": " + v)
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
