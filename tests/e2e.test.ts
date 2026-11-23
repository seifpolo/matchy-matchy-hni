import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createApp, type AppHandle } from '../server/app.js';
import { DB_URL, FakeClock, freshDb, nonce, reqId } from './helpers.js';

let app: AppHandle;
let base: string;
const clock = new FakeClock();

beforeAll(async () => {
  (await freshDb()).end();
  app = await createApp({
    databaseUrl: DB_URL, serveClient: false, startLoops: false,
    game: { now: clock.now, config: { adminEmail: 'host@example.com', adminPassword: 'super-secret-pw', appSecret: 'e2e-secret' } },
  });
  base = `http://127.0.0.1:${await app.listen(0)}`;
});
afterAll(async () => { await app.close(); });

async function api(path: string, opts: { method?: string; body?: unknown; token?: string; cookie?: string } = {}) {
  const res = await fetch(base + path, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers: {
      'content-type': 'application/json', 'x-matchy': '1',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.cookie ? { cookie: opts.cookie } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: any; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, headers: res.headers };
}

function waitFor<T = any>(s: Socket, event: string, pred: (p: T) => boolean = () => true, ms = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { s.off(event, h); reject(new Error(`timeout waiting for ${event}`)); }, ms);
    const h = (p: T) => { if (pred(p)) { clearTimeout(t); s.off(event, h); resolve(p); } };
    s.on(event, h);
  });
}

