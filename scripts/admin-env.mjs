// Writes apps/admin/.env.local for the local admin site. Uses this Mac's Wi-Fi address when
// available, so the admin site also works from a phone or tablet on the same network.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { localSupabase } from './supabase-status.mjs';

const { apiUrl, anonKey } = localSupabase();
const ip = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254'))?.address;
const url = ip ? apiUrl.replace('127.0.0.1', ip) : apiUrl;
// Keep any other settings already in the file (such as the hCaptcha site key); only the two
// Supabase lines are rewritten. Local Supabase requires the "I am human" check (supabase/.env
// holds hCaptcha's public test secret), so default to hCaptcha's matching public test site key.
const file = new URL('../apps/admin/.env.local', import.meta.url);
const kept = existsSync(file)
  ? readFileSync(file, 'utf8').split('\n').filter((l) => l.trim() && !/^VITE_SUPABASE_(URL|ANON_KEY)=/.test(l))
  : [];
if (!kept.some((l) => l.startsWith('VITE_HCAPTCHA_SITE_KEY='))) kept.push('VITE_HCAPTCHA_SITE_KEY=10000000-ffff-ffff-ffff-000000000001');
writeFileSync(file, [`VITE_SUPABASE_URL=${url}`, `VITE_SUPABASE_ANON_KEY=${anonKey}`, ...kept].join('\n') + '\n');
console.log(`apps/admin/.env.local → ${url}${ip ? `  (admin site on this network: http://${ip}:5180)` : ''}`);
