import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../server/db/pool.js';
import { GameService } from '../server/engine/game.js';
import {
  activeAssignments, FakeClock, findComplementary, findNonComplementary, freshDb, makeGame, nonce, reqId, scoreOf, seeded, setupGame,
} from './helpers.js';

let db: Db;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db.end(); });

describe('matching & scoring', () => {
  it('a valid match awards exactly one point to EACH player and rotates both shapes', async () => {
    const { game, bus } = makeGame(db);
    const { session } = await setupGame(game, 6);
    const { a, b } = (await findComplementary(db, session.id))!;
    bus.clear();
    const r = await game.submitMatch(a.participant_id, { code: b.code.toLowerCase(), requestId: reqId(), assignmentId: a.id });
    expect(r).toMatchObject({ ok: true, kind: 'match', points: 1, score: 1 });
    expect(await scoreOf(db, a.participant_id)).toBe(1);
    expect(await scoreOf(db, b.participant_id)).toBe(1);
    const act = await activeAssignments(db, session.id);
    const na = act.find((x) => x.participant_id === a.participant_id)!;
    const nb = act.find((x) => x.participant_id === b.participant_id)!;
    expect(na.id).not.toBe(a.id); expect(nb.id).not.toBe(b.id);
    expect(na.version).toBe(2); expect(nb.version).toBe(2);
    // Not handed complementary shapes to each other again.
    expect(na.pair_id === nb.pair_id && na.side !== nb.side).toBe(false);
    // The partner (who typed nothing) is told and gets fresh state.
    expect(bus.events.some((e) => e.to === b.participant_id && e.event === 'match')).toBe(true);
    expect(bus.events.some((e) => e.to === b.participant_id && e.event === 'state' && e.payload.me.score === 1)).toBe(true);
    const rec = await db.query('SELECT count(*)::int n FROM match_records WHERE session_id=$1', [session.id]);
    expect(rec.rows[0].n).toBe(1);
  });

  it('a wrong match awards zero points and keeps the shape', async () => {
    const { game } = makeGame(db);
    const { session } = await setupGame(game, 6);
    const { a, b } = (await findNonComplementary(db, session.id))!;
    const r = await game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id });
    expect(r).toMatchObject({ ok: false, kind: 'no_match', message: 'Oops! Not a match. Keep looking! 🔍' });
    expect(await scoreOf(db, a.participant_id)).toBe(0);
    expect(await scoreOf(db, b.participant_id)).toBe(0);
    expect((await activeAssignments(db, session.id)).find((x) => x.participant_id === a.participant_id)!.id).toBe(a.id);
  });

  it('self-matching, unknown codes and malformed codes are rejected', async () => {
    const { game } = makeGame(db);
    const { session } = await setupGame(game, 4);
    const [a] = await activeAssignments(db, session.id);
    expect((await game.submitMatch(a.participant_id, { code: a.code, requestId: reqId() })).kind).toBe('self');
    expect((await game.submitMatch(a.participant_id, { code: 'ZZZZZ', requestId: reqId() })).kind).toBe('not_found');
    expect((await game.submitMatch(a.participant_id, { code: 'AB', requestId: reqId() })).kind).toBe('invalid_code');
    expect(await scoreOf(db, a.participant_id)).toBe(0);
  });

  it('duplicate requests (slow mobile retries) never award extra points', async () => {
    const { game } = makeGame(db);
    const { session } = await setupGame(game, 4);
    const { a, b } = (await findComplementary(db, session.id))!;
    const id = reqId();
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => game.submitMatch(a.participant_id, { code: b.code, requestId: id, assignmentId: a.id })));
    expect(results.every((r) => r.kind === 'match')).toBe(true); // same answer replayed
    expect(await scoreOf(db, a.participant_id)).toBe(1);
    expect(await scoreOf(db, b.participant_id)).toBe(1);
    // A replay with a NEW request id but the old assignment is recognised as already matched.
    const again = await game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id });
    expect(again).toMatchObject({ ok: true, kind: 'already_matched', points: 0 });
    expect(await scoreOf(db, a.participant_id)).toBe(1);
  });

  it('two players entering each other’s codes simultaneously score once each', async () => {
    const { game } = makeGame(db);
    const { session } = await setupGame(game, 4);
    const { a, b } = (await findComplementary(db, session.id))!;
    const [r1, r2] = await Promise.all([
      game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id }),
      game.submitMatch(b.participant_id, { code: a.code, requestId: reqId(), assignmentId: b.id }),
    ]);
    expect([r1.kind, r2.kind].sort()).toEqual(['already_matched', 'match']);
    expect(await scoreOf(db, a.participant_id)).toBe(1);
    expect(await scoreOf(db, b.participant_id)).toBe(1);
  });

  it('several players racing for the same target: only one wins, assignments never reused', async () => {
    const { game } = makeGame(db);
    // Ten players all holding the same side, one target holding the other side.
    const { session, players } = await setupGame(game, 11);
    const target = players[0];
    const act = await activeAssignments(db, session.id);
    const t = act.find((x) => x.participant_id === target.id)!;
    await db.query(`UPDATE shape_assignments SET pair_id=$1, side=$2::char(1), shape_id=(SELECT CASE WHEN $2::text='A' THEN shape_a_id ELSE shape_b_id END FROM shape_pairs WHERE id=$1)
                    WHERE session_id=$3 AND status='active' AND participant_id <> $4`,
      [t.pair_id, t.side === 'A' ? 'B' : 'A', session.id, target.id]);
    const racers = (await activeAssignments(db, session.id)).filter((x) => x.participant_id !== target.id);
    const results = await Promise.all(racers.map((r) => game.submitMatch(r.participant_id, { code: t.code, requestId: reqId(), assignmentId: r.id })));
    const wins = results.filter((r) => r.kind === 'match').length;
    expect(wins).toBeGreaterThanOrEqual(1);
    expect(results.filter((r) => r.kind === 'already_matched')).toHaveLength(0);
    // The target's ORIGINAL assignment was consumed by exactly one match.
    const used = await db.query('SELECT count(*)::int n FROM match_records WHERE assignment_a_id=$1 OR assignment_b_id=$1', [t.id]);
    expect(used.rows[0].n).toBe(1);
    // Every win is a fresh pair of assignments: points are always 2 × matches.
    expect(await scoreOf(db, target.id)).toBe(wins);
    const total = await db.query('SELECT sum(score)::int s FROM participants WHERE session_id=$1', [session.id]);
    expect(total.rows[0].s).toBe(2 * wins);
    const usage = await db.query('SELECT assignment_id, count(*)::int n FROM assignment_usage GROUP BY assignment_id HAVING count(*) > 1');
    expect(usage.rowCount).toBe(0);
  });

  it('old assignments cannot be matched after rotation (stale submissions)', async () => {
    const { game } = makeGame(db);
    const { session } = await setupGame(game, 6);
    const { a, b } = (await findComplementary(db, session.id))!;
    await game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id });
    // Some third player tries to use the code of a, referencing an outdated view of their own shape.
    const third = (await activeAssignments(db, session.id)).find((x) => x.participant_id !== a.participant_id && x.participant_id !== b.participant_id)!;
    const stale = await game.submitMatch(third.participant_id, { code: a.code, requestId: reqId(), assignmentId: '00000000-0000-0000-0000-000000000000' });
    expect(stale.kind).toBe('stale');
    // Directly re-using the completed assignment is impossible at the DB level.
    await expect(db.query(`INSERT INTO assignment_usage(assignment_id, match_id) SELECT $1, id FROM match_records LIMIT 1`, [a.id])).rejects.toThrow(/duplicate key/);
  });

  it('pausing prevents scoring; resuming restores it', async () => {
    const { game } = makeGame(db);
    const { session } = await setupGame(game, 4);
    const { a, b } = (await findComplementary(db, session.id))!;
    await game.pause(session.id);
    expect((await game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id })).kind).toBe('paused');
    expect(await scoreOf(db, a.participant_id)).toBe(0);
    await game.resume(session.id);
    expect((await game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id })).kind).toBe('match');
  });

  it('a pause racing with a submission is serialised — never half-applied', async () => {
    const { game } = makeGame(db);
    const { session } = await setupGame(game, 4);
    const { a, b } = (await findComplementary(db, session.id))!;
    const [r] = await Promise.all([game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id }), game.pause(session.id)]);
    const s = await scoreOf(db, a.participant_id);
    expect(['match', 'paused']).toContain(r.kind);
    expect(s).toBe(r.kind === 'match' ? 1 : 0);
    expect(await scoreOf(db, b.participant_id)).toBe(s);
  });

  it('matches before start are rejected', async () => {
    const { game } = makeGame(db);
    const { players } = await setupGame(game, 3, { start: false });
    expect((await game.submitMatch(players[0].id, { code: 'ABCDE', requestId: reqId() })).kind).toBe('not_started');
  });

  it('brute-forcing codes is rate limited', async () => {
    const { game } = makeGame(db);
    const { players } = await setupGame(game, 3);
    const kinds: string[] = [];
    for (let i = 0; i < 14; i++) kinds.push((await game.submitMatch(players[0].id, { code: 'ZZZZ' + 'WXYZ23456789'[i % 12], requestId: reqId() })).kind);
    expect(kinds).toContain('rate_limited');
  });
});

