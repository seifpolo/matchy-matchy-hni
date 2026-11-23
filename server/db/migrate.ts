import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createPool, withTx, type Db } from './pool.js';
import { validateLibrary } from '../shapes/validate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// Works from both server/db (tsx) and dist-server/server/db (compiled): SQL lives in server/db/migrations.
function migrationsDir(): string {
  const candidates = [path.join(here, 'migrations'), path.resolve(here, '../../../server/db/migrations')];
  for (const c of candidates) { try { readdirSync(c); return c; } catch { /* next */ } }
  throw new Error('migrations directory not found');
}

export async function migrate(db: Db): Promise<string[]> {
  const applied: string[] = [];
  await withTx(db, async (tx) => {
    // Serialise concurrent boots.
    await tx.query('SELECT pg_advisory_xact_lock(727274)');
    await tx.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Set((await tx.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const dir = migrationsDir();
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(file)) continue;
      await tx.query(readFileSync(path.join(dir, file), 'utf8'));
      await tx.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
      applied.push(file);
    }
  });
  return applied;
}

/** Insert built-in pairs that are not yet in the database. Never overwrites admin edits. */
export async function seedShapes(db: Db): Promise<number> {
  const pairs = validateLibrary();
  let inserted = 0;
  await withTx(db, async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(727275)');
    for (const p of pairs) {
      const exists = await tx.query(
        'SELECT 1 FROM shape_pair_members WHERE shape_id = ANY($1::text[])', [[p.a.id, p.b.id]]);
      if (exists.rowCount) continue; // already present (or conflicts with an admin-created pair) — skip
      for (const s of [p.a, p.b]) {
        await tx.query(
          `INSERT INTO shapes(id, name, icon) VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING`, [s.id, s.name, s.icon]);
      }
      await tx.query(
        `INSERT INTO shape_pairs(id, category, shape_a_id, shape_b_id, is_builtin) VALUES ($1,$2,$3,$4,true)`,
        [p.id, p.category, p.a.id, p.b.id]);
      await tx.query(
        `INSERT INTO shape_pair_members(shape_id, pair_id, side) VALUES ($1,$2,'A'),($3,$2,'B')`, [p.a.id, p.id, p.b.id]);
      inserted++;
    }
  });
  return inserted;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const db = createPool(process.env.DATABASE_URL ?? 'postgres://postgres@localhost:5432/matchy');
  migrate(db)
    .then(async (a) => {
      console.log(a.length ? `Applied: ${a.join(', ')}` : 'Schema up to date.');
      console.log(`Seeded ${await seedShapes(db)} new shape pairs.`);
    })
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => db.end());
}
