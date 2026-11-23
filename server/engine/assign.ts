/**
 * Shape assignment planner — pure, deterministic given an RNG. See docs/ALGORITHM.md.
 *
 * Core invariant we try to keep: for every pair type P, #holders(P.A) == #holders(P.B).
 * When it holds, every player has at least one complementary player in the room.
 * The difference |A - B| for a pair type is called its "demand": the players on the surplus
 * side are waiting for someone to be given the opposite side.
 *
 *  - A freed player (just matched, just joined, came back online) first FILLS the oldest open
 *    demand (so the longest-waiting player gets a partner), avoiding their recent partners.
 *  - If there is no demand to fill, they OPEN a new pair type (fresh, least-used, not recently
 *    held) on a random side; the next freed player fills it.
 *  - Periodically, RESCUE pairs up stranded players (waiting longer than a threshold) by
 *    switching one of them to the complement of the other.
 */

export type Side = 'A' | 'B';

export interface PlannerPair { id: string; a: string; b: string }
export interface ActiveAssignment { participantId: string; pairId: string; side: Side; assignedAt: number }
export interface PlayerHistory {
  recentShapes: string[];
  recentPartners: string[];
  /** How many times this player has matched each other player in this session. */
  partnerCounts?: Map<string, number>;
}

export interface PlannerState {
  /** Pairs that may be used for NEW pair types (enabled + selected categories). */
  pairs: PlannerPair[];
  /** Every pair referenced by an active assignment (may include pairs disabled mid-game). */
  pairIndex: Map<string, PlannerPair>;
  active: Map<string, ActiveAssignment>;
  players: string[];
  history: Map<string, PlayerHistory>;
  usage: Map<string, number>;
  rng: () => number;
}

export interface Choice {
  pairId: string;
  side: Side;
  shapeId: string;
  /** fill = completes someone's demand, open = new pair type, stack = all pair types in use */
  kind: 'fill' | 'open' | 'stack';
}

export const other = (s: Side): Side => (s === 'A' ? 'B' : 'A');

export function shapeOf(pair: PlannerPair, side: Side): string {
  return side === 'A' ? pair.a : pair.b;
}

export function holdersByPair(active: Map<string, ActiveAssignment>) {
  const m = new Map<string, { A: ActiveAssignment[]; B: ActiveAssignment[] }>();
  for (const a of active.values()) {
    let h = m.get(a.pairId);
    if (!h) { h = { A: [], B: [] }; m.set(a.pairId, h); }
    h[a.side].push(a);
  }
  return m;
}

function exclusionFor(state: PlannerState, pid: string, extra: Iterable<string>): Set<string> {
  const ex = new Set<string>([...(state.history.get(pid)?.recentPartners ?? []), ...extra]);
  const others = state.players.filter((p) => p !== pid);
  // Soft rule: in tiny games every other player may be excluded — then ignore exclusions.
  if (!others.some((o) => !ex.has(o))) return new Set();
  return ex;
}

function strandedCount(holders: Map<string, { A: ActiveAssignment[]; B: ActiveAssignment[] }>) {
  let n = 0;
  for (const h of holders.values()) n += Math.abs(h.A.length - h.B.length);
  return n;
}

/** Choose the next assignment for `pid`, who must NOT currently hold an active assignment. */
export function chooseAssignment(state: PlannerState, pid: string, extraExclude: Iterable<string> = []): Choice | null {
  if (state.active.has(pid)) throw new Error('participant already holds an active assignment');
  const exclude = exclusionFor(state, pid, extraExclude);
  const recent = new Set(state.history.get(pid)?.recentShapes ?? []);
  const holders = holdersByPair(state.active);

  // 1) Fill the oldest open demand.
  const partnerCounts = state.history.get(pid)?.partnerCounts;
  const demands: { choice: Choice; oldest: number; repeat: boolean; familiarity: number }[] = [];
  for (const [pairId, h] of holders) {
    const diff = h.A.length - h.B.length;
    if (diff === 0) continue;
    const pair = state.pairIndex.get(pairId);
    if (!pair) continue;
    const surplus = diff > 0 ? h.A : h.B;
    const side: Side = diff > 0 ? 'B' : 'A';
    const eligible = surplus.filter((x) => x.participantId !== pid && !exclude.has(x.participantId));
    if (!eligible.length) continue;
    const shapeId = shapeOf(pair, side);
    demands.push({
      choice: { pairId, side, shapeId, kind: 'fill' },
      oldest: Math.min(...eligible.map((e) => e.assignedAt)),
      repeat: recent.has(shapeId),
      // Prefer completing a demand held by someone we have matched least often (meet new people!).
      familiarity: Math.min(...eligible.map((e) => partnerCounts?.get(e.participantId) ?? 0)),
    });
  }
  if (demands.length) {
    demands.sort((x, y) => x.familiarity - y.familiarity || Number(x.repeat) - Number(y.repeat) || x.oldest - y.oldest);
    // Every open demand belongs to someone we already met: if few players are waiting, open a fresh
    // pair type instead (someone new will be dealt our complement). Capped so nobody waits long.
    const waiting = strandedCount(holders);
    const cap = Math.max(1, Math.floor(state.players.length / 8));
    const best = demands[0];
    if (!(best.familiarity > 0 && waiting < cap && state.pairs.some((p) => !holders.has(p.id)))) return best.choice;
  }

  // 2) Open a new, unused pair type.
  if (!state.pairs.length) return null;
  const unused = state.pairs.filter((p) => !holders.has(p.id));
  let kind: Choice['kind'] = 'open';
  let pool = unused;
  if (!pool.length) {
    // 3) Every pair type is in use (more players than 2 × pairs): stack onto balanced types.
    kind = 'stack';
    const balanced = state.pairs.filter((p) => {
      const h = holders.get(p.id);
      return !h || h.A.length === h.B.length;
    });
    pool = balanced.length ? balanced : state.pairs;
  }
  const fresh = pool.filter((p) => !recent.has(p.a) && !recent.has(p.b));
  if (fresh.length) pool = fresh;

  const load = (p: PlannerPair) => {
    const h = holders.get(p.id);
    return (h ? h.A.length + h.B.length : 0) * 1000 + (state.usage.get(p.id) ?? 0);
  };
  const minLoad = Math.min(...pool.map(load));
  const best = pool.filter((p) => load(p) === minLoad);
  const pair = best[Math.floor(state.rng() * best.length)];
  let side: Side = state.rng() < 0.5 ? 'A' : 'B';
  if (recent.has(shapeOf(pair, side)) && !recent.has(shapeOf(pair, other(side)))) side = other(side);
  return { pairId: pair.id, side, shapeId: shapeOf(pair, side), kind };
}

