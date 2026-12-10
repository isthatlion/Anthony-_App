# Anthony: outstanding to-do list

Last updated 2026-12-10, at the end of the session that added group types, symbols, logos and banners.
Everything below that line was live on both websites and pushed to GitHub (`main`, 08231c5).

## To pick up first

- [ ] **Try a logo and a banner upload on the live admin site.** Both were only tested on this Mac.
      Check they show on the live app's Groups tile and group page.
- [ ] **Add real groups online.** The test groups (Theology on Tap Corktown, Don Bosco House) exist
      only on this Mac, so the live Groups tab is empty.
- [ ] **Allow email links back to the admin site.** In the hosted Supabase project
      (`moyxfmfzkjudgnsfcqua`), Authentication → URL Configuration, add these redirect URLs:
      `https://isthatlion.github.io/Anthony-_App/admin/**` (GitHub Pages) and
      `https://anthony-admin.netlify.app/**`. Until then password-reset, invite and sign-up
      links can't come back to the admin site.
- [ ] **Decide what to do with the Netlify copies** now that GitHub Pages publishes on every push
      (see "Hosting" below). They don't update by themselves any more.
- [ ] **Nightly refresh of upcoming times.** The online times run out around **13 Feb 2027**. Needs a
      scheduled daily job (`npm run occurrences` against the online database). Must be done before then.

## Going fully public (sign-ups from the live site)

- [ ] Real hCaptcha site key and secret for the online project (`HCAPTCHA_SITE_KEY=… npm run alpha:admin`).
- [ ] Email sending (SMTP, e.g. Gmail) so confirmation and reset emails go out online.
- [ ] Remove the Netlify password lock on the admin site once the above is in place.
- [ ] An admin tool to reset someone's two-factor if they lose their authenticator (none exists).

## Bigger plans on hold

- **Parish manager accounts:** phase 4 (emails through SMTP; the weekly "times still correct?"
  reminder was set aside), phase 5 (audit history page with undo), conflict queue, README.
- **Anthony's own AI (no outside AI services):** phases A and B done. Next is **phase C**: plug the
  model into the weekly check, with the rule reader cross-checking. Then phase D: weekly self-retraining.
  Waiting on a "go".
- **Bulletin reader v2:** step 1 done. Next steps:
  - 2: learn from reviews on the Bulletins page.
  - 3: run directly on the online database, with safeguards; back up first, and the first run publishes nothing.
  - 4: schedule it weekly (Monday 3 am) plus the nightly refresh above.
- **Source pipeline online:** it still writes to this Mac's database, so the online Sources and
  Bulletins pages stay empty.
- **TestFlight / real phone app:** needs the $99 Apple developer program.
- **Eastern Catholic parishes** awaiting an official source: see `docs/coverage-todo.md`.

## Known problems (not urgent)

- The daylight-saving fall-back test in `packages/shared` (recurrence) fails on `main`.
- A type error in `packages/shared/src/community.ts` (around line 219).
- A lint error in `apps/mobile/src/components/LocationPicker.tsx` (set-state-in-effect).
- Notification icon not wired up yet (no push notifications yet).
- The admin site's colours differ slightly from the app's palette.

## Housekeeping

- [ ] Trash the old copy of the project in `~/Desktop/Claude` once you're happy the external drive
      copy is complete (it has been the working copy since 2026-12-09).
- [ ] Online backups are in `/Volumes/Anthony/Claude/backups/` (the latest is
      `2026-12-10-before-group-types-logos`).

## Hosting

Every push to `main` on GitHub builds and publishes both sites on GitHub Pages
(`.github/workflows/pages.yml`, build in `scripts/pages/build.sh`):
- App: https://isthatlion.github.io/Anthony-_App/
- Admin: https://isthatlion.github.io/Anthony-_App/admin/ (public address; sign-in and two-factor
  protect it, but there's no Netlify-style password lock in front of it)

The older Netlify sites (`npm run alpha:web` / `alpha:admin`) still work but only update when run by hand.

## Starting up again

1. Plug in the external drive and open Docker Desktop.
2. `npm run db:start`, then `npm run mobile` and `npm run admin` (admin at http://localhost:5180).
3. Publishing: see `docs/alpha.md`. Never run `supabase db reset` without a backup; it wipes accounts.
