// Reads local Supabase connection details from `supabase status`.
import { execSync } from 'node:child_process';

export function localSupabase() {
  let out;
  try {
    out = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    console.error('Supabase is not running. Start Docker Desktop, then run: npm run db:start');
    process.exit(1);
  }
  const get = (k) => new RegExp(`^${k}="?([^"\\n]+)"?$`, 'm').exec(out)?.[1];
  return { apiUrl: get('API_URL'), anonKey: get('ANON_KEY'), serviceRoleKey: get('SERVICE_ROLE_KEY') };
}
