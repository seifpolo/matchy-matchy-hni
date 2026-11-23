import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../server/db/pool.js';
import { freshDb, seeded } from './helpers.js';
import { simulate } from './simulation-core.js';
import { applyChoice, chooseAssignment, planRescues, strandedUnits, type PlannerState } from '../server/engine/assign.js';

let db: Db;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db.end(); });

describe('assignment algorithm — pure planner', () => {
  const pairs = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, a: `a${i}`, b: `b${i}` }));
  const blank = (players: string[]): PlannerState => ({
    pairs, pairIndex: new Map(pairs.map((p) => [p.id, p])), active: new Map(), players,
    history: new Map(), usage: new Map(), rng: seeded(3),
  });

  for (const n of [2, 3, 5, 10, 25, 50, 100]) {
    it(`initial deal for ${n} players: everyone has a counterpart except at most one (odd)`, () => {
      const ids = Array.from({ length: n }, (_, i) => `u${i}`);
      const st = blank(ids);
      for (const id of ids) applyChoice(st, id, chooseAssignment(st, id)!, 0);
      expect(strandedUnits(st).length).toBe(n % 2);
      // Spread across distinct pair types while the library allows it (one player per side).
      const perPair = new Map<string, number>();
      for (const a of st.active.values()) perPair.set(a.pairId, (perPair.get(a.pairId) ?? 0) + 1);
      if (n <= 2 * pairs.length) expect(Math.max(...perPair.values())).toBeLessThanOrEqual(2);
    });
  }

  it('never pairs freshly matched partners together when others exist', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const st = blank(ids);
    for (const id of ids) applyChoice(st, id, chooseAssignment(st, id)!, 0);
    const [x, y] = ['a', 'b'];
    st.active.delete(x); st.active.delete(y);
    st.history.set(x, { recentShapes: [], recentPartners: [y] });
    st.history.set(y, { recentShapes: [], recentPartners: [x] });
    applyChoice(st, x, chooseAssignment(st, x, [y])!, 1);
    applyChoice(st, y, chooseAssignment(st, y, [x])!, 1);
    const ax = st.active.get(x)!; const ay = st.active.get(y)!;
    expect(ax.pairId === ay.pairId && ax.side !== ay.side).toBe(false);
  });

  it('rescue pairs up two stranded players after the delay', () => {
    const st = blank(['a', 'b', 'c', 'd']);
    // a and b hold unrelated surplus shapes; c,d are a healthy pair.
    applyChoice(st, 'a', { pairId: 'p1', side: 'A', shapeId: 'a1', kind: 'open' }, 0);
    applyChoice(st, 'b', { pairId: 'p2', side: 'A', shapeId: 'a2', kind: 'open' }, 1000);
    applyChoice(st, 'c', { pairId: 'p3', side: 'A', shapeId: 'a3', kind: 'open' }, 0);
    applyChoice(st, 'd', { pairId: 'p3', side: 'B', shapeId: 'b3', kind: 'fill' }, 0);
    expect(planRescues(st, 10_000, 20_000)).toHaveLength(0);
    const r = planRescues(st, 30_000, 20_000);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ participantId: 'b', partnerOf: 'a', choice: { pairId: 'p1', side: 'B' } });
    expect(strandedUnits(st)).toHaveLength(0);
  });

  it('two-player game keeps working (exclusions relax when nobody else exists)', () => {
    const st = blank(['a', 'b']);
    for (const id of ['a', 'b']) applyChoice(st, id, chooseAssignment(st, id)!, 0);
    for (let round = 0; round < 10; round++) {
      st.active.clear();
      st.history.set('a', { recentShapes: st.history.get('a')?.recentShapes ?? [], recentPartners: ['b'] });
      st.history.set('b', { recentShapes: st.history.get('b')?.recentShapes ?? [], recentPartners: ['a'] });
      applyChoice(st, 'a', chooseAssignment(st, 'a', ['b'])!, round);
      applyChoice(st, 'b', chooseAssignment(st, 'b', ['a'])!, round);
      expect(strandedUnits(st)).toHaveLength(0);
    }
  });
});

describe('assignment algorithm — full engine simulation (players at different speeds)', () => {
  for (const n of [2, 3, 5, 10, 25, 50, 100]) {
    it(`${n} players keep generating matches with no invariant violations`, async () => {
      const r = await simulate(db, n, { seconds: n >= 50 ? 180 : 240 });
      console.log(`[sim] ${JSON.stringify(r)}`);
      expect(r.invariantViolations).toEqual([]);
      expect(r.matches).toBeGreaterThan(n >= 10 ? n : 2);
      // Nobody is left out of the game.
      expect(r.playersWithZero).toBe(0);
      // Nobody waits forever without a counterpart. Even counts are rescued quickly;
      // odd counts always have one player waiting for the next match anywhere.
      expect(r.maxStrandedSec).toBeLessThanOrEqual(n % 2 ? 75 : 45);
      // Avoid over-concentration on a few pairs.
      expect(r.maxHoldersPerPair).toBeLessThanOrEqual(4);
      // Meet new people: repeat pairings only once fresh pairings run out (pigeonhole).
      if (n >= 10) expect(r.variety).toBeGreaterThanOrEqual(0.75);
    });
  }
});
