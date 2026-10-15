// Creates (or promotes) an admin account for the admin site.
//   npm run admin:create-user -- someone@example.com
// The password is typed here in the terminal (hidden) and never stored in files.
// For automation, ADMIN_PASSWORD may be supplied in the environment instead.
import { createClient } from '@supabase/supabase-js';
import readline from 'node:readline';
import { localSupabase } from './supabase-status.mjs';

const email = process.argv[2];
if (!email || !email.includes('@')) {
  console.error('Usage: npm run admin:create-user -- someone@example.com');
  process.exit(1);
}

function askHidden(prompt) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => rl.output.write(s.includes(prompt) ? s : '');
    rl.question(prompt, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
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

const { apiUrl, serviceRoleKey } = localSupabase();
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

const { error } = await admin.from('app_admin').upsert({ user_id: userId });
if (error) throw error;
console.log(`${email} is an admin. Sign in at http://localhost:5180`);