describe('timer', () => {
  it('ends automatically at zero, rejects late matches, and freezes the leaderboard', async () => {
    const { game, clock } = makeGame(db);
    const { session } = await setupGame(game, 4, { minutes: 1 });
    const { a, b } = (await findComplementary(db, session.id))!;
    await game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id });
    clock.advance(60_000); // exactly at expiry — before the tick has run
    const { a: c, b: d } = (await findComplementary(db, session.id)) ?? { a: a, b: b };
    expect((await game.submitMatch(c.participant_id, { code: d.code, requestId: reqId(), assignmentId: c.id })).kind).toBe('time_up');
    await game.tick();
    const snap = await game.adminSnapshot(session.id);
    expect(snap.session.status).toBe('finished');
    expect(snap.leaderboard[0].score).toBe(1);
    expect(snap.leaderboard.map((x) => x.rank)).toEqual([1, 2, 3, 4]);
    expect((await activeAssignments(db, session.id))).toHaveLength(0);
  });

  it('timer is server-authoritative and survives refreshes and server restarts', async () => {
    const clock = new FakeClock();
    const { game } = makeGame(db, clock);
    const { session, players } = await setupGame(game, 2, { minutes: 5 });
    clock.advance(65_000);
    const s1 = (await game.participantState(players[0].id))!;
    // A brand-new service instance (= server restart) computes the same remaining time.
    const game2 = new GameService(db, { now: clock.now, rng: seeded(1) });
    const s2 = (await game2.participantState(players[0].id))!;
    expect(s1.session.remainingMs).toBe(235_000);
    expect(s2.session.remainingMs).toBe(235_000);
    expect(s2.session.endsAt).toBe(s1.session.endsAt);
    await game.pause(session.id);
    clock.advance(600_000); // paused time does not count
    expect((await game2.participantState(players[0].id))!.session.remainingMs).toBe(235_000);
    await game.resume(session.id);
    clock.advance(5_000);
    expect((await game2.participantState(players[0].id))!.session.remainingMs).toBe(230_000);
  });

  it('ending early stops scoring and announces a winner', async () => {
    const { game } = makeGame(db);
    const { session } = await setupGame(game, 4);
    const { a, b } = (await findComplementary(db, session.id))!;
    await game.finish(session.id, 'manual');
    expect((await game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id })).kind).toBe('time_up');
    const res = await game.publicResults(session.code);
    expect(res.session.status).toBe('finished');
    expect(res.leaderboard).toHaveLength(4);
  });
});

