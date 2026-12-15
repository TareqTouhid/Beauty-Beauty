// Minimal forward-only migration runner: applies db/migrations/*.sql in order, once each, each in a transaction.
// Usage: DATABASE_URL=postgres://... node db/migrate.mjs   (needs `psql` on PATH; no npm dependencies)
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const url = process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL'); process.exit(1); }
const dir = new URL('./migrations/', import.meta.url);
const psql = (args, input) => {
  const r = spawnSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-qtA', ...args], { input, encoding: 'utf8' });
  if (r.status !== 0) { console.error(r.stderr || r.stdout); process.exit(1); }
  return r.stdout.trim();
};

psql(['-c', 'CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())']);
const done = new Map(psql(['-F', '|', '-c', 'SELECT name, checksum FROM schema_migrations']).split('\n').filter(Boolean).map((l) => l.split('|')));
for (const f of readdirSync(dir).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort()) {
  const sql = readFileSync(new URL(f, dir), 'utf8');
  const sum = createHash('sha256').update(sql).digest('hex');
  if (done.has(f)) {
    if (done.get(f) !== sum) { console.error(`Migration ${f} was edited after it was applied. Add a new migration instead.`); process.exit(1); }
    continue;
  }
  psql(['--single-transaction'], `${sql}\nINSERT INTO schema_migrations(name, checksum) VALUES ('${f}', '${sum}');`);
  console.log('applied', f);
}
console.log('database is up to date');
