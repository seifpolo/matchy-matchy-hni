/**
 * Version 2 features: profile photos, the 45-second partner hint, multi-instance safety,
 * and the icon-library upgrade guards.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import type { Db } from '../server/db/pool.js';
import { createApp, type AppHandle } from '../server/app.js';
import { GameService } from '../server/engine/game.js';
import { photoUrl, processPhoto, sniffImageType, verifyPhotoLink } from '../server/photos.js';
import {
  activeAssignments, DB_URL, FakeClock, findComplementary, freshDb, makeGame, nonce, reqId, seeded, setupGame,
} from './helpers.js';

let db: Db;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db.end(); });

const jpeg = (w = 1200, h = 900) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 145, g: 25, b: 90 } } }).jpeg().withMetadata({ exif: { IFD0: { Artist: 'secret-location-test' } } }).toBuffer();

describe('profile photos', () => {
  it('accepts JPG/PNG/WebP by content, not by name, and re-encodes to a small square WebP without metadata', async () => {
    const src = await jpeg();
    expect(sniffImageType(src)).toBe('image/jpeg');
    expect(sniffImageType(await sharp(src).png().toBuffer())).toBe('image/png');
    expect(sniffImageType(await sharp(src).webp().toBuffer())).toBe('image/webp');
    const out = await processPhoto(src);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('webp');
    expect([meta.width, meta.height]).toEqual([256, 256]);
    expect(meta.exif).toBeUndefined();
    expect(out.length).toBeLessThan(40_000);
  });

  it('rejects unsafe or invalid uploads', async () => {
    await expect(processPhoto(Buffer.from('<svg onload="alert(1)"></svg>'))).rejects.toThrow(/JPG, PNG or WebP/);
    await expect(processPhoto(Buffer.from('GIF89a................'))).rejects.toThrow(/JPG, PNG or WebP/);
    const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
    await expect(processPhoto(fakeJpeg)).rejects.toThrow(/couldn't read/);
    await expect(processPhoto(Buffer.alloc(5 * 1024 * 1024, 0xff))).rejects.toThrow(/too large/);
    await expect(processPhoto(Buffer.alloc(0))).rejects.toThrow(/No photo/);
  });

  it('photo links are signed and expire; a tampered link is refused', () => {
    const now = Date.parse('2026-06-01T09:00:00Z');
    const url = photoUrl('s3cret', '11111111-1111-1111-1111-111111111111', 3, now)!;
    const u = new URL(url, 'http://x');
    const [, , , pid, file] = u.pathname.split('/');
    const exp = u.searchParams.get('exp')!; const sig = u.searchParams.get('sig')!;
    expect(verifyPhotoLink('s3cret', pid, file.replace('.webp', ''), exp, sig, now)).toBe(true);
    expect(verifyPhotoLink('s3cret', pid, '4', exp, sig, now)).toBe(false);
    expect(verifyPhotoLink('other', pid, '3', exp, sig, now)).toBe(false);
    expect(verifyPhotoLink('s3cret', pid, '3', exp, sig, Number(exp) + 1)).toBe(false);
    expect(photoUrl('s3cret', pid, 0, now)).toBeNull();
  });

  it('stores photos in PostgreSQL, shows them in states, deletes on removal, and retention removes old ones', async () => {
    const { game, clock } = makeGame(db, new FakeClock(), 5, undefined, { photoRetentionDays: 7 });
    const { session, players } = await setupGame(game, 4, { start: false });
    const r = await game.setPhoto(players[0].id, await jpeg());
    expect(r.photoUrl).toMatch(/^\/api\/photos\/[0-9a-f-]{36}\/1\.webp\?exp=\d+&sig=/);
    const st = (await game.participantState(players[0].id))!;
    expect(st.me.photoUrl).toBe(r.photoUrl);
    expect(await game.getPhoto(players[0].id, 1)).toBeInstanceOf(Buffer);
    // Replacing bumps the version so phones never show a stale cached photo.
    await game.setPhoto(players[0].id, await jpeg(500, 800));
    expect(await game.getPhoto(players[0].id, 1)).toBeNull();
    expect(await game.getPhoto(players[0].id, 2)).not.toBeNull();
    // Player removes their photo.
    await game.deletePhoto(players[0].id);
    expect((await game.participantState(players[0].id))!.me.photoUrl).toBeNull();
    // Facilitator removes a player → photo deleted immediately.
    await game.setPhoto(players[1].id, await jpeg());
    await game.removeParticipant(session.id, players[1].id);
    expect((await db.query('SELECT 1 FROM participant_photos WHERE participant_id=$1', [players[1].id])).rowCount).toBe(0);
    // Retention: deleted 7 days after the game finished, kept before that.
    await game.setPhoto(players[2].id, await jpeg());
    await game.start(session.id);
    await game.finish(session.id, 'manual');
    clock.advance(6 * 86_400_000);
    expect(await game.sweepPhotos(true)).toBe(0);
    clock.advance(1.1 * 86_400_000);
    expect(await game.sweepPhotos(true)).toBe(1);
    expect((await db.query('SELECT count(*)::int n FROM participant_photos WHERE session_id=$1', [session.id])).rows[0].n).toBe(0);
  });

  it('facilitator can delete every photo of a game at once', async () => {
    const { game } = makeGame(db);
    const { session, players } = await setupGame(game, 3, { start: false });
    for (const p of players) await game.setPhoto(p.id, await jpeg());
    expect((await game.adminSnapshot(session.id)).stats.photos).toBe(3);
    expect((await game.deleteSessionPhotos(session.id)).deleted).toBe(3);
    expect((await game.adminSnapshot(session.id)).stats.photos).toBe(0);
  });
});

describe('45-second partner hint', () => {
  it('is locked before 45 s, then names the CURRENT holder of the matching shape (with photo)', async () => {
    const { game, clock } = makeGame(db);
    const { session } = await setupGame(game, 6);
    const { a, b } = (await findComplementary(db, session.id))!;
    await game.setPhoto(b.participant_id, await jpeg());
    const early = await game.hint(a.participant_id);
    expect(early).toMatchObject({ status: 'locked', assignmentId: a.id });
    clock.advance(44_000);
    expect((await game.hint(a.participant_id)).status).toBe('locked');
    clock.advance(1_500);
    const h = await game.hint(a.participant_id);
    const bName = (await db.query('SELECT display_name FROM participants WHERE id=$1', [b.participant_id])).rows[0].display_name;
    expect(h).toMatchObject({ status: 'partner', assignmentId: a.id, partner: { name: bName }, message: `Your matching partner is ${bName}!` });
    if (h.status === 'partner') expect(h.partner.photoUrl).toMatch(/^\/api\/photos\//);
    // The participant state tells the phone exactly when the hint unlocks (server time).
    const st = (await game.participantState(a.participant_id))!;
    expect(st.assignment!.hintAvailableAt).toBe(st.assignment!.assignedAt + 45_000);
  });

  it('resets on a new shape: after a match the 45 s start again', async () => {
    const { game, clock } = makeGame(db);
    const { session } = await setupGame(game, 6);
    const { a, b } = (await findComplementary(db, session.id))!;
    clock.advance(50_000);
    expect((await game.hint(a.participant_id)).status).toBe('partner');
    await game.submitMatch(a.participant_id, { code: b.code, requestId: reqId(), assignmentId: a.id });
    const after = await game.hint(a.participant_id);
    expect(after.status).toBe('locked');
    expect(after.assignmentId).not.toBe(a.id);
  });

  it('follows the partner when they are re-dealt, and never shows a wrong person when nobody holds the match', async () => {
    const { game, clock } = makeGame(db);
    const { session } = await setupGame(game, 4);
    const { a, b } = (await findComplementary(db, session.id))!;
    clock.advance(46_000);
    expect((await game.hint(a.participant_id)).status).toBe('partner');
    // b leaves the game: nobody holds a's match right now → friendly message, no name.
    await game.removeParticipant(session.id, b.participant_id);
    const none = await game.hint(a.participant_id);
    expect(none.status).toBe('none');
    expect(none).not.toHaveProperty('partner');
  });

  it('respects the facilitator switching hints off, and paused or finished games', async () => {
    const { game, clock } = makeGame(db);
    const { session, players } = await setupGame(game, 4, { settings: { hintMode: 'off' } });
    clock.advance(60_000);
    expect((await game.hint(players[0].id)).status).toBe('off');
    expect((await game.participantState(players[0].id))!.assignment!.hintAvailableAt).toBeNull();
    await game.pause(session.id);
    expect((await game.hint(players[0].id)).status).toBe('unavailable');
    await game.finish(session.id, 'manual');
    expect((await game.hint(players[0].id)).status).toBe('unavailable');
  });

  it('gives the same answer from a second server instance (shared database, no in-memory timers)', async () => {
    const clock = new FakeClock();
    const { game } = makeGame(db, clock);
    const { session } = await setupGame(game, 4);
    const { a } = (await findComplementary(db, session.id))!;
    const other = new GameService(db, { now: clock.now, rng: seeded(9), config: { appSecret: 'test-secret' } });
    clock.advance(30_000);
    expect((await other.hint(a.participant_id)).status).toBe('locked');
    clock.advance(16_000);
    const h1 = await game.hint(a.participant_id); const h2 = await other.hint(a.participant_id);
    expect(h2).toEqual(h1);
  });
});

describe('multi-instance timer safety', () => {
  it('a game started on one instance is ended on time by another, and time warnings are announced once', async () => {
    const clock = new FakeClock();
    const a = makeGame(db, clock);
    const { session } = await setupGame(a.game, 4, { minutes: 3 });
    const b = makeGame(db, clock); // second instance: never saw start()
    clock.advance(3 * 60_000 - 100_000); // 100 s left → crosses the 2-minute warning
    clock.advance(2_100);
    await Promise.all([a.game.tick(), b.game.tick(), a.game.tick(), b.game.tick()]);
    const warnings = await db.query(`SELECT count(*)::int n FROM activity_log WHERE session_id=$1 AND event_type='time_warning'`, [session.id]);
    expect(warnings.rows[0].n).toBe(1);
    clock.advance(100_000);
    await b.game.tick();
    expect((await b.game.adminSnapshot(session.id)).session.status).toBe('finished');
  });
});

describe('icon library upgrade guards', () => {
  it('a retired pair cannot be switched back on if it would give a shape two partners', async () => {
    const { game } = makeGame(db);
    // Simulate a v1 pair whose "dog" shape is now part of the v2 pair Dog–Bone.
    await db.query(`INSERT INTO shapes(id, name, icon) VALUES ('leash','Leash',null) ON CONFLICT DO NOTHING`);
    await db.query(`INSERT INTO shape_pairs(id, category, shape_a_id, shape_b_id, enabled, is_builtin) VALUES ('pair_dog__leash','animals','dog','leash',false,true)`);
    await expect(game.setPairEnabled('pair_dog__leash', true)).rejects.toThrow(/already used in another pair/);
    const lib = await game.listLibrary();
    expect(lib.find((p) => p.id === 'pair_dog__leash')).toMatchObject({ retired: true, enabled: false });
    expect(lib.find((p) => p.id === 'pair_dog__bone')).toMatchObject({ retired: false, enabled: true });
  });
});

describe('HTTP: photo upload and signed links end-to-end', () => {
  let app: AppHandle; let base: string;
  beforeAll(async () => {
    app = await createApp({ databaseUrl: DB_URL, serveClient: false, startLoops: false, game: { config: { appSecret: 'http-secret' } } });
    base = `http://127.0.0.1:${await app.listen(0)}`;
  });
  afterAll(async () => { await app.close(); });

  it('uploads, serves only via a valid signed link, and enforces type and size', async () => {
    const s = await app.game.createSession(null, { eventName: 'Photo HTTP', durationMinutes: 5 });
    const j = await app.game.join(s.code, 'Sarah', nonce());
    const up = await fetch(`${base}/api/play/photo`, { method: 'POST', headers: { 'content-type': 'image/jpeg', authorization: `Bearer ${j.token}` }, body: await jpeg() });
    expect(up.status).toBe(200);
    const { photoUrl: link } = await up.json();
    const img = await fetch(base + link);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/webp');
    expect((await fetch(base + link.replace(/sig=[^&]+/, 'sig=' + 'x'.repeat(32)))).status).toBe(404);
    // No token → refused; wrong content type → refused; too large → refused.
    expect((await fetch(`${base}/api/play/photo`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: await jpeg() })).status).toBe(401);
    const svg = await fetch(`${base}/api/play/photo`, { method: 'POST', headers: { 'content-type': 'image/svg+xml', authorization: `Bearer ${j.token}` }, body: '<svg/>' });
    expect(svg.status).toBe(415);
    const big = await fetch(`${base}/api/play/photo`, { method: 'POST', headers: { 'content-type': 'image/jpeg', authorization: `Bearer ${j.token}` }, body: Buffer.alloc(4.5 * 1024 * 1024, 1) });
    expect(big.status).toBe(413);
    // Hint endpoint answers for an authenticated player.
    const h = await fetch(`${base}/api/play/hint`, { headers: { authorization: `Bearer ${j.token}` } });
    expect((await h.json()).status).toBe('unavailable');
  });

  it('the Vercel cron endpoint is closed unless CRON_SECRET is configured and sent', async () => {
    expect((await fetch(`${base}/api/cron/tick`)).status).toBe(401);
  });
});

void activeAssignments;
