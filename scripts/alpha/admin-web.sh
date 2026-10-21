#!/usr/bin/env bash
# Builds the admin site against the online database and publishes it on Netlify (a separate site
# from the app). Sign-in is required; only accounts in app_admin can see or change anything.
#   npm run alpha:admin -- <project-ref>
# The first run asks you to create a Netlify site (pick a name, e.g. anthony-admin).
set -euo pipefail
cd "$(dirname "$0")/../.."
REF="${1:?Usage: npm run alpha:admin -- <project-ref>}"

echo "1/3  Getting the public API key for project $REF"
KEY="$(npx supabase projects api-keys --project-ref "$REF" -o json | node -e '
  const keys = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const k = keys.find((x) => x.name === "anon") ?? keys.find((x) => x.type === "publishable");
  if (!k) { console.error("No public (anon) key found"); process.exit(1); }
  process.stdout.write(k.api_key);')"
# Environment variables take precedence over apps/admin/.env.local (this Mac's database).
export VITE_SUPABASE_URL="https://$REF.supabase.co"
export VITE_SUPABASE_ANON_KEY="$KEY"

echo "2/3  Building the admin site"
npm run -w @parish/admin build >/dev/null
if grep -rqE ":54321|//192\.168\." apps/admin/dist/assets/; then
  echo "The build still points at this Mac's database; not publishing."; exit 1
fi

echo "3/3  Publishing on Netlify"
npx --yes netlify-cli deploy --prod --no-build --filter @parish/admin --dir apps/admin/dist