describe('participants & sessions', () => {
  it('repeated taps / refresh with the same join nonce restore one registration', async () => {
    const { game } = makeGame(db);
    const session = await game.createSession(null, { eventName: 'Restore', durationMinutes: 5 });
    const n = nonce();
    const [j1, j2] = await Promise.all([game.join(session.code, 'Sarah', n), game.join(session.code, 'Sarah', n)]);
    expect(j1.participantId).toBe(j2.participantId);
    expect(j1.token).toBe(j2.token);
    const count = await db.query('SELECT count(*)::int n FROM participants WHERE session_id=$1', [session.id]);
    expect(count.rows[0].n).toBe(1);
    // Token restores the session; a public code is not a credential.
    const auth = await game.authParticipant(j1.token);
    expect(auth?.id).toBe(j1.participantId);
    const code = (await db.query('SELECT code FROM participants WHERE id=$1', [j1.participantId])).rows[0].code;
    expect(await game.authParticipant(code)).toBeNull();
  });

  it('identical display names are distinct players with distinct codes', async () => {
    const { game } = makeGame(db);
    const session = await game.createSession(null, { eventName: 'Twins', durationMinutes: 5 });
    const a = await game.join(session.code, 'Omar', nonce());
    const b = await game.join(session.code, 'Omar', nonce());
    expect(a.participantId).not.toBe(b.participantId);
    const codes = (await db.query('SELECT code FROM participants WHERE session_id=$1', [session.id])).rows.map((r) => r.code);
    expect(new Set(codes).size).toBe(2);
  });

  it('empty names are rejected; names are sanitised', async () => {
    const { game } = makeGame(db);
    const session = await game.createSession(null, { eventName: 'Names', durationMinutes: 5 });
    await expect(game.join(session.code, '   ', nonce())).rejects.toThrow(/enter your name/);
    const j = await game.join(session.code, '  Mona ​  Lisa ', nonce());
    const st = await game.participantState(j.participantId);
    expect(st!.me.name).toBe('Mona Lisa');
  });

  it('late joiners receive a shape immediately (or are refused when late join is off)', async () => {
    const { game } = makeGame(db);
    const { session } = await setupGame(game, 3);
    const late = await game.join(session.code, 'Late Larry', nonce());
    expect((await game.participantState(late.participantId))!.assignment).not.toBeNull();
    const { session: closed } = await setupGame(game, 2, { settings: { allowLateJoin: false } });
    await expect(game.join(closed.code, 'Too Late', nonce())).rejects.toThrow(/late joining is closed/);
  });

  it('multiple game sessions are fully independent', async () => {
    const { game } = makeGame(db);
    const g1 = await setupGame(game, 4);
    const g2 = await setupGame(game, 4);
    const x = (await activeAssignments(db, g1.session.id))[0];
    const other = (await activeAssignments(db, g2.session.id))[0];
    // A code from another session is unknown here.
    const r = await game.submitMatch(x.participant_id, { code: other.code, requestId: reqId() });
    if (x.code !== other.code) expect(r.kind).toBe('not_found');
    await game.pause(g1.session.id);
    const m = (await findComplementary(db, g2.session.id))!;
    expect((await game.submitMatch(m.a.participant_id, { code: m.b.code, requestId: reqId(), assignmentId: m.a.id })).kind).toBe('match');
  });

  it('removed participants lose access and cannot be matched', async () => {
    const { game } = makeGame(db);
    const { session, players } = await setupGame(game, 4);
    const victim = players[1];
    await game.removeParticipant(session.id, victim.id);
    expect(await game.authParticipant(victim.token)).toBeNull();
    await expect(game.join(session.code, victim.name, victim.nonce)).rejects.toThrow(/removed/);
    const code = (await db.query('SELECT code FROM participants WHERE id=$1', [victim.id])).rows[0].code;
    expect((await game.submitMatch(players[0].id, { code, requestId: reqId() })).kind).toBe('not_found');
  });

  it('leaderboard ranking is deterministic: score, then earliest to reach it, then id', async () => {
    const { game, clock } = makeGame(db);
    const { session } = await setupGame(game, 6);
    const m1 = (await findComplementary(db, session.id))!;
    await game.submitMatch(m1.a.participant_id, { code: m1.b.code, requestId: reqId(), assignmentId: m1.a.id });
    clock.advance(1000);
    const m2 = (await findComplementary(db, session.id, new Set([m1.a.participant_id, m1.b.participant_id])))!;
    await game.submitMatch(m2.a.participant_id, { code: m2.b.code, requestId: reqId(), assignmentId: m2.a.id });
    const board = await game.leaderboard(db, session.id);
    expect(board.slice(0, 2).map((b) => b.participantId).sort()).toEqual([m1.a.participant_id, m1.b.participant_id].sort());
    expect(board.slice(2, 4).map((b) => b.participantId).sort()).toEqual([m2.a.participant_id, m2.b.participant_id].sort());
    // Within equal score + time, the stable id decides.
    expect(board[0].participantId < board[1].participantId).toBe(true);
    const again = await game.leaderboard(db, session.id);
    expect(again.map((x) => x.participantId)).toEqual(board.map((x) => x.participantId));
  });

  it('reset returns to the lobby with scores cleared but players kept', async () => {
    const { game } = makeGame(db);
    const { session } = await setupGame(game, 4);
    const m = (await findComplementary(db, session.id))!;
    await game.submitMatch(m.a.participant_id, { code: m.b.code, requestId: reqId(), assignmentId: m.a.id });
    await game.reset(session.id);
    const snap = await game.adminSnapshot(session.id);
    expect(snap.session.status).toBe('lobby');
    expect(snap.stats.totalMatches).toBe(0);
    expect(snap.participants.every((p) => p.score === 0)).toBe(true);
    expect(snap.participants).toHaveLength(4);
  });

  it('CSV export contains the required columns and guards formulas', async () => {
    const { game } = makeGame(db);
    const session = await game.createSession(null, { eventName: 'Export, "Test"', durationMinutes: 5 });
    await game.join(session.code, '=HYPERLINK("x")', nonce());
    await game.join(session.code, 'Ahmed', nonce());
    const { csv, filename } = await game.exportCsv(session.id);
    expect(filename).toMatch(/\.csv$/);
    expect(csv).toContain('Rank,Participant,Score,Successful Matches,Game Session ID,Event Name,Event Date');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"Export, ""Test"""');
  });
});

