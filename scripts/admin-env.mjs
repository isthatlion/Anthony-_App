// Writes apps/admin/.env.local for the local admin site.
import { writeFileSync } from 'node:fs';
import { localSupabase } from './supabase-status.mjs';

const { apiUrl, anonKey } = localSupabase();
writeFileSync(
  new URL('../apps/admin/.env.local', import.meta.url),
  `VITE_SUPABASE_URL=${apiUrl}\nVITE_SUPABASE_ANON_KEY=${anonKey}\n`,
);
console.log(`apps/admin/.env.local → ${apiUrl}`);