/** Record a choice in the planner state (mirrors the DB insert). */
export function applyChoice(state: PlannerState, pid: string, c: Choice, now: number) {
  state.active.set(pid, { participantId: pid, pairId: c.pairId, side: c.side, assignedAt: now });
  state.usage.set(c.pairId, (state.usage.get(c.pairId) ?? 0) + 1);
  const h = state.history.get(pid) ?? { recentShapes: [], recentPartners: [] };
  h.recentShapes = [c.shapeId, ...h.recentShapes].slice(0, 4);
  state.history.set(pid, h);
}

export interface StrandedUnit { participantId: string; pairId: string; side: Side; assignedAt: number }

/** Players on the surplus side of an unbalanced pair type (newest holders are the stranded ones). */
export function strandedUnits(state: PlannerState): StrandedUnit[] {
  const out: StrandedUnit[] = [];
  for (const [, h] of holdersByPair(state.active)) {
    const diff = h.A.length - h.B.length;
    if (diff === 0) continue;
    const surplus = [...(diff > 0 ? h.A : h.B)].sort((x, y) => y.assignedAt - x.assignedAt);
    out.push(...surplus.slice(0, Math.abs(diff)));
  }
  return out;
}

export interface Rescue { participantId: string; choice: Choice; partnerOf: string }

/**
 * Fallback for difficult cases: pair stranded players with each other. The longest-waiting player
 * keeps their shape; another stranded player is switched to its complement. Recent partners are
 * only re-paired after waiting twice as long.
 */
export function planRescues(state: PlannerState, now: number, rescueAfterMs: number): Rescue[] {
  const rescues: Rescue[] = [];
  const waiting = strandedUnits(state)
    .filter((u) => now - u.assignedAt >= rescueAfterMs)
    .sort((x, y) => x.assignedAt - y.assignedAt);
  const used = new Set<string>();
  for (const y of waiting) {
    if (used.has(y.participantId)) continue;
    const yPartners = new Set(state.history.get(y.participantId)?.recentPartners ?? []);
    const candidates = waiting.filter((x) => x.participantId !== y.participantId && !used.has(x.participantId));
    let x = candidates.find((c) => !yPartners.has(c.participantId) &&
      !(state.history.get(c.participantId)?.recentPartners ?? []).includes(y.participantId));
    if (!x) x = candidates.find((c) => now - c.assignedAt >= 2 * rescueAfterMs && now - y.assignedAt >= 2 * rescueAfterMs);
    if (!x) continue;
    const pair = state.pairIndex.get(y.pairId);
    if (!pair) continue;
    const side = other(y.side);
    const choice: Choice = { pairId: y.pairId, side, shapeId: shapeOf(pair, side), kind: 'fill' };
    used.add(x.participantId); used.add(y.participantId);
    state.active.delete(x.participantId);
    applyChoice(state, x.participantId, choice, now);
    rescues.push({ participantId: x.participantId, choice, partnerOf: y.participantId });
  }
  return rescues;
}

/** True if two active assignments are complementary sides of the same pair type. */
export function isComplementary(a: { pairId: string; side: Side }, b: { pairId: string; side: Side }) {
  return a.pairId === b.pairId && a.side !== b.side;
}
