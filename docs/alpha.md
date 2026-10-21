# Anthony alpha: a link anyone can open on their iPhone

**Live at https://anthonyalpha.netlify.app** (Supabase project `moyxfmfzkjudgnsfcqua`, Toronto only).
**Admin site: https://anthony-admin.netlify.app**, private (Netlify sign-in, then your admin login), and edits
the online database directly, so changes reach testers at once. Publish admin changes with
`npm run alpha:admin -- moyxfmfzkjudgnsfcqua`. Because of this, `alpha:db` (which copies this Mac's data
over the online copy) now refuses to run unless `ALLOW_OVERWRITE=1` is set.

The alpha is the web version of Anthony, published at a Netlify address and backed by a hosted
copy of the database. Testers open the link in Safari, tap **Share → Add to Home Screen**, and
Anthony appears on their home screen with its own icon. No App Store and no Expo Go.

What's different from the phone app: maps are OpenStreetMap (Leaflet) instead of Apple/Google
Maps, and it runs inside Safari underneath. TestFlight (the real app) comes later and uses the same
online database.

## One-time setup (about 20 minutes)

### 1. Supabase (the online database) — free

1. Go to **supabase.com** and choose **Start your project**. Sign up with GitHub or email.
2. **New project**:
   - Name: `anthony`
   - Database password: use **Generate a password**, and save it in your password manager.
   - Region: **Canada (Central)**
   - Plan: Free
3. When it's ready, copy the **project ref** from the address bar:
   `supabase.com/dashboard/project/`**`abcdefghijklmnop`**.
4. In a terminal in the `parish-finder` folder, run `npx supabase login` and approve in the browser.

### 2. Netlify (the website) — free

1. Go to **netlify.com**, choose **Sign up**, and sign up with GitHub or email.

## Publish

```bash
npm run alpha:db -- <project-ref> toronto
```
Copies the tables, then the Archdiocese of Toronto's parishes and times from this Mac (leave off
`toronto` to copy every diocese). It asks once for the database
password from step 1 (typed into the terminal, never saved in the project).

```bash
npm run alpha:web -- <project-ref>
```
Builds the web app against the online database and publishes it. The first time, it opens
Netlify to log in and asks you to create a site: choose **Create & configure a new project**
and a name such as `anthony-alpha`. Your link is then `https://anthony-alpha.netlify.app`.

Run `alpha:web` again whenever the app changes; run `alpha:db` again to send new schedule data
(it stops rather than erase problem reports testers have sent).

## What testers do

1. Open the link in **Safari** on iPhone.
2. Tap **Share** (the square with an arrow), then **Add to Home Screen**, then **Add**.
3. Open **Anthony** from the home screen and choose a location.

## Not set up yet

- **Daily refresh of upcoming times.** The copy holds about 4 months of upcoming times, so the
  alpha stays current until roughly mid-February 2027. A scheduled nightly job comes with phase 6.
- **Netlify badge.** The free plan shows a "Powered by Netlify" badge in the bottom-right corner
  (it partly covers the More tab). Moving to Cloudflare Pages (also free) would remove it.
- **Source pipeline online.** The weekly source pipeline still runs against this Mac's database,
  so the online admin site's Sources page stays empty until the pipeline is pointed online.
