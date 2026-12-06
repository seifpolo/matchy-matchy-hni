import { randomUUID } from 'node:crypto';
import { withTx, type Db, type Tx } from '../db/pool.js';
import { config as defaultConfig } from '../config.js';
import { KeyedMutex } from './lock.js';
import {
  applyChoice, chooseAssignment, isComplementary, planRescues, strandedUnits,
  type ActiveAssignment, type Choice, type PlannerPair, type PlannerState, type PlayerHistory, type Side,
} from './assign.js';
import {
  GameError, nullBroadcaster, type Broadcaster, type HintResult, type LeaderEntry, type MatchResult, type ParticipantState,
  type PublicSession, type SessionSettings, type SessionStatus,
} from './types.js';
import { hmacToken, isWellFormedCode, normalizeCode, randomCode, sha256 } from '../security/codes.js';
import { RateLimiter } from '../security/rateLimit.js';
import { CATEGORIES } from '../shapes/library.js';
import { photoUrl as signPhotoUrl, processPhoto } from '../photos.js';
import { cleanDisplayName, normalizeShapeId, pairIdFor, validateLibrary } from '../shapes/validate.js';

const CURRENT_PAIR_IDS = new Set(validateLibrary().map((p) => p.id));

export const PARTICIPANT_CODE_LEN = 5;
export const JOIN_CODE_LEN = 6;
const MILESTONES = new Set([3, 5, 10, 15, 20, 25, 30, 40, 50]);
const WARNINGS = [120_000, 60_000, 30_000];

export interface GameOptions {
  now?: () => number;
  rng?: () => number;
  broadcaster?: Broadcaster;
  config?: Partial<typeof defaultConfig>;
}

interface SessionRow {
  id: string; event_name: string; join_code: string; duration_ms: number; status: SessionStatus;
  started_at: Date | null; ends_at: Date | null; paused_remaining_ms: number | null; paused_at: Date | null;
  finished_at: Date | null; settings: SessionSettings; total_matches: number; created_at: Date; finish_reason: string | null;
}

const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);

const INVISIBLE = new RegExp('[\\u0000-\\u001f\\u007f\\u200b-\\u200f\\u2028-\\u202f\\u2060\\ufeff]', 'g');

export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // strip control chars & zero-width chars, collapse whitespace
  return raw.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim().slice(0, 40);
}

export function defaultSettings(partial: Partial<SessionSettings> = {}): SessionSettings {
  const cats = (partial.categories ?? []).filter((c) => c in CATEGORIES);
  return {
    maxParticipants: partial.maxParticipants && partial.maxParticipants > 0 ? Math.floor(partial.maxParticipants) : null,
    categories: cats,
    allowLateJoin: partial.allowLateJoin ?? true,
    leaderboardVisible: partial.leaderboardVisible ?? true,
    hintMode: partial.hintMode ?? 'after_delay',
  };
}

export class GameService {
  readonly now: () => number;
  readonly rng: () => number;
  bus: Broadcaster;
  readonly cfg: typeof defaultConfig;
  private lock = new KeyedMutex();
  private timers = new Map<string, number>(); // running sessionId -> endsAt (refreshed from the DB)
  private timersSyncedAt = 0;
  private photosSweptAt = 0;
  private warned = new Set<string>();
  private finishing = new Set<string>();
  readonly matchLimiter: RateLimiter;
  readonly guessLimiter: RateLimiter;

  constructor(private db: Db, opts: GameOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.rng = opts.rng ?? Math.random;
    this.bus = opts.broadcaster ?? nullBroadcaster;
    this.cfg = { ...defaultConfig, ...opts.config };
    // 6 submissions burst, then 1 every 1.5 s; 8 unknown codes burst, then 1 every 8 s.
    this.matchLimiter = new RateLimiter(6, 1 / 1.5, this.now);
    this.guessLimiter = new RateLimiter(8, 1 / 8, this.now);
  }

  // ------------------------------------------------------------------ helpers

  private inSession<T>(sessionId: string, fn: (tx: Tx, s: SessionRow) => Promise<T>): Promise<T> {
    return this.lock.run(sessionId, () => withTx(this.db, async (tx) => {
      const r = await tx.query<SessionRow>('SELECT * FROM game_sessions WHERE id = $1 FOR UPDATE', [sessionId]);
      if (!r.rowCount) throw new GameError('session_not_found', 'Game session not found.', 404);
      return fn(tx, r.rows[0]);
    }));
  }

  private async log(tx: Tx, sessionId: string, type: string, details: Record<string, unknown> = {}) {
    await tx.query('INSERT INTO activity_log(session_id, event_type, details, created_at) VALUES ($1,$2,$3,$4)',
      [sessionId, type, details, new Date(this.now())]);
  }

  remainingMs(s: Pick<SessionRow, 'status' | 'ends_at' | 'paused_remaining_ms' | 'duration_ms'>, now = this.now()): number {
    switch (s.status) {
      case 'running': return Math.max(0, (ms(s.ends_at) ?? now) - now);
      case 'paused': return Math.max(0, s.paused_remaining_ms ?? 0);
      case 'lobby': return s.duration_ms;
      default: return 0;
    }
  }

  private publicSession(s: SessionRow, participantCount: number): PublicSession {
    return {
      id: s.id, code: s.join_code, eventName: s.event_name, status: s.status, durationMs: s.duration_ms,
      endsAt: s.status === 'running' ? ms(s.ends_at) : null,
      remainingMs: this.remainingMs(s), serverNow: this.now(),
      startedAt: ms(s.started_at), finishedAt: ms(s.finished_at),
      participantCount, totalMatches: s.total_matches,
      settings: {
        leaderboardVisible: s.settings.leaderboardVisible, allowLateJoin: s.settings.allowLateJoin, hintMode: s.settings.hintMode,
      },
    };
  }

  private async countActive(q: Tx | Db, sessionId: string): Promise<number> {
    const r = await q.query("SELECT count(*)::int AS n FROM participants WHERE session_id=$1 AND status='active'", [sessionId]);
    return r.rows[0].n;
  }

  /** Deterministic ranking: score desc → earliest time reaching that score → stable participant id. */
  async leaderboard(q: Tx | Db, sessionId: string, opts: { withCodes?: boolean } = {}): Promise<LeaderEntry[]> {
    const r = await q.query(
      `SELECT id, display_name, code, score, matches_count, COALESCE(last_score_at, joined_at) AS reached_at, final_rank, photo_version
         FROM participants WHERE session_id=$1 AND status='active'
        ORDER BY score DESC, COALESCE(last_score_at, joined_at) ASC, id ASC`, [sessionId]);
    return r.rows.map((row, i) => ({
      rank: row.final_rank ?? i + 1, participantId: row.id, name: row.display_name,
      ...(opts.withCodes ? { code: row.code } : {}),
      score: row.score, matches: row.matches_count, reachedAt: ms(row.reached_at)!,
      photoUrl: this.photoUrlFor(row.id, row.photo_version),
    })).sort((a, b) => a.rank - b.rank);
  }

  // ------------------------------------------------------------------ sessions

