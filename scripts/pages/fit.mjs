// Adjusts the built sites for GitHub Pages (see build.sh):
// - the app's own index.html and manifest point at the sub-folder (Expo only moves its bundles);
// - 404.html: Pages has no rewrites, so deep links (/parish/…, /admin/requests) fall through to
//   this copy of the page, which then shows the right screen;
// - .nojekyll: otherwise Pages hides folders starting with "_", such as Expo's _expo/.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dir, base] = process.argv.slice(2);
const prefix = (s) => s.replace(/(href|src|content)="\/(?!\/)(?!Anthony)/g, `$1="${base}/`);

for (const file of ['index.html']) {
  const p = join(dir, file);
  writeFileSync(p, prefix(readFileSync(p, 'utf8')).split(`${base}${base}/`).join(`${base}/`));
}
const manifest = join(dir, 'manifest.json');
if (existsSync(manifest)) {
  const m = JSON.parse(readFileSync(manifest, 'utf8'));
  const fix = (u) => (u.startsWith('/') && !u.startsWith(`${base}/`) ? `${base}${u}` : u);
  m.start_url = `${base}/`;
  m.scope = `${base}/`;
  m.icons = m.icons.map((i) => ({ ...i, src: fix(i.src) }));
  writeFileSync(manifest, JSON.stringify(m, null, 2));
}
// Pages has one 404.html for the whole site. An admin deep link (e.g. a password-reset link to
// /admin/reset#…) is sent to the admin page, which puts the full address back before it starts.
const toAdmin = `<script>(function(){var a='${base}/admin/';if(location.pathname.indexOf(a)===0&&location.pathname!==a){sessionStorage.setItem('anthony-admin-path',location.href);location.replace(a);}})();</script>`;
writeFileSync(join(dir, '404.html'), readFileSync(join(dir, 'index.html'), 'utf8').replace('<head>', `<head>${toAdmin}`));
const restore = `<script>(function(){var p=sessionStorage.getItem('anthony-admin-path');if(p){sessionStorage.removeItem('anthony-admin-path');history.replaceState(null,'',p);}})();</script>`;
const adminIndex = join(dir, 'admin', 'index.html');
if (existsSync(adminIndex)) writeFileSync(adminIndex, readFileSync(adminIndex, 'utf8').replace('<head>', `<head>${restore}`));
writeFileSync(join(dir, '.nojekyll'), '');
