#!/usr/bin/env bash
# Builds the web version of Anthony against the online database and publishes it on Netlify.
#   npm run alpha:web -- <project-ref>
# The first run asks you to log in to Netlify and to create a site (pick a name, e.g. anthony-alpha).
# Netlify only uploads: the build is done here (its own build runs from the wrong folder).
set -euo pipefail
cd "$(dirname "$0")/../.."
REF="${1:?Usage: npm run alpha:web -- <project-ref>}"

echo "1/3  Getting the public API key for project $REF"
KEY="$(npx supabase projects api-keys --project-ref "$REF" -o json | node -e '
  const keys = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const k = keys.find((x) => x.name === "anon") ?? keys.find((x) => x.type === "publishable");
  if (!k) { console.error("No public (anon) key found"); process.exit(1); }
  process.stdout.write(k.api_key);')"
# Public by design: the app reads only what row-level security allows anyone to read.
printf 'EXPO_PUBLIC_SUPABASE_URL=https://%s.supabase.co\nEXPO_PUBLIC_SUPABASE_ANON_KEY=%s\n' "$REF" "$KEY" > apps/mobile/.env.production.local

echo "2/3  Building the web app"
rm -rf apps/mobile/dist
(cd apps/mobile && npx expo export --platform web >/dev/null)

echo "3/3  Publishing on Netlify"
npx --yes netlify-cli deploy --prod --no-build --filter @parish/mobile --dir apps/mobile/dist
