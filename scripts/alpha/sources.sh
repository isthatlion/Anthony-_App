#!/usr/bin/env bash
# Copies the source pipeline's results from this Mac to the online database: stored sources with
# their link checks, bulletins found, source profiles and run reports. Times, reports from testers
# and admin accounts are not touched.
#   npm run alpha:sources -- <project-ref> [diocese]      (diocese defaults to toronto)
# Stops if any online source was edited in the last week (it would be replaced).
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"
REF="${1:?Usage: npm run alpha:sources -- <project-ref> [diocese]}"
DIOCESE="${2:-toronto}"
[[ "$DIOCESE" =~ ^[a-z0-9-]+$ ]] || { echo "The diocese is its short name, e.g. toronto"; exit 1; }
DB=supabase_db_parish-finder
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"; docker exec "$DB" psql -U postgres -qc "drop schema if exists export cascade" >/dev/null 2>&1 || true' EXIT

online_count() {
  npx supabase db query --linked -o json "$1" | node -e '
    const r = JSON.parse(require("fs").readFileSync(0, "utf8")); const rows = Array.isArray(r) ? r : (r.rows ?? []);
    process.stdout.write(String(Object.values(rows[0] ?? { n: 0 })[0] ?? 0));'
}

EDITED="$(online_count "select count(*)::int as n from public.parish_source where updated_at > now() - interval '7 days'")"
if [ "$EDITED" != "0" ] && [ "${ALLOW_OVERWRITE:-}" != "1" ]; then
  echo "Stopped: $EDITED online source(s) were edited in the last week and would be replaced."
  echo "Run again with ALLOW_OVERWRITE=1 if that's intended."
  exit 1
fi

echo "1/3  Collecting this Mac's source results for diocese '$DIOCESE'"
docker exec "$DB" psql -U postgres -v ON_ERROR_STOP=1 -q <<SQL
drop schema if exists export cascade;
create schema export;
create table export.parish_source as
  select ps.* from public.parish_source ps join public.parish p on p.id = ps.parish_id
  join public.diocese d on d.id = p.diocese_id where d.slug = '$DIOCESE';
create table export.bulletin as select b.* from public.bulletin b where b.parish_id in (select parish_id from export.parish_source);
create table export.source_profile as select sp.* from public.source_profile sp where sp.parish_id in (select parish_id from export.parish_source);
create table export.pipeline_run as select * from public.pipeline_run;
create table export.pipeline_event as select e.* from public.pipeline_event e where e.parish_id in (select parish_id from export.parish_source);
SQL
docker exec "$DB" pg_dump -U postgres --data-only --inserts --rows-per-insert=200 --schema=export \
  | sed -E 's/"?export"?\./public./g' \
  | sed -E 's/^(INSERT INTO public\.(bulletin|pipeline_run|pipeline_event) \([^)]*\)) VALUES/\1 OVERRIDING SYSTEM VALUE VALUES/' \
  > "$WORK/data.sql"
node scripts/alpha/split-sql.mjs "$WORK/data.sql" "$WORK/part"

echo "2/3  Replacing the online copies"
npx supabase db query --linked "
  delete from public.pipeline_event; delete from public.pipeline_run;
  delete from public.source_profile; delete from public.bulletin;
  delete from public.parish_source where parish_id in (
    select p.id from public.parish p join public.diocese d on d.id = p.diocese_id where d.slug = '$DIOCESE')" >/dev/null
for f in "$WORK"/part-*.sql; do
  printf '     %s\r' "$(basename "$f")"
  npx supabase db query --linked -f "$f" >/dev/null
done
# Identity counters continue after the copied ids.
npx supabase db query --linked "
  select setval(pg_get_serial_sequence('public.bulletin', 'id'), greatest((select max(id) from public.bulletin), 1));
  select setval(pg_get_serial_sequence('public.pipeline_run', 'id'), greatest((select max(id) from public.pipeline_run), 1));
  select setval(pg_get_serial_sequence('public.pipeline_event', 'id'), greatest((select max(id) from public.pipeline_event), 1));" >/dev/null

echo "3/3  Checking"
npx supabase db query --linked "select (select count(*) from parish_source) as sources,
  (select count(*) from parish_source where health in ('ok','fixed')) as healthy,
  (select count(*) from bulletin) as bulletins, (select count(*) from source_profile) as profiles,
  (select count(distinct parish_id) from parish_public_sources) as parishes_with_public_sources"
