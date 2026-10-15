import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const configError =
  !url || !anonKey
    ? 'App is not configured. From the project folder, run: npm run mobile'
    : null;

// Read-only public client. No user accounts, so no session handling.
export const supabase = createClient(url ?? 'http://invalid.localhost', anonKey ?? 'missing', {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