describe('disconnection & recovery', () => {
  it('players offline too long release their shape; on return they get a new one', async () => {
    const { game, clock } = makeGame(db, new FakeClock(), 7, undefined, { offlineReleaseMs: 60_000, rescueAfterMs: 20_000 });
    const { session, players } = await setupGame(game, 4);
    for (const p of players) await game.setConnected(p.id, true);
    await game.setConnected(players[0].id, false);
    clock.advance(61_000);
    await game.maintainSession(session.id);
    expect((await game.participantState(players[0].id))!.assignment).toBeNull();
    await game.setConnected(players[0].id, true);
    expect((await game.participantState(players[0].id))!.assignment).not.toBeNull();
  });

  it('a player who disconnects right before being matched can still be matched (phone in pocket)', async () => {
    const { game } = makeGame(db);
    const { session } = await setupGame(game, 4);
    const { a, b } = (await findComplementary(db, session.id))!;
    await game.setConnected(b.participant_id, false);
    expect((await game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id })).kind).toBe('match');
    // When b reconnects, their state already shows the point and the new shape.
    await game.setConnected(b.participant_id, true);
    const st = (await game.participantState(b.participant_id))!;
    expect(st.me.score).toBe(1);
    expect(st.assignment!.version).toBe(2);
  });
});

describe('stranded-player rescue (fallback)', () => {
  it('players left without any counterpart are re-dealt so they can match again', async () => {
    const { game, clock, bus } = makeGame(db, new FakeClock(), 11, undefined, { rescueAfterMs: 20_000 });
    const { session, players } = await setupGame(game, 4);
    for (const p of players) await game.setConnected(p.id, true);
    const { a, b } = (await findComplementary(db, session.id))!;
    await game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id });
    // With 4 players the two freshly matched players now wait for the other pair to match.
    const stranded = async () => {
      const act = await activeAssignments(db, session.id);
      return act.filter((x) => !act.some((y) => y.pair_id === x.pair_id && y.side !== x.side)).length;
    };
    expect(await stranded()).toBe(2);
    bus.clear();
    clock.advance(45_000); // > 2 × rescueAfter (they are each other's recent partner)
    await game.maintainSession(session.id);
    expect(await stranded()).toBe(0);
    expect(bus.events.some((e) => e.event === 'notice' && e.payload.kind === 'shuffle')).toBe(true);
  });
});
