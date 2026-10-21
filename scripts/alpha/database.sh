#!/usr/bin/env bash
# Puts Anthony's database online (hosted Supabase): tables and functions, then a copy of the
# parishes and times from this Mac. Run once you've done `npx supabase login`.
#   npm run alpha:db -- <project-ref> [diocese]
# With a diocese (e.g. `toronto`), only that diocese's parishes go online.
# Re-running replaces the online parish data with this Mac's copy (it stops if testers have filed reports).
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"
REF="${1:?Usage: npm run alpha:db -- <project-ref> [diocese]   (the ref is in your Supabase project URL)}"
DIOCESE="${2:-}"
if [ -n "$DIOCESE" ] && ! [[ "$DIOCESE" =~ ^[a-z0-9-]+$ ]]; then
  echo "The diocese is its short name, e.g. toronto"; exit 1
fi
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "1/4  Linking this folder to Supabase project $REF"
echo "     (it asks for the database password you chose when creating the project; it isn't shown or saved here)"
npx supabase link --project-ref "$REF"

echo "2/4  Creating tables and functions online"
npx supabase db push --linked

# Once the admin site edits the online database, copying this Mac's data over it would undo those
# edits. Stop unless explicitly allowed.
if [ "${ALLOW_OVERWRITE:-}" != "1" ]; then
  echo "Stopped: the admin site now edits the online database directly, and this copy would replace"
  echo "those edits with this Mac's data. If you really mean to, run it again with ALLOW_OVERWRITE=1."
  exit 1
fi

REPORTS="$(npx supabase db query --linked -o json "select count(*)::int as n from public.correction_report" | node -e '
  const r = JSON.parse(require("fs").readFileSync(0, "utf8")); const rows = Array.isArray(r) ? r : (r.rows ?? []);
  process.stdout.write(String(rows[0]?.n ?? 0));' 2>/dev/null || echo 0)"
if [ "$REPORTS" != "0" ]; then
  echo "Stopped: the online database has $REPORTS problem report(s) from testers, and copying would erase them."
  echo "Deal with them in the admin site first (or ask Claude to copy only the schedule changes)."
  exit 1
fi

echo "3/4  Copying parishes and times from this Mac"
# Not copied: admin accounts and report emails (create admins again online), settings (made by the migrations).
npx supabase db dump --local --data-only --schema public \
  -x public.app_admin -x public.app_setting -x public.correction_report -x public.directory_index_run \
  -f "$WORK/data.sql" >/dev/null
node scripts/alpha/split-sql.mjs "$WORK/data.sql" "$WORK/part"
npx supabase db query --linked "truncate table public.service_occurrence, public.verification, public.schedule_exception,
  public.service, public.schedule_season, public.parish_source, public.parish, public.diocese cascade" >/dev/null
for f in "$WORK"/part-*.sql; do
  printf '     %s\r' "$(basename "$f")"
  npx supabase db query --linked -f "$f" >/dev/null
done
# Checks were done by admin accounts that exist only on this Mac.
npx supabase db query --linked "update public.verification set verified_by = null" >/dev/null
if [ -n "$DIOCESE" ]; then
  echo "     Keeping only diocese '$DIOCESE' online"
  npx supabase db query --linked "delete from public.parish where diocese_id in (select id from public.diocese where slug <> '$DIOCESE');
    delete from public.diocese where slug <> '$DIOCESE'" >/dev/null
fi

echo "4/4  Checking"
npx supabase db query --linked "select (select string_agg(name, ', ') from diocese) as dioceses, (select count(*) from parish) as parishes, (select count(*) from service where status = 'live') as times, (select count(*) from service_occurrence) as upcoming"
echo "Done. Next (if the app changed): npm run alpha:web -- $REF"