describe('end-to-end journey', () => {
  it('admin creates → players join → start → match → both score → rotate → timer ends → winner → CSV', async () => {
    // Admin routes are protected.
    expect((await api('/api/admin/sessions')).status).toBe(401);
    const bad = await api('/api/admin/login', { body: { email: 'host@example.com', password: 'nope' } });
    expect(bad.status).toBe(401);
    const login = await api('/api/admin/login', { body: { email: 'host@example.com', password: 'super-secret-pw' } });
    expect(login.status).toBe(200);
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    // CSRF header is required for admin mutations.
    const noHeader = await fetch(base + '/api/admin/sessions', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' });
    expect(noHeader.status).toBe(403);

    const created = await api('/api/admin/sessions', { cookie, body: { eventName: 'Company Team Building', durationMinutes: 10, settings: { leaderboardVisible: true } } });
    expect(created.status).toBe(200);
    const { id: sessionId, code } = created.json;

    // Admin live socket.
    const adminSock = ioClient(base, { extraHeaders: { cookie }, auth: { adminSessionId: sessionId }, transports: ['websocket'] });
    await waitFor(adminSock, 'admin:state');

    // 20 participants join on their "phones".
    const phones: { name: string; token: string; sock: Socket; state: any }[] = [];
    for (let i = 0; i < 20; i++) {
      const name = i === 0 ? 'Sarah' : i === 1 ? 'Ahmed' : `Guest ${i}`;
      const j = await api(`/api/sessions/${code.toLowerCase()}/join`, { body: { name, nonce: nonce() } });
      expect(j.status).toBe(200);
      const sock = ioClient(base, { auth: { participantToken: j.json.token }, transports: ['websocket'] });
      const phone = { name, token: j.json.token, sock, state: null as any };
      sock.on('state', (st) => { phone.state = st; });
      await waitFor(sock, 'state');
      phones.push(phone);
    }
    expect(phones[19].state.session.status).toBe('lobby');
    expect(phones[19].state.assignment).toBeNull();
    // Matching before start is rejected.
    expect((await api('/api/play/match', { token: phones[0].token, body: { code: 'ABCDE', requestId: reqId() } })).json.kind).toBe('not_started');

    // Admin starts the game: every phone receives a shape.
    const started = await api(`/api/admin/sessions/${sessionId}/start`, { cookie, body: {} });
    expect(started.json.session.status).toBe('running');
    await Promise.all(phones.map((p) => p.state?.assignment ? null : waitFor(p.sock, 'state', (s: any) => !!s.assignment)));
    expect(phones.every((p) => p.state.assignment && p.state.session.status === 'running')).toBe(true);

    // Find two phones with complementary shapes (via the DB, as a facilitator would see).
    const act = (await app.db.query(`SELECT a.participant_id, a.pair_id, a.side, a.id FROM shape_assignments a WHERE a.session_id=$1 AND a.status='active'`, [sessionId])).rows;
    const byPid = new Map(act.map((a) => [a.participant_id, a]));
    let A: typeof phones[0] | undefined, B: typeof phones[0] | undefined;
    for (const p of phones) for (const q of phones) {
      const x = byPid.get(p.state.me.id); const y = byPid.get(q.state.me.id);
      if (!A && p !== q && x.pair_id === y.pair_id && x.side !== y.side) { A = p; B = q; }
    }
    expect(A && B).toBeTruthy();
    const oldA = A!.state.assignment.id; const oldB = B!.state.assignment.id;

    // A types B's code ONCE. B gets the celebration and a new shape without typing anything.
    const bCelebrates = waitFor(B!.sock, 'match');
    const bNewState = waitFor(B!.sock, 'state', (s: any) => s.me.score === 1);
    const aNewState = waitFor(A!.sock, 'state', (s: any) => s.me.score === 1);
    const adminSees = waitFor(adminSock, 'admin:state', (s: any) => s.stats.totalMatches === 1);
    const r = await api('/api/play/match', { token: A!.token, body: { code: B!.state.me.code.toLowerCase(), requestId: reqId(), assignmentId: oldA } });
    expect(r.json).toMatchObject({ ok: true, kind: 'match', points: 1, score: 1, partnerName: B!.name });
    expect((await bCelebrates)).toMatchObject({ partnerName: A!.name, points: 1, score: 1 });
    const [sb, sa, adm] = await Promise.all([bNewState, aNewState, adminSees]);
    expect(sb.assignment.id).not.toBe(oldB);
    expect(sa.assignment.id).not.toBe(oldA);
    expect(adm.leaderboard.slice(0, 2).map((x: any) => x.score)).toEqual([1, 1]);
    expect(adm.activity.some((x: any) => x.type === 'match')).toBe(true);

    // A refreshes the page: a brand-new socket with the same stored token restores everything.
    A!.sock.disconnect();
    const again = ioClient(base, { auth: { participantToken: A!.token }, transports: ['websocket'] });
    const restored = await waitFor(again, 'state');
    expect(restored.me.score).toBe(1);
    expect(restored.assignment.id).toBe(sa.assignment.id);
    expect(restored.session.endsAt).toBe(sa.session.endsAt);
    A!.sock = again;

    // A forged/unknown token is refused; a matching code is NOT a credential.
    expect((await api('/api/play/state', { token: A!.state.me.code })).status).toBe(401);

    // Time runs out: the server ends the game on its own.
    clock.advance(10 * 60_000);
    const finished = Promise.all(phones.map((p) => waitFor(p.sock, 'state', (s: any) => s.session.status === 'finished')));
    await app.game.tick();
    const finals = await finished;
    expect(finals.every((s) => s.assignment === null)).toBe(true);
    const late = await api('/api/play/match', { token: phones[2].token, body: { code: phones[3].state.me.code, requestId: reqId() } });
    expect(late.json.kind).toBe('time_up');

    const results = await api(`/api/sessions/${code}/results`);
    expect(results.json.session.status).toBe('finished');
    expect(results.json.leaderboard).toHaveLength(20);
    expect(results.json.leaderboard[0].score).toBe(1);
    expect([A!.name, B!.name]).toContain(results.json.leaderboard[0].name);

    const csv = await fetch(`${base}/api/admin/sessions/${sessionId}/export.csv`, { headers: { cookie } });
    expect(csv.headers.get('content-type')).toMatch(/text\/csv/);
    const text = await csv.text();
    expect(text.split('\r\n').filter(Boolean)).toHaveLength(21);
    expect(text).toContain('Company Team Building');

    for (const p of phones) p.sock.disconnect();
    adminSock.disconnect();
  });

  it('participants cannot call admin endpoints, and unknown sessions 404', async () => {
    const j = await api('/api/sessions/ZZZZZZ');
    expect(j.status).toBe(404);
    expect((await api('/api/admin/sessions', { token: 'whatever' })).status).toBe(401);
  });
});