  async createSession(adminId: string | null, input: { eventName: string; durationMinutes: number; settings?: Partial<SessionSettings> }) {
    const eventName = cleanName(input.eventName) || 'Matchy Matchy';
    const durationMs = Math.round(input.durationMinutes * 60_000);
    if (!(durationMs >= 30_000 && durationMs <= 240 * 60_000)) throw new GameError('bad_duration', 'Duration must be between 0.5 and 240 minutes.');
    const settings = defaultSettings(input.settings);
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        const r = await this.db.query<SessionRow>(
          `INSERT INTO game_sessions(admin_id, event_name, join_code, duration_ms, settings, created_at)
           VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
          [adminId, eventName, randomCode(JOIN_CODE_LEN), durationMs, settings, new Date(this.now())]);
        const s = r.rows[0];
        await this.db.query('INSERT INTO activity_log(session_id, event_type, details, created_at) VALUES ($1,$2,$3,$4)',
          [s.id, 'created', { eventName, durationMs }, new Date(this.now())]);
        return this.publicSession(s, 0);
      } catch (e: any) {
        if (e.code !== '23505') throw e; // join code collision → retry
      }
    }
    throw new GameError('code_exhausted', 'Could not allocate a join code, try again.', 500);
  }

  async updateLobbySettings(sessionId: string, input: { eventName?: string; durationMinutes?: number; settings?: Partial<SessionSettings> }) {
    await this.inSession(sessionId, async (tx, s) => {
      const settings = defaultSettings({ ...s.settings, ...input.settings });
      let duration = s.duration_ms;
      if (input.durationMinutes !== undefined) {
        if (s.status !== 'lobby') throw new GameError('bad_state', 'Duration can only be changed before the game starts.');
        duration = Math.round(input.durationMinutes * 60_000);
        if (!(duration >= 30_000 && duration <= 240 * 60_000)) throw new GameError('bad_duration', 'Duration must be between 0.5 and 240 minutes.');
      }
      const name = input.eventName !== undefined ? cleanName(input.eventName) || s.event_name : s.event_name;
      await tx.query('UPDATE game_sessions SET settings=$2, duration_ms=$3, event_name=$4 WHERE id=$1', [sessionId, settings, duration, name]);
    });
    await this.pushSessionToAll(sessionId);
  }

  async listSessions() {
    const r = await this.db.query(
      `SELECT s.*, (SELECT count(*)::int FROM participants p WHERE p.session_id=s.id AND p.status='active') AS n
         FROM game_sessions s ORDER BY s.created_at DESC LIMIT 200`);
    return r.rows.map((s) => this.publicSession(s, s.n));
  }

  async sessionByCode(code: string): Promise<SessionRow | null> {
    const c = normalizeCode(code);
    if (!isWellFormedCode(c, JOIN_CODE_LEN)) return null;
    const r = await this.db.query<SessionRow>('SELECT * FROM game_sessions WHERE join_code=$1', [c]);
    return r.rows[0] ?? null;
  }

  async publicInfo(code: string) {
    const s = await this.sessionByCode(code);
    if (!s) throw new GameError('session_not_found', 'We could not find that game. Check the code or QR.', 404);
    return this.publicSession(s, await this.countActive(this.db, s.id));
  }

  // ------------------------------------------------------------------ participants

  tokenFor(participantId: string, nonce: string) {
    return hmacToken(this.cfg.appSecret, `p:${participantId}:${nonce}`);
  }

  async join(code: string, rawName: unknown, nonce: unknown) {
    const name = cleanName(rawName);
    if (!name) throw new GameError('name_required', 'Please enter your name.');
    if (typeof nonce !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) throw new GameError('bad_request', 'Invalid join request.');
    const session = await this.sessionByCode(code);
    if (!session) throw new GameError('session_not_found', 'We could not find that game. Check the code or QR.', 404);

    const out = await this.inSession(session.id, async (tx, s) => {
      const nonceHash = sha256(`${s.id}:${nonce}`);
      const existing = await tx.query('SELECT id, status FROM participants WHERE session_id=$1 AND join_nonce_hash=$2', [s.id, nonceHash]);
      if (existing.rowCount) {
        const p = existing.rows[0];
        if (p.status === 'removed') throw new GameError('removed', 'You were removed from this game by the facilitator.', 403);
        return { participantId: p.id as string, token: this.tokenFor(p.id, nonce), resumed: true, assigned: false };
      }
      if (s.status === 'finished') throw new GameError('game_over', 'This game has already finished.', 409);
      if (s.status !== 'lobby' && !s.settings.allowLateJoin) throw new GameError('late_join_closed', 'This game has already started and late joining is closed.', 409);
      const n = await this.countActive(tx, s.id);
      if (s.settings.maxParticipants && n >= s.settings.maxParticipants) throw new GameError('full', 'This game is full.', 409);

      const used = new Set((await tx.query('SELECT code FROM participants WHERE session_id=$1', [s.id])).rows.map((r) => r.code));
      let pcode = randomCode(PARTICIPANT_CODE_LEN);
      for (let i = 0; used.has(pcode) && i < 50; i++) pcode = randomCode(PARTICIPANT_CODE_LEN);
      const id = randomUUID();
      const token = this.tokenFor(id, nonce);
      const now = new Date(this.now());
      await tx.query(
        `INSERT INTO participants(id, session_id, display_name, code, token_hash, join_nonce_hash, joined_at, last_seen_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$7)`, [id, s.id, name, pcode, sha256(token), nonceHash, now]);
      await this.log(tx, s.id, 'joined', { participantId: id, name, late: s.status !== 'lobby' });
      let assigned = false;
      if (s.status === 'running' || s.status === 'paused') {
        const state = await this.loadPlanner(tx, s);
        const choice = chooseAssignment(state, id);
        if (choice) { await this.insertAssignment(tx, s.id, id, choice, 'late_join'); assigned = true; }
      }
      return { participantId: id, token, resumed: false, assigned };
    });

    this.bus.adminDirty(session.id);
    await this.pushSessionToAll(session.id, { personal: out.assigned ? [out.participantId] : [] });
    return { ...out, sessionCode: session.join_code };
  }

  async authParticipant(token: unknown) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
    const r = await this.db.query(
      `SELECT p.id, p.session_id, p.status, p.display_name, s.join_code FROM participants p
         JOIN game_sessions s ON s.id = p.session_id WHERE p.token_hash=$1`, [sha256(token)]);
    const p = r.rows[0];
    if (!p || p.status !== 'active') return null;
    return { id: p.id as string, sessionId: p.session_id as string, name: p.display_name as string, sessionCode: p.join_code as string };
  }

  async setConnected(pid: string, connected: boolean) {
    const r = await this.db.query(
      `UPDATE participants SET connected=$2, last_seen_at=$3 WHERE id=$1 AND status='active'
       RETURNING session_id`, [pid, connected, new Date(this.now())]);
    const sessionId = r.rows[0]?.session_id as string | undefined;
    if (!sessionId) return;
    this.bus.adminDirty(sessionId);
    if (connected) await this.ensureAssignment(sessionId, pid);
  }

  /** Give a connected player with no shape (e.g. released while offline) a fresh one. */
  async ensureAssignment(sessionId: string, pid: string) {
    const changed = await this.inSession(sessionId, async (tx, s) => {
      if (s.status !== 'running' && s.status !== 'paused') return false;
      const has = await tx.query("SELECT 1 FROM shape_assignments WHERE participant_id=$1 AND status='active'", [pid]);
      if (has.rowCount) return false;
      const p = await tx.query("SELECT 1 FROM participants WHERE id=$1 AND status='active'", [pid]);
      if (!p.rowCount) return false;
      const state = await this.loadPlanner(tx, s);
      const choice = chooseAssignment(state, pid);
      if (!choice) return false;
      await this.insertAssignment(tx, s.id, pid, choice, 'rejoin');
      return true;
    });
    if (changed) { await this.pushStates(sessionId, [pid]); this.bus.adminDirty(sessionId); }
  }

  async removeParticipant(sessionId: string, pid: string) {
    await this.inSession(sessionId, async (tx) => {
      const r = await tx.query("UPDATE participants SET status='removed', connected=false WHERE id=$1 AND session_id=$2 AND status='active' RETURNING display_name", [pid, sessionId]);
      if (!r.rowCount) throw new GameError('not_found', 'Participant not found.', 404);
      await tx.query(`UPDATE shape_assignments SET status='released', completed_at=$2, reason='removed' WHERE participant_id=$1 AND status='active'`, [pid, new Date(this.now())]);
      // Privacy: a removed player's photo is deleted immediately.
      await tx.query('DELETE FROM participant_photos WHERE participant_id=$1', [pid]);
      await tx.query('UPDATE participants SET photo_version=0 WHERE id=$1', [pid]);
      await this.log(tx, sessionId, 'removed', { participantId: pid, name: r.rows[0].display_name });
    });
    this.bus.participantEvent(pid, 'removed', { message: 'You were removed from this game by the facilitator.' });
    this.bus.kick(pid);
    this.bus.adminDirty(sessionId);
    await this.pushSessionToAll(sessionId);
  }

  // ------------------------------------------------------------------ planner I/O

  private async loadPlanner(tx: Tx, s: SessionRow): Promise<PlannerState> {
    const cats = s.settings.categories?.length ? s.settings.categories : Object.keys(CATEGORIES);
    const pairsR = await tx.query(
      `SELECT id, shape_a_id, shape_b_id, enabled, category FROM shape_pairs
        WHERE (enabled AND category = ANY($2::text[]))
           OR id IN (SELECT pair_id FROM shape_assignments WHERE session_id=$1 AND status='active')
        ORDER BY id`, [s.id, cats]);
    const pairIndex = new Map<string, PlannerPair>();
    const pairs: PlannerPair[] = [];
    for (const r of pairsR.rows) {
      const p = { id: r.id, a: r.shape_a_id, b: r.shape_b_id };
      pairIndex.set(p.id, p);
      if (r.enabled && cats.includes(r.category)) pairs.push(p);
    }
    const activeR = await tx.query(
      `SELECT a.participant_id, a.pair_id, a.side, a.assigned_at FROM shape_assignments a
         JOIN participants p ON p.id = a.participant_id
        WHERE a.session_id=$1 AND a.status='active' AND p.status='active'`, [s.id]);
    const active = new Map<string, ActiveAssignment>();
    for (const r of activeR.rows) active.set(r.participant_id, { participantId: r.participant_id, pairId: r.pair_id, side: r.side, assignedAt: ms(r.assigned_at)! });
    const players = (await tx.query("SELECT id FROM participants WHERE session_id=$1 AND status='active' ORDER BY id", [s.id])).rows.map((r) => r.id as string);

    const history = new Map<string, PlayerHistory>();
    const get = (pid: string): PlayerHistory & { partnerCounts: Map<string, number> } => { let h = history.get(pid); if (!h) { h = { recentShapes: [], recentPartners: [], partnerCounts: new Map() }; history.set(pid, h); } return h as PlayerHistory & { partnerCounts: Map<string, number> }; };
    const shapesR = await tx.query(
      `SELECT participant_id, shape_id FROM (
         SELECT participant_id, shape_id, row_number() OVER (PARTITION BY participant_id ORDER BY version DESC) rn
           FROM shape_assignments WHERE session_id=$1) t WHERE rn <= 4 ORDER BY participant_id, rn`, [s.id]);
    for (const r of shapesR.rows) get(r.participant_id).recentShapes.push(r.shape_id);
    const partnersR = await tx.query(
      `SELECT participant_a_id a, participant_b_id b FROM match_records WHERE session_id=$1 ORDER BY created_at DESC, id`, [s.id]);
    for (const r of partnersR.rows) {
      const ha = get(r.a); if (ha.recentPartners.length < 2) ha.recentPartners.push(r.b);
      const hb = get(r.b); if (hb.recentPartners.length < 2) hb.recentPartners.push(r.a);
      ha.partnerCounts!.set(r.b, (ha.partnerCounts!.get(r.b) ?? 0) + 1);
      hb.partnerCounts!.set(r.a, (hb.partnerCounts!.get(r.a) ?? 0) + 1);
    }
    const usageR = await tx.query('SELECT pair_id, count(*)::int n FROM shape_assignments WHERE session_id=$1 GROUP BY pair_id', [s.id]);
    const usage = new Map<string, number>(usageR.rows.map((r) => [r.pair_id, r.n]));
    return { pairs, pairIndex, active, players, history, usage, rng: this.rng };
  }

  private async insertAssignment(tx: Tx, sessionId: string, pid: string, c: Choice, reason: string) {
    const v = await tx.query('SELECT COALESCE(max(version),0)+1 AS v FROM shape_assignments WHERE participant_id=$1', [pid]);
    const r = await tx.query(
      `INSERT INTO shape_assignments(session_id, participant_id, shape_id, pair_id, side, version, reason, assigned_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [sessionId, pid, c.shapeId, c.pairId, c.side, v.rows[0].v, reason, new Date(this.now())]);
    return r.rows[0].id as string;
  }

  // ------------------------------------------------------------------ lifecycle

  async start(sessionId: string) {
    let pids: string[] = [];
    await this.inSession(sessionId, async (tx, s) => {
      if (s.status !== 'lobby') throw new GameError('bad_state', 'The game has already started.');
      const players = (await tx.query("SELECT id FROM participants WHERE session_id=$1 AND status='active'", [s.id])).rows.map((r) => r.id as string);
      if (players.length < 2) throw new GameError('not_enough_players', 'At least 2 players need to join before starting.');
      const now = this.now();
      await tx.query(`UPDATE game_sessions SET status='running', started_at=$2, ends_at=$3, last_warning_ms=NULL WHERE id=$1`,
        [s.id, new Date(now), new Date(now + s.duration_ms)]);
      const state = await this.loadPlanner(tx, { ...s, status: 'running' });
      if (!state.pairs.length) throw new GameError('no_pairs', 'No shape pairs are enabled for the selected categories.');
      // Shuffle so pairing order is not join order.
      const order = [...players];
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      for (const pid of order) {
        const choice = chooseAssignment(state, pid)!;
        applyChoice(state, pid, choice, now);
        await this.insertAssignment(tx, s.id, pid, choice, 'start');
      }
      await this.log(tx, s.id, 'started', { players: players.length, durationMs: s.duration_ms });
      this.timers.set(s.id, now + s.duration_ms);
      pids = players;
    });
    this.clearWarnings(sessionId);
    await this.pushStates(sessionId, pids);
    this.bus.adminDirty(sessionId);
  }

  async pause(sessionId: string) {
    await this.inSession(sessionId, async (tx, s) => {
      if (s.status !== 'running') throw new GameError('bad_state', 'Only a running game can be paused.');
      const now = this.now();
      const remaining = Math.max(0, ms(s.ends_at)! - now);
      await tx.query(`UPDATE game_sessions SET status='paused', paused_at=$2, paused_remaining_ms=$3, ends_at=NULL WHERE id=$1`,
        [s.id, new Date(now), remaining]);
      await this.log(tx, s.id, 'paused', { remainingMs: remaining });
      this.timers.delete(s.id);
    });
    await this.pushSessionToAll(sessionId, { personalAll: true });
  }

  async resume(sessionId: string) {
    await this.inSession(sessionId, async (tx, s) => {
      if (s.status !== 'paused') throw new GameError('bad_state', 'Only a paused game can be resumed.');
      const now = this.now();
      const endsAt = now + (s.paused_remaining_ms ?? 0);
      await tx.query(`UPDATE game_sessions SET status='running', ends_at=$2, paused_remaining_ms=NULL,
                      total_paused_ms = total_paused_ms + $3, paused_at=NULL WHERE id=$1`,
        [s.id, new Date(endsAt), now - (ms(s.paused_at) ?? now)]);
      await this.log(tx, s.id, 'resumed', { remainingMs: s.paused_remaining_ms });
      this.timers.set(s.id, endsAt);
    });
    await this.pushSessionToAll(sessionId, { personalAll: true });
  }

  async finish(sessionId: string, reason: 'timer' | 'manual') {
    if (this.finishing.has(sessionId)) return;
    this.finishing.add(sessionId);
    try {
      const did = await this.inSession(sessionId, async (tx, s) => {
        if (s.status === 'finished') return false;
        if (reason === 'timer' && !(s.status === 'running' && ms(s.ends_at)! <= this.now())) return false;
        const now = new Date(reason === 'timer' && s.ends_at ? Math.min(this.now(), ms(s.ends_at)!) : this.now());
        await tx.query(`UPDATE game_sessions SET status='finished', finished_at=$2, finish_reason=$3, ends_at=NULL, paused_remaining_ms=NULL WHERE id=$1`,
          [s.id, now, reason]);
        await tx.query(`UPDATE shape_assignments SET status='released', completed_at=$2, reason='game_over' WHERE session_id=$1 AND status='active'`, [s.id, now]);
        // Freeze final ranks.
        await tx.query(
          `UPDATE participants p SET final_rank = r.rk FROM (
             SELECT id, row_number() OVER (ORDER BY score DESC, COALESCE(last_score_at, joined_at) ASC, id ASC) rk
               FROM participants WHERE session_id=$1 AND status='active') r
           WHERE p.id = r.id`, [s.id]);
        const top = await tx.query(`SELECT display_name, score FROM participants WHERE session_id=$1 AND final_rank=1`, [s.id]);
        await this.log(tx, s.id, reason === 'timer' ? 'finished' : 'ended_early', { winner: top.rows[0]?.display_name ?? null, score: top.rows[0]?.score ?? 0 });
        return true;
      });
      this.timers.delete(sessionId);
      if (did) await this.pushSessionToAll(sessionId, { personalAll: true });
    } finally {
      this.finishing.delete(sessionId);
    }
  }

  async reset(sessionId: string) {
    await this.inSession(sessionId, async (tx, s) => {
      await tx.query('DELETE FROM match_attempts WHERE session_id=$1', [s.id]);
      await tx.query('DELETE FROM match_records WHERE session_id=$1', [s.id]);
      await tx.query('DELETE FROM shape_assignments WHERE session_id=$1', [s.id]);
      await tx.query(`UPDATE participants SET score=0, matches_count=0, last_score_at=NULL, final_rank=NULL WHERE session_id=$1`, [s.id]);
      await tx.query(`UPDATE game_sessions SET status='lobby', started_at=NULL, ends_at=NULL, paused_at=NULL, paused_remaining_ms=NULL,
                      total_paused_ms=0, finished_at=NULL, finish_reason=NULL, total_matches=0, last_warning_ms=NULL WHERE id=$1`, [s.id]);
      await this.log(tx, s.id, 'reset', {});
    });
    this.timers.delete(sessionId);
    this.clearWarnings(sessionId);
    await this.pushSessionToAll(sessionId, { personalAll: true });
  }

  async deleteSession(sessionId: string) {
    await this.lock.run(sessionId, async () => { await this.db.query('DELETE FROM game_sessions WHERE id=$1', [sessionId]); });
    this.timers.delete(sessionId);
  }

  // ------------------------------------------------------------------ matching

  async submitMatch(pid: string, input: { code: unknown; requestId: unknown; assignmentId?: unknown }): Promise<MatchResult> {
    const me = await this.db.query("SELECT session_id FROM participants WHERE id=$1 AND status='active'", [pid]);
    if (!me.rowCount) throw new GameError('unauthorized', 'Your session has expired. Please rejoin.', 401);
    const sessionId: string = me.rows[0].session_id;
    const requestId = typeof input.requestId === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(input.requestId) ? input.requestId : null;
    if (!requestId) throw new GameError('bad_request', 'Invalid request.');
    const code = normalizeCode(typeof input.code === 'string' ? input.code.slice(0, 20) : '');
    const expectedAssignment = typeof input.assignmentId === 'string' && /^[0-9a-f-]{36}$/i.test(input.assignmentId) ? input.assignmentId : null;

    // Replays of an already-processed request are answered from the idempotency table (no rate cost).
    const prior = await this.db.query('SELECT result FROM match_attempts WHERE participant_id=$1 AND request_id=$2', [pid, requestId]);
    if (prior.rowCount) return prior.rows[0].result;

    const guess = this.guessLimiter.peek(pid);
    if (!guess.ok) return { ok: false, kind: 'rate_limited', message: 'Too many unknown codes. Take a breath and try again shortly.', retryAfterMs: guess.retryAfterMs };
    const rl = this.matchLimiter.take(pid);
    if (!rl.ok) return { ok: false, kind: 'rate_limited', message: 'Slow down a little! Try again in a moment.', retryAfterMs: rl.retryAfterMs };

    let affected: string[] = [];
    let partnerEvent: { pid: string; payload: unknown } | null = null;
    const result = await this.inSession(sessionId, async (tx, s) => {
      const again = await tx.query('SELECT result FROM match_attempts WHERE participant_id=$1 AND request_id=$2', [pid, requestId]);
      if (again.rowCount) return again.rows[0].result as MatchResult;

      const finish = async (r: MatchResult) => {
        await tx.query('INSERT INTO match_attempts(session_id, participant_id, request_id, result) VALUES ($1,$2,$3,$4)', [s.id, pid, requestId, r]);
        return r;
      };
      const now = this.now();
      if (s.status === 'lobby') return finish({ ok: false, kind: 'not_started', message: "The game hasn't started yet — hang tight!" });
      if (s.status === 'paused') return finish({ ok: false, kind: 'paused', message: 'The game is paused. Matching resumes soon!' });
      if (s.status === 'finished' || ms(s.ends_at)! <= now) return finish({ ok: false, kind: 'time_up', message: "⏰ Time's up! No more matches this round." });

      if (!isWellFormedCode(code, PARTICIPANT_CODE_LEN)) {
        this.guessLimiter.take(pid);
        return finish({ ok: false, kind: 'invalid_code', message: `Codes are ${PARTICIPANT_CODE_LEN} characters — double-check and try again.` });
      }
      const meRow = (await tx.query("SELECT id, display_name, code, status, photo_version FROM participants WHERE id=$1", [pid])).rows[0];
      if (!meRow || meRow.status !== 'active') throw new GameError('unauthorized', 'Your session has expired. Please rejoin.', 401);
      if (meRow.code === code) return finish({ ok: false, kind: 'self', message: "That's your own code, silly! Find someone else 😄" });

      const target = (await tx.query("SELECT id, display_name, status, photo_version FROM participants WHERE session_id=$1 AND code=$2", [s.id, code])).rows[0];
      if (!target || target.status !== 'active') {
        this.guessLimiter.take(pid);
        return finish({ ok: false, kind: 'not_found', message: "We couldn't find that code. Check it and try again!" });
      }

      const mine = (await tx.query("SELECT * FROM shape_assignments WHERE participant_id=$1 AND status='active' FOR UPDATE", [pid])).rows[0];
      if (expectedAssignment && (!mine || mine.id !== expectedAssignment)) {
        const prev = await tx.query(
          `SELECT 1 FROM match_records WHERE (assignment_a_id=$1 AND participant_b_id=$2) OR (assignment_b_id=$1 AND participant_a_id=$2)`,
          [expectedAssignment, target.id]);
        if (prev.rowCount) return finish({ ok: true, kind: 'already_matched', message: `You already matched with ${target.display_name}! Check out your new shape 🎉`, points: 0, partnerName: target.display_name, partnerPhotoUrl: this.photoUrlFor(target.id, target.photo_version) });
        return finish({ ok: false, kind: 'stale', message: 'Your shape just changed — take a look at your new one!' });
      }
      if (!mine) return finish({ ok: false, kind: 'no_shape', message: "You're getting a new shape — one moment!" });

      const theirs = (await tx.query("SELECT * FROM shape_assignments WHERE participant_id=$1 AND status='active' FOR UPDATE", [target.id])).rows[0];
      if (!theirs) return finish({ ok: false, kind: 'target_unavailable', message: `${target.display_name} is between shapes — try again in a few seconds.` });

      if (!isComplementary({ pairId: mine.pair_id, side: mine.side }, { pairId: theirs.pair_id, side: theirs.side })) {
        // Were they complementary a moment ago (target matched someone else first)?
        const recent = await tx.query(
          `SELECT pair_id, side FROM shape_assignments WHERE participant_id=$1 AND status='completed' AND completed_at >= $2
           ORDER BY version DESC LIMIT 1`, [target.id, new Date(now - 15_000)]);
        const r0 = recent.rows[0];
        if (r0 && isComplementary({ pairId: mine.pair_id, side: mine.side }, { pairId: r0.pair_id, side: r0.side })) {
          return finish({ ok: false, kind: 'just_missed', message: 'So close! They just matched with someone else. Keep looking — your match is still out there! 🔍' });
        }
        return finish({ ok: false, kind: 'no_match', message: 'Oops! Not a match. Keep looking! 🔍' });
      }
      // Defence in depth: the pair must still exist and the shapes must be its two sides.
      const pair = (await tx.query('SELECT shape_a_id, shape_b_id FROM shape_pairs WHERE id=$1', [mine.pair_id])).rows[0];
      const sides = new Set([mine.shape_id, theirs.shape_id]);
      if (!pair || !sides.has(pair.shape_a_id) || !sides.has(pair.shape_b_id)) {
        return finish({ ok: false, kind: 'no_match', message: 'Oops! Not a match. Keep looking! 🔍' });
      }

      // ---- ATOMIC SUCCESS ----
      const at = new Date(now);
      const [aId, bId] = [pid, target.id as string];
      const m = await tx.query(
        `INSERT INTO match_records(session_id, participant_a_id, participant_b_id, assignment_a_id, assignment_b_id, pair_id, submitted_by, points_awarded, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$2,1,$7) RETURNING id`, [s.id, aId, bId, mine.id, theirs.id, mine.pair_id, at]);
      await tx.query('INSERT INTO assignment_usage(assignment_id, match_id) VALUES ($1,$3),($2,$3)', [mine.id, theirs.id, m.rows[0].id]);
      const upd = await tx.query(
        `UPDATE shape_assignments SET status='completed', completed_at=$3 WHERE id IN ($1,$2) AND status='active'`, [mine.id, theirs.id, at]);
      if (upd.rowCount !== 2) throw new Error('assignment state changed concurrently');
      const scores = await tx.query(
        `UPDATE participants SET score=score+1, matches_count=matches_count+1, last_score_at=$3, last_seen_at=$3
          WHERE id IN ($1,$2) RETURNING id, display_name, score`, [aId, bId, at]);
      await tx.query('UPDATE game_sessions SET total_matches=total_matches+1 WHERE id=$1', [s.id]);
      await this.log(tx, s.id, 'match', { a: meRow.display_name, b: target.display_name, aId, bId, pairId: mine.pair_id });
      for (const r of scores.rows) if (MILESTONES.has(r.score)) await this.log(tx, s.id, 'milestone', { name: r.display_name, score: r.score });

      // Rotate: both receive new shapes; never complementary to each other unless the game is tiny.
      const state = await this.loadPlanner(tx, s);
      const c1 = chooseAssignment(state, aId, [bId]);
      if (c1) { applyChoice(state, aId, c1, now); await this.insertAssignment(tx, s.id, aId, c1, 'rotation'); }
      const c2 = chooseAssignment(state, bId, [aId]);
      if (c2) { applyChoice(state, bId, c2, now); await this.insertAssignment(tx, s.id, bId, c2, 'rotation'); }

      affected = [aId, bId];
      const myScore = scores.rows.find((r) => r.id === aId)!.score;
      const theirScore = scores.rows.find((r) => r.id === bId)!.score;
      partnerEvent = { pid: bId, payload: { partnerName: meRow.display_name, partnerPhotoUrl: this.photoUrlFor(meRow.id, meRow.photo_version), points: 1, score: theirScore } };
      return finish({ ok: true, kind: 'match', message: 'Great job! You both earned 1 point!', points: 1, score: myScore, partnerName: target.display_name, partnerPhotoUrl: this.photoUrlFor(target.id, target.photo_version) });
    });

    if (affected.length) {
      // The partner's phone celebrates too — even though they did not type anything.
      const ev = partnerEvent as { pid: string; payload: unknown } | null;
      if (ev) this.bus.participantEvent(ev.pid, 'match', ev.payload);
      await this.pushStates(sessionId, affected);
      this.bus.adminDirty(sessionId);
      this.scheduleLeaderboardPush(sessionId);
    }
    return result;
  }

  /**
   * 45-second partner hint. Decided entirely on the server from the shape's saved start time, so it
   * is identical after a refresh, a reconnect or on another server instance. The partner is looked up
   * NOW from the active assignments, so it is always the current holder of the matching shape.
   */
  async hint(pid: string): Promise<HintResult> {
    const r = await this.db.query(
      `SELECT a.id, a.session_id, a.pair_id, a.side, a.assigned_at, s.settings, s.status
         FROM shape_assignments a JOIN game_sessions s ON s.id = a.session_id
        WHERE a.participant_id=$1 AND a.status='active'`, [pid]);
    const a = r.rows[0];
    if (!a || a.status !== 'running') return { status: 'unavailable', assignmentId: a?.id ?? null, message: 'No hint right now.' };
    const mode = (a.settings as SessionSettings).hintMode;
    if (mode === 'off') return { status: 'off', assignmentId: a.id, message: 'Hints are switched off for this game.' };
    const availableAt = mode === 'always' ? ms(a.assigned_at)! : ms(a.assigned_at)! + this.cfg.hintDelayMs;
    if (this.now() < availableAt) return { status: 'locked', assignmentId: a.id, availableAt, message: 'Keep looking — a hint unlocks soon.' };
    const partner = (await this.db.query(
      `SELECT p.id, p.display_name, p.photo_version
         FROM shape_assignments b JOIN participants p ON p.id = b.participant_id
        WHERE b.session_id=$1 AND b.status='active' AND p.status='active'
          AND b.pair_id=$2 AND b.side<>$3 AND b.participant_id<>$4
        ORDER BY b.assigned_at ASC, b.id ASC LIMIT 1`, [a.session_id, a.pair_id, a.side, pid])).rows[0];
    if (!partner) {
      return { status: 'none', assignmentId: a.id, message: "Your match is being dealt to someone right now — keep mingling and check again in a moment!" };
    }
    return {
      status: 'partner', assignmentId: a.id,
      partner: { name: partner.display_name, photoUrl: this.photoUrlFor(partner.id, partner.photo_version) },
      message: `Your matching partner is ${partner.display_name}!`,
    };
  }

  // ------------------------------------------------------------------ photos

  photoUrlFor(participantId: string, version: number | null | undefined): string | null {
    return version ? signPhotoUrl(this.cfg.appSecret, participantId, version, this.now()) : null;
  }

  async setPhoto(pid: string, upload: Buffer) {
    const webp = await processPhoto(upload);
    const r = await withTx(this.db, async (tx) => {
      const p = await tx.query("SELECT session_id FROM participants WHERE id=$1 AND status='active' FOR UPDATE", [pid]);
      if (!p.rowCount) throw new GameError('unauthorized', 'Your game session has expired. Please rejoin.', 401);
      await tx.query(
        `INSERT INTO participant_photos(participant_id, session_id, image, bytes, created_at) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (participant_id) DO UPDATE SET image=EXCLUDED.image, bytes=EXCLUDED.bytes, created_at=EXCLUDED.created_at`,
        [pid, p.rows[0].session_id, webp, webp.length, new Date(this.now())]);
      const v = await tx.query('UPDATE participants SET photo_version = photo_version + 1 WHERE id=$1 RETURNING photo_version', [pid]);
      return { sessionId: p.rows[0].session_id as string, version: v.rows[0].photo_version as number };
    });
    await this.pushStates(r.sessionId, [pid]);
    this.bus.adminDirty(r.sessionId);
    return { photoUrl: this.photoUrlFor(pid, r.version) };
  }

  async deletePhoto(pid: string) {
    const r = await this.db.query(
      `WITH d AS (DELETE FROM participant_photos WHERE participant_id=$1 RETURNING session_id)
       UPDATE participants SET photo_version=0 WHERE id=$1 RETURNING session_id`, [pid]);
    const sessionId = r.rows[0]?.session_id as string | undefined;
    if (sessionId) { await this.pushStates(sessionId, [pid]); this.bus.adminDirty(sessionId); }
  }

  async getPhoto(pid: string, version: number): Promise<Buffer | null> {
    const r = await this.db.query(
      `SELECT ph.image FROM participant_photos ph JOIN participants p ON p.id=ph.participant_id
        WHERE ph.participant_id=$1 AND p.photo_version=$2 AND p.status='active'`, [pid, version]);
    return r.rows[0]?.image ?? null;
  }

  /** Facilitator "Delete all photos" for one game. */
  async deleteSessionPhotos(sessionId: string) {
    const r = await this.db.query(
      `WITH d AS (DELETE FROM participant_photos WHERE session_id=$1 RETURNING participant_id)
       UPDATE participants SET photo_version=0 WHERE id IN (SELECT participant_id FROM d) RETURNING id`, [sessionId]);
    await this.db.query('INSERT INTO activity_log(session_id, event_type, details, created_at) VALUES ($1,$2,$3,$4)',
      [sessionId, 'photos_deleted', { count: r.rowCount }, new Date(this.now())]);
    await this.pushSessionToAll(sessionId, { personalAll: true });
    return { deleted: r.rowCount ?? 0 };
  }

  /** Retention: photos are deleted PHOTO_RETENTION_DAYS after their game finished (or 30 days after an abandoned game was created). */
  async sweepPhotos(force = false) {
    const now = this.now();
    if (!force && now - this.photosSweptAt < 3_600_000) return 0;
    this.photosSweptAt = now;
    const cutoff = new Date(now - this.cfg.photoRetentionDays * 86_400_000);
    const abandoned = new Date(now - 30 * 86_400_000);
    const r = await this.db.query(
      `WITH d AS (
         DELETE FROM participant_photos ph USING game_sessions s
          WHERE ph.session_id = s.id
            AND ((s.status='finished' AND s.finished_at <= $1) OR s.created_at < $2)
         RETURNING ph.participant_id)
       UPDATE participants SET photo_version=0 WHERE id IN (SELECT participant_id FROM d) RETURNING id`, [cutoff, abandoned]);
    return r.rowCount ?? 0;
  }

  // ------------------------------------------------------------------ timer + maintenance

  async loadTimers() {
    const r = await this.db.query("SELECT id, ends_at FROM game_sessions WHERE status='running'");
    this.timers = new Map(r.rows.map((row) => [row.id as string, ms(row.ends_at)!]));
    this.timersSyncedAt = this.now();
  }

  private clearWarnings(sessionId: string) {
    for (const k of [...this.warned]) if (k.startsWith(sessionId)) this.warned.delete(k);
  }

  /**
   * Called frequently: time warnings and automatic end of game.
   * The list of running games is re-read from the database every 2 s, so a game started or resumed
   * through ANOTHER server instance is still ended on time here (needed on Vercel; harmless on Railway).
   */
  async tick() {
    if (this.now() - this.timersSyncedAt > 2_000) await this.loadTimers().catch(() => {});
    const now = this.now();
    for (const [id, endsAt] of [...this.timers]) {
      const remaining = endsAt - now;
      for (const w of WARNINGS) {
        const key = `${id}:${w}`;
        if (remaining <= w && remaining > 0 && !this.warned.has(key)) {
          this.warned.add(key);
          // Only the tightest threshold we crossed, and only once across ALL server instances.
          if (!WARNINGS.some((x) => x < w && remaining <= x)) {
            const claimed = await this.db.query(
              `UPDATE game_sessions SET last_warning_ms=$2 WHERE id=$1 AND status='running'
                 AND (last_warning_ms IS NULL OR last_warning_ms > $2) RETURNING id`, [id, w]).catch(() => ({ rowCount: 0 }));
            if (claimed.rowCount) {
              await this.db.query('INSERT INTO activity_log(session_id, event_type, details, created_at) VALUES ($1,$2,$3,$4)',
                [id, 'time_warning', { remainingMs: w }, new Date(now)]).catch(() => {});
              this.bus.sessionEvent(id, 'warning', { remainingMs: w });
              this.bus.adminDirty(id);
            }
          }
        }
      }
      if (remaining <= 0) await this.finish(id, 'timer').catch((e) => console.error('[finish]', e));
    }
  }

  /** Called every few seconds: release long-offline players, give shapes to shapeless players, rescue stranded ones. */
  async maintenance() {
    const r = await this.db.query("SELECT id FROM game_sessions WHERE status='running'");
    for (const row of r.rows) await this.maintainSession(row.id).catch((e) => console.error('[maintenance]', e.message));
    await this.sweepPhotos().catch((e) => console.error('[photos]', e.message));
  }

  async maintainSession(sessionId: string) {
    const changed = new Set<string>();
    await this.inSession(sessionId, async (tx, s) => {
      if (s.status !== 'running') return;
      const now = this.now();
      const released = await tx.query(
        `UPDATE shape_assignments a SET status='released', completed_at=$3, reason='offline'
           FROM participants p
          WHERE a.participant_id = p.id AND a.session_id=$1 AND a.status='active'
            AND p.connected = false AND p.last_seen_at < $2
        RETURNING p.id, p.display_name`, [s.id, new Date(now - this.cfg.offlineReleaseMs), new Date(now)]);
      for (const p of released.rows) await this.log(tx, s.id, 'released', { participantId: p.id, name: p.display_name });

      const state = await this.loadPlanner(tx, s);
      const shapeless = (await tx.query(
        `SELECT p.id FROM participants p WHERE p.session_id=$1 AND p.status='active' AND p.connected
           AND NOT EXISTS (SELECT 1 FROM shape_assignments a WHERE a.participant_id=p.id AND a.status='active')`, [s.id])).rows.map((x) => x.id as string);
      for (const pid of shapeless) {
        const c = chooseAssignment(state, pid);
        if (!c) continue;
        applyChoice(state, pid, c, now);
        await this.insertAssignment(tx, s.id, pid, c, 'rejoin');
        changed.add(pid);
      }

      const rescues = planRescues(state, now, this.cfg.rescueAfterMs);
      for (const rs of rescues) {
        await tx.query(`UPDATE shape_assignments SET status='released', completed_at=$2, reason='shuffle' WHERE participant_id=$1 AND status='active'`, [rs.participantId, new Date(now)]);
        await this.insertAssignment(tx, s.id, rs.participantId, rs.choice, 'shuffle');
        await this.log(tx, s.id, 'shuffle', { participantId: rs.participantId });
        changed.add(rs.participantId);
        this.bus.participantEvent(rs.participantId, 'notice', { kind: 'shuffle', message: '🔀 Fresh shape! We made sure your match is in the room.' });
      }
    });
    if (changed.size) { await this.pushStates(sessionId, [...changed]); this.bus.adminDirty(sessionId); }
  }

  // ------------------------------------------------------------------ state builders + pushes

  async participantStates(sessionId: string, pids?: string[]): Promise<Map<string, ParticipantState>> {
    const sR = await this.db.query<SessionRow>('SELECT * FROM game_sessions WHERE id=$1', [sessionId]);
    const s = sR.rows[0];
    const out = new Map<string, ParticipantState>();
    if (!s) return out;
    const board = await this.leaderboard(this.db, sessionId);
    const rankOf = new Map(board.map((b) => [b.participantId, b.rank]));
    const pub = this.publicSession(s, board.length);
    const showBoard = s.settings.leaderboardVisible || s.status === 'finished';
    const top = showBoard ? board.slice(0, 10) : null;
    const ids = pids ?? board.map((b) => b.participantId);
    if (!ids.length) return out;
    const ps = await this.db.query(
      `SELECT p.id, p.display_name, p.code, p.score, p.matches_count, p.photo_version,
              a.id AS aid, a.version, a.assigned_at, a.reason, sh.id AS shape_id, sh.name AS shape_name, sh.icon, pr.category
         FROM participants p
         LEFT JOIN shape_assignments a ON a.participant_id = p.id AND a.status='active'
         LEFT JOIN shapes sh ON sh.id = a.shape_id
         LEFT JOIN shape_pairs pr ON pr.id = a.pair_id
        WHERE p.id = ANY($1::uuid[]) AND p.status='active'`, [ids]);
    for (const r of ps.rows) {
      const assignedAt = ms(r.assigned_at);
      const mode = s.settings.hintMode;
      out.set(r.id, {
        session: pub,
        me: { id: r.id, name: r.display_name, code: r.code, score: r.score, matches: r.matches_count, rank: showBoard ? rankOf.get(r.id) ?? null : null, photoUrl: this.photoUrlFor(r.id, r.photo_version) },
        assignment: r.aid && s.status !== 'finished' ? {
          id: r.aid, version: r.version, assignedAt: assignedAt!, reason: r.reason,
          shape: { id: r.shape_id, name: r.shape_name, icon: r.icon, category: r.category },
          hintAvailableAt: mode === 'always' ? assignedAt : mode === 'off' ? null : assignedAt! + this.cfg.hintDelayMs,
        } : null,
        leaderboard: top,
      });
    }
    return out;
  }

  async participantState(pid: string): Promise<ParticipantState | null> {
    const r = await this.db.query("SELECT session_id FROM participants WHERE id=$1 AND status='active'", [pid]);
    if (!r.rowCount) return null;
    return (await this.participantStates(r.rows[0].session_id, [pid])).get(pid) ?? null;
  }

  private async pushStates(sessionId: string, pids: string[]) {
    if (!pids.length) return;
    const states = await this.participantStates(sessionId, pids);
    for (const [pid, st] of states) this.bus.participantState(pid, st);
  }

  /** Lightweight session broadcast (status/timer/count/top10) plus optional personal state pushes. */
  async pushSessionToAll(sessionId: string, opts: { personal?: string[]; personalAll?: boolean } = {}) {
    const sR = await this.db.query<SessionRow>('SELECT * FROM game_sessions WHERE id=$1', [sessionId]);
    const s = sR.rows[0];
    if (!s) return;
    if (opts.personalAll) {
      const states = await this.participantStates(sessionId);
      for (const [pid, st] of states) this.bus.participantState(pid, st);
    } else {
      const board = await this.leaderboard(this.db, sessionId);
      const showBoard = s.settings.leaderboardVisible || s.status === 'finished';
      this.bus.sessionEvent(sessionId, 'session', { session: this.publicSession(s, board.length), leaderboard: showBoard ? board.slice(0, 10) : null });
      if (opts.personal?.length) await this.pushStates(sessionId, opts.personal);
    }
    this.bus.adminDirty(sessionId);
  }

  private lbTimers = new Map<string, NodeJS.Timeout>();
  private scheduleLeaderboardPush(sessionId: string) {
    if (this.lbTimers.has(sessionId)) return;
    this.lbTimers.set(sessionId, setTimeout(() => {
      this.lbTimers.delete(sessionId);
      this.pushSessionToAll(sessionId).catch(() => {});
    }, 800));
  }

  // ------------------------------------------------------------------ admin views

  async adminSnapshot(sessionId: string) {
    const sR = await this.db.query<SessionRow>('SELECT * FROM game_sessions WHERE id=$1', [sessionId]);
    const s = sR.rows[0];
    if (!s) throw new GameError('session_not_found', 'Game session not found.', 404);
    const board = await this.leaderboard(this.db, sessionId, { withCodes: true });
    const ps = await this.db.query(
      `SELECT p.id, p.display_name, p.code, p.score, p.matches_count, p.status, p.connected, p.last_seen_at, p.joined_at, p.photo_version,
              sh.name AS shape_name, a.assigned_at
         FROM participants p
         LEFT JOIN shape_assignments a ON a.participant_id=p.id AND a.status='active'
         LEFT JOIN shapes sh ON sh.id=a.shape_id
        WHERE p.session_id=$1 ORDER BY p.joined_at ASC, p.id ASC`, [sessionId]);
    const rank = new Map(board.map((b) => [b.participantId, b.rank]));
    const activity = await this.db.query(
      'SELECT id, event_type, details, created_at FROM activity_log WHERE session_id=$1 ORDER BY id DESC LIMIT 60', [sessionId]);
    const active = ps.rows.filter((p) => p.status === 'active');
    const totalScore = active.reduce((a, p) => a + p.score, 0);
    let stranded = 0;
    if (s.status === 'running') {
      const pairs = await this.db.query(`SELECT a.participant_id, a.pair_id, a.side, a.assigned_at FROM shape_assignments a JOIN participants p ON p.id=a.participant_id WHERE a.session_id=$1 AND a.status='active' AND p.status='active'`, [sessionId]);
      const activeMap = new Map<string, ActiveAssignment>(pairs.rows.map((r) => [r.participant_id, { participantId: r.participant_id, pairId: r.pair_id, side: r.side as Side, assignedAt: ms(r.assigned_at)! }]));
      stranded = strandedUnits({ active: activeMap } as PlannerState).length;
    }
    return {
      session: { ...this.publicSession(s, active.length), settings: s.settings, publicUrl: this.cfg.publicUrl, createdAt: ms(s.created_at), finishReason: s.finish_reason },
      stats: {
        participants: active.length,
        connected: active.filter((p) => p.connected).length,
        totalMatches: s.total_matches,
        averageScore: active.length ? Math.round((totalScore / active.length) * 10) / 10 : 0,
        photos: active.filter((p) => p.photo_version > 0).length,
        waitingForCounterpart: stranded,
      },
      participants: ps.rows.map((p) => ({
        id: p.id, name: p.display_name, code: p.code, score: p.score, matches: p.matches_count, status: p.status,
        connected: p.connected, lastSeenAt: ms(p.last_seen_at), joinedAt: ms(p.joined_at),
        shape: p.shape_name ?? null, shapeSince: ms(p.assigned_at), rank: rank.get(p.id) ?? null,
        photoUrl: p.status === 'active' ? this.photoUrlFor(p.id, p.photo_version) : null,
      })),
      leaderboard: board,
      activity: activity.rows.map((a) => ({ id: a.id, type: a.event_type, details: a.details, at: ms(a.created_at) })),
    };
  }

  async exportCsv(sessionId: string): Promise<{ filename: string; csv: string }> {
    const sR = await this.db.query<SessionRow>('SELECT * FROM game_sessions WHERE id=$1', [sessionId]);
    const s = sR.rows[0];
    if (!s) throw new GameError('session_not_found', 'Game session not found.', 404);
    const board = await this.leaderboard(this.db, sessionId);
    const esc = (v: unknown) => {
      let t = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; // spreadsheet formula injection guard
      return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const date = new Date(ms(s.started_at) ?? ms(s.created_at)!).toISOString().slice(0, 10);
    const lines = [['Rank', 'Participant', 'Score', 'Successful Matches', 'Game Session ID', 'Event Name', 'Event Date'].join(',')];
    for (const b of board) lines.push([b.rank, b.name, b.score, b.matches, s.id, s.event_name, date].map(esc).join(','));
    const slug = s.event_name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'matchy-matchy';
    return { filename: `${slug}-${date}-results.csv`, csv: '﻿' + lines.join('\r\n') + '\r\n' };
  }

  async publicResults(code: string) {
    const s = await this.sessionByCode(code);
    if (!s) throw new GameError('session_not_found', 'Game not found.', 404);
    const board = await this.leaderboard(this.db, s.id);
    return { session: this.publicSession(s, board.length), leaderboard: s.status === 'finished' || s.settings.leaderboardVisible ? board : [] };
  }

  // ------------------------------------------------------------------ shape library

  async listLibrary() {
    const r = await this.db.query(
      `SELECT p.id, p.category, p.enabled, p.is_builtin,
              a.id a_id, a.name a_name, a.icon a_icon, b.id b_id, b.name b_name, b.icon b_icon,
              EXISTS (SELECT 1 FROM shape_assignments s WHERE s.pair_id=p.id) AS used
         FROM shape_pairs p JOIN shapes a ON a.id=p.shape_a_id JOIN shapes b ON b.id=p.shape_b_id
        ORDER BY p.category, a.name`);
    return r.rows.map((x) => ({
      id: x.id, category: x.category, enabled: x.enabled, builtin: x.is_builtin, used: x.used,
      // A built-in pair that is no longer in the current library (retired in version 2).
      retired: x.is_builtin && !CURRENT_PAIR_IDS.has(x.id),
      a: { id: x.a_id, name: x.a_name, icon: x.a_icon }, b: { id: x.b_id, name: x.b_name, icon: x.b_icon },
    }));
  }

  async createPair(input: { category: string; a: { name: string; icon?: string | null }; b: { name: string; icon?: string | null } }) {
    if (!(input.category in CATEGORIES)) throw new GameError('bad_category', 'Unknown category.');
    const aName = cleanDisplayName(input.a.name ?? '').slice(0, 40); const bName = cleanDisplayName(input.b.name ?? '').slice(0, 40);
    const aId = normalizeShapeId(aName); const bId = normalizeShapeId(bName);
    if (!aId || !bId) throw new GameError('bad_name', 'Both shapes need a name.');
    if (aId === bId) throw new GameError('self_pair', 'A shape cannot match itself.');
    const icon = (v?: string | null) => (v && /^[A-Za-z0-9]+(#(left|right|top|bottom))?$/.test(v) ? v : null);
    return withTx(this.db, async (tx) => {
      const clash = await tx.query(
        `SELECT m.shape_id, sh.name, pa.name AS a, pb.name AS b FROM shape_pair_members m
           JOIN shapes sh ON sh.id=m.shape_id JOIN shape_pairs p ON p.id=m.pair_id
           JOIN shapes pa ON pa.id=p.shape_a_id JOIN shapes pb ON pb.id=p.shape_b_id
          WHERE m.shape_id = ANY($1::text[])`, [[aId, bId]]);
      if (clash.rowCount) {
        const c = clash.rows.map((r) => `"${r.name}" already matches in ${r.a} ↔ ${r.b}`).join('; ');
        throw new GameError('conflict', `Every shape can only have ONE match. ${c}.`, 409);
      }
      for (const [id, name, ic] of [[aId, aName, icon(input.a.icon)], [bId, bName, icon(input.b.icon)]] as const) {
        await tx.query(`INSERT INTO shapes(id, name, icon) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, icon=EXCLUDED.icon`, [id, name, ic]);
      }
      const id = pairIdFor(aId, bId);
      await tx.query('INSERT INTO shape_pairs(id, category, shape_a_id, shape_b_id) VALUES ($1,$2,$3,$4)', [id, input.category, aId, bId]);
      await tx.query(`INSERT INTO shape_pair_members(shape_id, pair_id, side) VALUES ($1,$3,'A'),($2,$3,'B')`, [aId, bId, id]);
      return { id };
    }).catch((e) => {
      if (e.code === '23505') throw new GameError('conflict', 'Every shape can only have ONE match — one of these shapes is already paired.', 409);
      throw e;
    });
  }

  async setPairEnabled(id: string, enabled: boolean) {
    await withTx(this.db, async (tx) => {
      const p = await tx.query('SELECT shape_a_id, shape_b_id, category FROM shape_pairs WHERE id=$1 FOR UPDATE', [id]);
      if (!p.rowCount) throw new GameError('not_found', 'Pair not found.', 404);
      if (enabled) {
        // A pair retired in v2 may share a shape with a newer pair (e.g. "Cat"). Re-enabling it must
        // never give one shape two partners: re-claim both shapes or refuse.
        const { shape_a_id: a, shape_b_id: b, category } = p.rows[0];
        if (!(category in CATEGORIES)) throw new GameError('retired', 'This pair belongs to a retired category and cannot be switched back on.', 409);
        const owners = await tx.query('SELECT shape_id, pair_id FROM shape_pair_members WHERE shape_id = ANY($1::text[])', [[a, b]]);
        const clash = owners.rows.find((o) => o.pair_id !== id);
        if (clash) throw new GameError('conflict', `Can't switch this pair on: "${clash.shape_id.replace(/_/g, ' ')}" is already used in another pair. Every shape can only have ONE match.`, 409);
        await tx.query(`INSERT INTO shape_pair_members(shape_id, pair_id, side) VALUES ($1,$3,'A'),($2,$3,'B') ON CONFLICT (shape_id) DO NOTHING`, [a, b, id]);
      }
      await tx.query('UPDATE shape_pairs SET enabled=$2 WHERE id=$1', [id, enabled]);
    });
  }

  async deletePair(id: string) {
    const used = await this.db.query('SELECT 1 FROM shape_assignments WHERE pair_id=$1 LIMIT 1', [id]);
    if (used.rowCount) throw new GameError('in_use', 'This pair has been used in a game — disable it instead of deleting.', 409);
    await withTx(this.db, async (tx) => {
      const p = await tx.query('DELETE FROM shape_pairs WHERE id=$1 RETURNING shape_a_id, shape_b_id', [id]);
      if (!p.rowCount) throw new GameError('not_found', 'Pair not found.', 404);
      await tx.query('DELETE FROM shapes WHERE id = ANY($1::text[]) AND NOT EXISTS (SELECT 1 FROM shape_assignments WHERE shape_id = shapes.id)',
        [[p.rows[0].shape_a_id, p.rows[0].shape_b_id]]);
    });
  }
}
