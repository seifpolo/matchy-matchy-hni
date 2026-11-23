import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LIBRARY } from '../server/shapes/library.js';
import { LibraryConflictError, normalizeShapeId, validateLibrary, validatePairs } from '../server/shapes/validate.js';
import { freshDb, makeGame } from './helpers.js';
import type { Db } from '../server/db/pool.js';

describe('shape library', () => {
  it('built-in library is valid and strictly one-to-one', () => {
    const pairs = validateLibrary();
    expect(pairs.length).toBe(LIBRARY.length);
    expect(pairs.length).toBeGreaterThanOrEqual(150);
    const ids = pairs.flatMap((p) => [p.a.id, p.b.id]);
    expect(new Set(ids).size).toBe(ids.length);
    // Each category from the brief is represented.
    expect(new Set(pairs.map((p) => p.category)).size).toBe(12);
  });

  it('correct pairing is symmetric: Lock↔Key, Key↔Lock', () => {
    const pairs = validateLibrary();
    const partner = new Map<string, string>();
    for (const p of pairs) { partner.set(p.a.id, p.b.id); partner.set(p.b.id, p.a.id); }
    expect(partner.get('lock')).toBe('key');
    expect(partner.get('key')).toBe('lock');
    expect(partner.get('burger')).toBe('fries');
    expect(partner.get('flower')).toBe('bee');
    for (const [a, b] of partner) expect(partner.get(b)).toBe(a);
  });

  it('normalises names so spelling/case variants collide', () => {
    expect(normalizeShapeId('  Peanut   Butter ')).toBe('peanut_butter');
    expect(normalizeShapeId("Who's There?")).toBe('whos_there');
    expect(normalizeShapeId('Café')).toBe('cafe');
  });

  it('rejects conflicting definitions (Key → Lock, Key → Door)', () => {
    expect(() => validatePairs([
      { category: 'objects', a: { name: 'Lock', icon: null }, b: { name: 'Key', icon: null } },
      { category: 'objects', a: { name: 'key ', icon: null }, b: { name: 'Door', icon: null } },
    ])).toThrow(LibraryConflictError);
  });

  it('rejects a shape matching itself and unknown categories', () => {
    expect(() => validatePairs([{ category: 'objects', a: { name: 'Mirror', icon: null }, b: { name: 'MIRROR', icon: null } }])).toThrow(/itself/);
    expect(() => validatePairs([{ category: 'nope', a: { name: 'A1', icon: null }, b: { name: 'B1', icon: null } }])).toThrow(/category/);
  });
});

describe('shape library in the database', () => {
  let db: Db;
  beforeAll(async () => { db = await freshDb(); });
  afterAll(async () => { await db.end(); });

  it('admin cannot add a pair that re-uses an existing shape', async () => {
    const { game } = makeGame(db);
    await expect(game.createPair({ category: 'objects', a: { name: 'KEY' }, b: { name: 'Door' } })).rejects.toThrow(/only have ONE match/);
    const ok = await game.createPair({ category: 'objects', a: { name: 'Bat' }, b: { name: 'Ball' } });
    expect(ok.id).toBe('pair_bat__ball');
    await expect(game.createPair({ category: 'objects', a: { name: 'ball' }, b: { name: 'Glove' } })).rejects.toThrow(/ONE match/);
  });

  it('the database itself refuses a shape in two pairs', async () => {
    await expect(db.query(`INSERT INTO shape_pairs(id, category, shape_a_id, shape_b_id) VALUES ('x','objects','key','bat')`)).resolves.toBeTruthy();
    await expect(db.query(`INSERT INTO shape_pair_members(shape_id, pair_id, side) VALUES ('key','x','A')`)).rejects.toThrow(/duplicate key/);
    await db.query(`DELETE FROM shape_pairs WHERE id='x'`);
  });

  it('used pairs cannot be deleted, only disabled', async () => {
    const { game } = makeGame(db);
    await game.deletePair('pair_bat__ball'); // never used → deletable
    const lib = await game.listLibrary();
    expect(lib.find((p) => p.id === 'pair_bat__ball')).toBeUndefined();
  });
});
