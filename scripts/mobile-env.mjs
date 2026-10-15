// Writes apps/mobile/.env so Expo Go on a phone (same Wi-Fi) can reach the local Supabase API.
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

const ip = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254'))?.address;
if (!ip) {
  console.error('No Wi-Fi/LAN address found. Connect this computer to Wi-Fi.');
  process.exit(1);
}

let status;
try {
  status = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
} catch {
  console.error('Supabase is not running. Start Docker Desktop, then run: npm run db:start');
  process.exit(1);
}
const anon = /^ANON_KEY="?([^"\n]+)"?$/m.exec(status)?.[1];
if (!anon) {
  console.error('Could not read ANON_KEY from `supabase status`.');
  process.exit(1);
}

writeFileSync(
  new URL('../apps/mobile/.env', import.meta.url),
  `EXPO_PUBLIC_SUPABASE_URL=http://${ip}:54321\nEXPO_PUBLIC_SUPABASE_ANON_KEY=${anon}\n`,
);
console.log(`apps/mobile/.env → API at http://${ip}:54321`);
