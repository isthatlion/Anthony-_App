// Splits a pg_dump data file into ~1 MB pieces the Supabase API accepts, each able to run on
// its own (triggers and foreign-key checks off while loading, as pg_dump intends). Large
// multi-row INSERTs are cut into smaller INSERTs of whole rows.
//   node scripts/alpha/split-sql.mjs <dump.sql> <output prefix>
import { readFileSync, writeFileSync } from 'node:fs';

const [input, prefix] = process.argv.slice(2);
const HEADER = 'SET session_replication_role = replica;\n';
const LIMIT = 1_000_000;

/** Splits SQL into statements at semicolons outside quoted strings. */
function statements(sql) {
  const out = [];
  let start = 0;
  let quoted = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (!quoted && ch === '-' && sql[i + 1] === '-' && (i === 0 || sql[i - 1] === '\n')) {
      // A comment line (pg_dump's "-- Name: x; Type: TABLE DATA; …" contains semicolons): skip it.
      const end = sql.indexOf('\n', i);
      if (start === i) start = end + 1;
      i = end < 0 ? sql.length : end;
      continue;
    }
    if (ch === "'") quoted = !quoted; // '' (an escaped quote) toggles twice
    else if (ch === ';' && !quoted) {
      out.push(sql.slice(start, i + 1).trim());
      start = i + 1;
    }
  }
  return out
    .map((s) => s.replace(/^(--[^\n]*\n\s*)+/, ''))
    .filter((s) => s && !s.startsWith('SET ') && !/^SELECT pg_catalog\.set_config/.test(s));
}

/** `INSERT INTO t (cols) VALUES (row), (row);` → the head and each row's text. */
function rowsOf(stmt) {
  const at = stmt.indexOf(' VALUES');
  const head = stmt.slice(0, at + 7);
  const body = stmt.slice(at + 7);
  const rows = [];
  let depth = 0, quoted = false, start = -1;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'") quoted = !quoted;
    if (quoted) continue;
    if (ch === '(') { if (depth++ === 0) start = i; }
    else if (ch === ')' && --depth === 0) rows.push(body.slice(start, i + 1));
  }
  return { head, rows };
}

// psql meta-commands (newer pg_dump adds `\restrict <token>` / `\unrestrict <token>`) aren't SQL: drop them.
const source = readFileSync(input, 'utf8').replace(/^\\[a-z]+\b.*$/gim, '');

const pieces = [];
for (const s of statements(source)) {
  if (s.length <= LIMIT || !s.startsWith('INSERT INTO')) { pieces.push(s); continue; }
  const { head, rows } = rowsOf(s);
  let batch = [];
  let size = 0;
  for (const r of rows) {
    if (size + r.length > LIMIT && batch.length) {
      pieces.push(`${head}\n\t${batch.join(',\n\t')};`);
      batch = []; size = 0;
    }
    batch.push(r); size += r.length + 3;
  }
  if (batch.length) pieces.push(`${head}\n\t${batch.join(',\n\t')};`);
}

let part = 0;
let chunk = '';
const flush = () => {
  if (chunk) writeFileSync(`${prefix}-${String(part++).padStart(3, '0')}.sql`, HEADER + chunk);
  chunk = '';
};
for (const p of pieces) {
  if (chunk.length + p.length > LIMIT) flush();
  chunk += p + '\n';
}
flush();
console.log(`${pieces.length} statements in ${part} parts`);
