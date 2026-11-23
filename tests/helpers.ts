import { randomBytes } from 'node:crypto';
import { createPool, type Db } from '../server/db/pool.js';
import { migrate, seedShapes } from '../server/db/migrate.js';
import { GameService } from '../server/engine/game.js';
import type { Broadcaster } from '../server/engine/types.js';

export const DB_URL = process.env.DATABASE_URL!;

export async function freshDb(): Promise<Db> {
  const db = createPool(DB_URL);
  await db.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await migrate(db);
  await seedShapes(db);
  return db;
}

export class FakeClock {
  t = Date.parse('2026-06-01T09:00:00Z');
  now = () => this.t;
  advance(ms: number) { this.t += ms; }
}

/** Seeded PRNG (mulberry32) for reproducible assignment decisions. */
export function seeded(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RecordingBus implements Broadcaster {
  events: { to: string; event: string; payload: any }[] = [];
  participantState(pid: string, state: any) { this.events.push({ to: pid, event: 'state', payload: state }); }
  participantEvent(pid: string, event: string, payload: any) { this.events.push({ to: pid, event, payload }); }
  sessionEvent(sid: string, event: string, payload: any) { this.events.push({ to: sid, event, payload }); }
  adminDirty() {}
  kick(pid: string) { this.events.push({ to: pid, event: 'kick', payload: null }); }
  clear() { this.events = []; }
}

export const nonce = () => randomBytes(12).toString('base64url');
export const reqId = () => randomBytes(9).toString('base64url');

export function makeGame(db: Db, clock = new FakeClock(), seed = 42, bus = new RecordingBus(), config: Record<string, unknown> = {}) {
  const game = new GameService(db, { now: clock.now, rng: seeded(seed), broadcaster: bus, config: { appSecret: 'test-secret', ...config } });
  return { game, clock, bus };
}

export async function setupGame(game: GameService, n: number, opts: { minutes?: number; start?: boolean; settings?: any } = {}) {
  const session = await game.createSession(null, { eventName: 'Test Event', durationMinutes: opts.minutes ?? 10, settings: opts.settings });
  const players: { id: string; token: string; name: string; nonce: string }[] = [];
  for (let i = 0; i < n; i++) {
    const nn = nonce();
    const j = await game.join(session.code, `Player ${i + 1}`, nn);
    players.push({ id: j.participantId, token: j.token, name: `Player ${i + 1}`, nonce: nn });
  }
  if (opts.start !== false && n >= 2) await game.start(session.id);
  return { session, players };
}

export async function activeAssignments(db: Db, sessionId: string) {
  const r = await db.query(
    `SELECT a.id, a.participant_id, a.pair_id, a.side, a.shape_id, a.version, p.code
       FROM shape_assignments a JOIN participants p ON p.id=a.participant_id
      WHERE a.session_id=$1 AND a.status='active' AND p.status='active'`, [sessionId]);
  return r.rows as { id: string; participant_id: string; pair_id: string; side: 'A' | 'B'; shape_id: string; version: number; code: string }[];
}

/** Find any two players currently holding complementary shapes. */
export async function findComplementary(db: Db, sessionId: string, exclude: Set<string> = new Set()) {
  const act = (await activeAssignments(db, sessionId)).filter((a) => !exclude.has(a.participant_id));
  for (const a of act) {
    const b = act.find((x) => x.pair_id === a.pair_id && x.side !== a.side);
    if (b) return { a, b };
  }
  return null;
}

export async function findNonComplementary(db: Db, sessionId: string) {
  const act = await activeAssignments(db, sessionId);
  for (const a of act) {
    const b = act.find((x) => x.participant_id !== a.participant_id && !(x.pair_id === a.pair_id && x.side !== a.side));
    if (b) return { a, b };
  }
  return null;
}

export async function scoreOf(db: Db, pid: string) {
  return (await db.query('SELECT score FROM participants WHERE id=$1', [pid])).rows[0].score as number;
}
