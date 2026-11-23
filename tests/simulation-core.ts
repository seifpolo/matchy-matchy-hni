import type { Db } from '../server/db/pool.js';
import { activeAssignments, makeGame, reqId, seeded, setupGame, FakeClock } from './helpers.js';

export interface SimResult {
  players: number;
  matches: number;
  minScore: number;
  maxScore: number;
  playersWithZero: number;
  maxStrandedSec: number;
  repeatPairRate: number;
  /** distinct partner pairs ÷ the most distinct pairs possible for this many matches */
  variety: number;
  maxHoldersPerPair: number;
  shuffles: number;
  invariantViolations: string[];
}

/**
 * Event-driven simulation in virtual time. Each player has a personal "search speed"
 * (seconds needed to find a counterpart once one exists); fast and slow players coexist.
 * Every virtual second, ready players look for ANY current complementary holder and submit.
 */
export async function simulate(db: Db, players: number, opts: { seconds?: number; seed?: number } = {}): Promise<SimResult> {
  const clock = new FakeClock();
  const rng = seeded(opts.seed ?? players * 31 + 7);
  const { game } = makeGame(db, clock, opts.seed ?? players, undefined, { rescueAfterMs: 20_000, offlineReleaseMs: 120_000 });
  const seconds = opts.seconds ?? 300;
  const { session, players: ps } = await setupGame(game, players, { minutes: seconds / 60 + 1 });
  for (const p of ps) await game.setConnected(p.id, true);

  const speed = new Map(ps.map((p) => [p.id, 5 + Math.floor(rng() * 40)])); // 5–45 s
  const strandedSince = new Map<string, number>();
  let maxStranded = 0;
  const violations: string[] = [];
  let maxHolders = 0;

  for (let t = 0; t < seconds; t++) {
    clock.advance(1000);
    const now = clock.now();
    const act = await activeAssignments(db, session.id);
    const byPair = new Map<string, typeof act>();
    for (const a of act) byPair.set(a.pair_id, [...(byPair.get(a.pair_id) ?? []), a]);
    for (const list of byPair.values()) maxHolders = Math.max(maxHolders, list.length);

    // Stranded tracking: no complementary holder exists right now.
    for (const a of act) {
      const hasCounterpart = (byPair.get(a.pair_id) ?? []).some((x) => x.side !== a.side);
      if (hasCounterpart) strandedSince.delete(a.participant_id);
      else if (!strandedSince.has(a.participant_id)) strandedSince.set(a.participant_id, now);
      else maxStranded = Math.max(maxStranded, (now - strandedSince.get(a.participant_id)!) / 1000);
    }

    // Ready players attempt a match (in random order).
    const assignedAt = new Map((await db.query(`SELECT participant_id, assigned_at FROM shape_assignments WHERE session_id=$1 AND status='active'`, [session.id]))
      .rows.map((r) => [r.participant_id, r.assigned_at.getTime()]));
    const order = [...act].sort(() => rng() - 0.5);
    const busy = new Set<string>();
    for (const a of order) {
      if (busy.has(a.participant_id)) continue;
      if (now - (assignedAt.get(a.participant_id) ?? now) < speed.get(a.participant_id)! * 1000) continue;
      const partners = (byPair.get(a.pair_id) ?? []).filter((x) => x.side !== a.side && !busy.has(x.participant_id));
      if (!partners.length) continue;
      const b = partners[Math.floor(rng() * partners.length)];
      const r = await game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id });
      if (r.kind === 'match') { busy.add(a.participant_id); busy.add(b.participant_id); }
      else if (r.kind !== 'rate_limited') violations.push(`unexpected ${r.kind} at t=${t}`);
    }
    if (t % 3 === 0) await game.maintainSession(session.id);
  }

  // Invariants
  const sums = (await db.query(`SELECT COALESCE(sum(score),0)::int s, min(score)::int mn, max(score)::int mx, count(*) FILTER (WHERE score=0)::int z FROM participants WHERE session_id=$1`, [session.id])).rows[0];
  const matches = (await db.query('SELECT count(*)::int n FROM match_records WHERE session_id=$1', [session.id])).rows[0].n;
  if (sums.s !== 2 * matches) violations.push(`score sum ${sums.s} != 2 × ${matches} matches`);
  const multi = await db.query(`SELECT participant_id FROM shape_assignments WHERE session_id=$1 AND status='active' GROUP BY participant_id HAVING count(*)>1`, [session.id]);
  if (multi.rowCount) violations.push('participant with multiple active assignments');
  const reused = await db.query(`SELECT a FROM (SELECT assignment_a_id a FROM match_records WHERE session_id=$1 UNION ALL SELECT assignment_b_id FROM match_records WHERE session_id=$1) x GROUP BY a HAVING count(*)>1`, [session.id]);
  if (reused.rowCount) violations.push('assignment used in more than one match');
  const bad = await db.query(`SELECT 1 FROM match_records m JOIN shape_assignments a ON a.id=m.assignment_a_id JOIN shape_assignments b ON b.id=m.assignment_b_id
                              WHERE m.session_id=$1 AND (a.pair_id<>b.pair_id OR a.side=b.side)`, [session.id]);
  if (bad.rowCount) violations.push('non-complementary match recorded');
  const repeats = (await db.query(`SELECT count(*)::int n FROM (SELECT least(participant_a_id::text,participant_b_id::text) x, greatest(participant_a_id::text,participant_b_id::text) y, count(*) c
                              FROM match_records WHERE session_id=$1 GROUP BY 1,2 HAVING count(*)>1) t`, [session.id])).rows[0].n;
  const distinct = (await db.query(`SELECT count(DISTINCT (least(participant_a_id::text,participant_b_id::text), greatest(participant_a_id::text,participant_b_id::text)))::int n FROM match_records WHERE session_id=$1`, [session.id])).rows[0].n;
  const possible = (players * (players - 1)) / 2;
  const shuffles = (await db.query(`SELECT count(*)::int n FROM activity_log WHERE session_id=$1 AND event_type='shuffle'`, [session.id])).rows[0].n;

  return {
    players, matches, minScore: sums.mn, maxScore: sums.mx, playersWithZero: sums.z,
    maxStrandedSec: maxStranded, repeatPairRate: matches ? repeats / matches : 0,
    variety: matches ? Math.round((distinct / Math.min(matches, possible)) * 100) / 100 : 1,
    maxHoldersPerPair: maxHolders, shuffles, invariantViolations: violations,
  };
}
