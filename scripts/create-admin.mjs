// Creates (or promotes) an admin account for the admin site.
//   npm run admin:create-user -- someone@example.com                 this Mac's database
//   npm run admin:create-user -- someone@example.com --online <ref>  the online (Supabase) database
// The password is typed here in the terminal (hidden) and never stored in files.
// For automation, ADMIN_PASSWORD may be supplied in the environment instead.
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { localSupabase } from './supabase-status.mjs';

const email = process.argv[2];
const onlineAt = process.argv.indexOf('--online');
const onlineRef = onlineAt > 0 ? process.argv[onlineAt + 1] : null;
if (!email || !email.includes('@')) {
  console.error('Usage: npm run admin:create-user -- someone@example.com');
  process.exit(1);
}

/** Reads a line from the terminal without showing what's typed (raw mode, no echo at all). */
function askHidden(prompt) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) return reject(new Error('Run this in a terminal, or set ADMIN_PASSWORD.'));
    process.stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (ch === '\u0003') {
          // Ctrl-C
          stdin.setRawMode(false);
          process.stdout.write('\n');
          process.exit(130);
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

let password = process.env.ADMIN_PASSWORD;
if (!password) {
  password = await askHidden('Choose a password (at least 10 characters): ');
  if ((await askHidden('Type it again: ')) !== password) {
    console.error('Passwords did not match.');
    process.exit(1);
  }
}
if (password.length < 10) {
  console.error('Use at least 10 characters.');
  process.exit(1);
}

/** The online project's address and service key, via the Supabase CLI login (the key stays in memory). */
function onlineSupabase(ref) {
  const keys = JSON.parse(execFileSync('npx', ['supabase', 'projects', 'api-keys', '--project-ref', ref, '-o', 'json'], { encoding: 'utf8' }));
  const key = keys.find((k) => k.name === 'service_role') ?? keys.find((k) => k.type === 'secret');
  if (!key) throw new Error('No service key found for that project.');
  return { apiUrl: `https://${ref}.supabase.co`, serviceRoleKey: key.api_key };
}

const { apiUrl, serviceRoleKey } = onlineRef ? onlineSupabase(onlineRef) : localSupabase();
const admin = createClient(apiUrl, serviceRoleKey, { auth: { persistSession: false } });

let userId;
const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (created.error) {
  if (!/already/i.test(created.error.message)) throw created.error;
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const existing = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!existing) throw created.error;
  userId = existing.id;
  await admin.auth.admin.updateUserById(userId, { password });
} else {
  userId = created.data.user.id;
}

const { error } = await admin
  .from('account')
  .upsert({ user_id: userId, email, role: 'admin', status: 'active' }, { onConflict: 'user_id' });
if (error) throw error;
console.log(`${email} is an admin${onlineRef ? ' on the online database' : ''}. Sign in to the admin site with this email and password;`);
console.log('the first sign-in asks you to set up two-factor with an authenticator app.');
