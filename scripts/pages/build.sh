#!/usr/bin/env bash
# Builds the web app and the admin site for GitHub Pages, into site/:
#   site/        the app       https://isthatlion.github.io/Anthony-_App/
#   site/admin/  the admin     https://isthatlion.github.io/Anthony-_App/admin/
# Run by .github/workflows/pages.yml on every push to main; works the same on this Mac:
#   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=<public key> bash scripts/pages/build.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${SUPABASE_URL:?Set SUPABASE_URL (the online database)}"
: "${SUPABASE_ANON_KEY:?Set SUPABASE_ANON_KEY (its public key)}"
BASE="${PAGES_BASE:-/Anthony-_App}"   # the repository's name: Pages serves it from this folder

rm -rf site

echo "1/3  Building the web app"
export EXPO_PUBLIC_SUPABASE_URL="$SUPABASE_URL" EXPO_PUBLIC_SUPABASE_ANON_KEY="$SUPABASE_ANON_KEY"
export EXPO_BASE_URL="$BASE" EXPO_PUBLIC_BASE_URL="$BASE"
export EXPO_PUBLIC_WEB_URL="https://isthatlion.github.io$BASE"
rm -f apps/mobile/.env.production.local
rm -rf apps/mobile/dist
(cd apps/mobile && npx expo export --platform web --clear >/dev/null)
cp -R apps/mobile/dist site

echo "2/3  Building the admin site"
VITE_SUPABASE_URL="$SUPABASE_URL" VITE_SUPABASE_ANON_KEY="$SUPABASE_ANON_KEY" VITE_HCAPTCHA_SITE_KEY="${HCAPTCHA_SITE_KEY:-}" \
  ADMIN_BASE="$BASE/admin/" npm run -w @parish/admin build >/dev/null
cp -R apps/admin/dist site/admin

echo "3/3  Fitting both to GitHub Pages"
node scripts/pages/fit.mjs site "$BASE"

if grep -rqE ":54321|//192\.168\." site; then
  echo "The build points at this Mac's database; not publishing."; exit 1
fi
if grep -rq "10000000-ffff-ffff-ffff-000000000001" site/admin; then
  echo "The admin build contains hCaptcha's test key; not publishing."; exit 1
fi
echo "Built into site/"
