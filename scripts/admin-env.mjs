// Writes apps/admin/.env.local for the local admin site. Uses this Mac's Wi-Fi address when
// available, so the admin site also works from a phone or tablet on the same network.
import { writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { localSupabase } from './supabase-status.mjs';

const { apiUrl, anonKey } = localSupabase();
const ip = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254'))?.address;
const url = ip ? apiUrl.replace('127.0.0.1', ip) : apiUrl;
writeFileSync(new URL('../apps/admin/.env.local', import.meta.url), `VITE_SUPABASE_URL=${url}\nVITE_SUPABASE_ANON_KEY=${anonKey}\n`);
console.log(`apps/admin/.env.local → ${url}${ip ? `  (admin site on this network: http://${ip}:5180)` : ''}`);
