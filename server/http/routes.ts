import express, { type NextFunction, type Request, type Response } from 'express';
import { parseCookies as parseCookie, serializeCookie } from '../security/cookies.js';
import { z } from 'zod';
import type { GameService } from '../engine/game.js';
import { GameError } from '../engine/types.js';
import { ADMIN_COOKIE, type AdminAuth } from '../security/auth.js';
import { RateLimiter } from '../security/rateLimit.js';
import { CATEGORIES, RETIRED_CATEGORIES } from '../shapes/library.js';
import { ACCEPTED_TYPES, MAX_UPLOAD_BYTES, verifyPhotoLink } from '../photos.js';

type Handler = (req: Request, res: Response) => Promise<unknown>;
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).then((out) => { if (!res.headersSent) res.json(out ?? { ok: true }); }).catch(next);
};

const settingsSchema = z.object({
  maxParticipants: z.number().int().min(2).max(2000).nullable().optional(),
  categories: z.array(z.string()).max(20).optional(),
  allowLateJoin: z.boolean().optional(),
  leaderboardVisible: z.boolean().optional(),
  hintMode: z.enum(['off', 'after_delay', 'always']).optional(),
});
const createSchema = z.object({
  eventName: z.string().max(80),
  durationMinutes: z.number().min(0.5).max(240),
  settings: settingsSchema.optional(),
});
const patchSchema = z.object({
  eventName: z.string().max(80).optional(),
  durationMinutes: z.number().min(0.5).max(240).optional(),
  settings: settingsSchema.optional(),
});
const pairSchema = z.object({
  category: z.string(),
  a: z.object({ name: z.string().min(1).max(40), icon: z.string().max(40).nullable().optional() }),
  b: z.object({ name: z.string().min(1).max(40), icon: z.string().max(40).nullable().optional() }),
});

export function buildApi(game: GameService, auth: AdminAuth, opts: { secureCookies: boolean; cronSecret?: string }) {
  const api = express.Router();
  api.use(express.json({ limit: '32kb' }));

  const ipLimiter = new RateLimiter(600, 10);      // generic per-IP ceiling
  const joinLimiter = new RateLimiter(80, 2);      // event Wi-Fi: many phones share one public IP
  const loginLimiter = new RateLimiter(8, 1 / 30);

  api.use((req, res, next) => {
    // Signed photo links are cheap and a whole venue may share one IP: they skip the per-IP ceiling.
    if (req.method === 'GET' && req.path.startsWith('/photos/')) return next();
    const r = ipLimiter.take(req.ip ?? 'x');
    if (!r.ok) return res.status(429).json({ error: 'rate_limited', message: 'Too many requests.' });
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const bearer = (req: Request) => {
    const h = req.headers.authorization;
    return h?.startsWith('Bearer ') ? h.slice(7) : undefined;
  };
  const participant = async (req: Request) => {
    const p = await game.authParticipant(bearer(req));
    if (!p) throw new GameError('unauthorized', 'Your game session has expired. Please rejoin.', 401);
    return p;
  };
  const adminToken = (req: Request) => parseCookie(req.headers.cookie ?? '')[ADMIN_COOKIE];
  const requireAdmin = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const a = await auth.verify(adminToken(req));
      if (!a) return res.status(401).json({ error: 'unauthorized', message: 'Please sign in.' });
      // CSRF: state-changing admin requests must carry a custom header (cannot be sent cross-site without CORS).
      if (req.method !== 'GET' && req.headers['x-matchy'] !== '1') return res.status(403).json({ error: 'csrf', message: 'Missing request header.' });
      (req as any).admin = a;
      next();
    } catch (e) { next(e); }
  };

  // ---------------- public / participant
  api.get('/health', wrap(async () => ({ ok: true, time: Date.now() })));
  api.get('/categories', wrap(async () => CATEGORIES));
  api.get('/sessions/:code', wrap(async (req) => game.publicInfo(String(req.params.code))));
  api.get('/sessions/:code/results', wrap(async (req) => game.publicResults(String(req.params.code))));

  api.post('/sessions/:code/join', wrap(async (req, res) => {
    const r = joinLimiter.take(req.ip ?? 'x');
    if (!r.ok) { res.status(429).json({ error: 'rate_limited', message: 'Lots of people joining at once — try again in a second.' }); return; }
    const body = z.object({ name: z.string().max(200), nonce: z.string().max(200) }).parse(req.body);
    return game.join(String(req.params.code), body.name, body.nonce);
  }));

  api.get('/play/state', wrap(async (req) => {
    const p = await participant(req);
    const st = await game.participantState(p.id);
    if (!st) throw new GameError('unauthorized', 'Your game session has expired. Please rejoin.', 401);
    return st;
  }));

  api.post('/play/match', wrap(async (req) => {
    const p = await participant(req);
    const body = z.object({ code: z.string().max(40), requestId: z.string().max(80), assignmentId: z.string().max(80).optional() }).parse(req.body);
    return game.submitMatch(p.id, body);
  }));

  api.get('/play/hint', wrap(async (req) => game.hint((await participant(req)).id)));

  // ---------------- profile photos (optional)
  // Upload = the raw image bytes (the phone has already shrunk it). Checked, re-encoded and stored by the server.
  const photoLimiter = new RateLimiter(10, 1 / 30);
  api.post('/play/photo',
    express.raw({ type: [...ACCEPTED_TYPES], limit: MAX_UPLOAD_BYTES }),
    wrap(async (req, res) => {
      const p = await participant(req);
      if (!photoLimiter.take(p.id).ok) { res.status(429).json({ error: 'rate_limited', message: 'Too many photo changes. Try again in a minute.' }); return; }
      if (!Buffer.isBuffer(req.body)) throw new GameError('photo_type', 'Please use a JPG, PNG or WebP photo.', 415);
      return game.setPhoto(p.id, req.body);
    }));
  api.delete('/play/photo', wrap(async (req) => { await game.deletePhoto((await participant(req)).id); }));
  // Signed, expiring links only (see server/photos.ts). No name or code is exposed by the link.
  api.get('/photos/:pid/:file', async (req, res, next) => {
    try {
      const pid = String(req.params.pid);
      const version = String(req.params.file).replace(/\.webp$/, '');
      const ok = /^[0-9a-f-]{36}$/i.test(pid) && verifyPhotoLink(game.cfg.appSecret, pid, version, String(req.query.exp ?? ''), String(req.query.sig ?? ''), game.now());
      if (!ok) { res.status(404).end(); return; }
      const img = await game.getPhoto(pid, Number(version));
      if (!img) { res.status(404).end(); return; }
      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.send(img);
    } catch (e) { next(e); }
  });

  // ---------------- scheduled safety net (Vercel Cron Jobs, Pro plan). Not needed on Railway.
  api.get('/cron/tick', wrap(async (req, res) => {
    if (!opts.cronSecret || req.headers.authorization !== `Bearer ${opts.cronSecret}`) { res.status(401).json({ error: 'unauthorized' }); return; }
    await game.tick();
    await game.maintenance();
    return { ok: true };
  }));

  // ---------------- admin auth
  api.post('/admin/login', wrap(async (req, res) => {
    const r = loginLimiter.take(req.ip ?? 'x');
    if (!r.ok) { res.status(429).json({ error: 'rate_limited', message: 'Too many sign-in attempts. Wait a minute.' }); return; }
    const body = z.object({ email: z.string().max(200), password: z.string().max(200) }).parse(req.body);
    const out = await auth.login(body.email, body.password);
    if (!out) { res.status(401).json({ error: 'invalid_login', message: 'Incorrect email or password.' }); return; }
    loginLimiter.reset(req.ip ?? 'x');
    res.setHeader('Set-Cookie', serializeCookie(ADMIN_COOKIE, out.token, {
      httpOnly: true, sameSite: 'lax', secure: opts.secureCookies, path: '/', expires: out.expiresAt,
    }));
    return { ok: true };
  }));
  api.post('/admin/logout', wrap(async (req, res) => {
    await auth.logout(adminToken(req));
    res.setHeader('Set-Cookie', serializeCookie(ADMIN_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: opts.secureCookies, path: '/', maxAge: 0 }));
    return { ok: true };
  }));
  api.get('/admin/me', requireAdmin, wrap(async (req) => (req as any).admin));

  // ---------------- admin game control
  api.get('/admin/sessions', requireAdmin, wrap(async () => game.listSessions()));
  api.post('/admin/sessions', requireAdmin, wrap(async (req) => {
    const body = createSchema.parse(req.body);
    return game.createSession((req as any).admin.adminId, body);
  }));
  api.get('/admin/sessions/:id', requireAdmin, wrap(async (req) => game.adminSnapshot(uuid(req.params.id))));
  api.patch('/admin/sessions/:id', requireAdmin, wrap(async (req) => { await game.updateLobbySettings(uuid(req.params.id), patchSchema.parse(req.body)); }));
  api.delete('/admin/sessions/:id', requireAdmin, wrap(async (req) => { await game.deleteSession(uuid(req.params.id)); }));
  for (const action of ['start', 'pause', 'resume', 'end', 'reset'] as const) {
    api.post(`/admin/sessions/:id/${action}`, requireAdmin, wrap(async (req) => {
      const id = uuid(req.params.id);
      if (action === 'end') await game.finish(id, 'manual');
      else await game[action](id);
      return game.adminSnapshot(id);
    }));
  }
  api.post('/admin/sessions/:id/photos/delete', requireAdmin, wrap(async (req) => game.deleteSessionPhotos(uuid(req.params.id))));
  api.post('/admin/sessions/:id/participants/:pid/remove', requireAdmin, wrap(async (req) => {
    await game.removeParticipant(uuid(req.params.id), uuid(req.params.pid));
  }));
  api.get('/admin/sessions/:id/export.csv', requireAdmin, async (req, res, next) => {
    try {
      const { filename, csv } = await game.exportCsv(uuid(req.params.id));
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csv);
    } catch (e) { next(e); }
  });

  // ---------------- shape library
  api.get('/admin/shapes', requireAdmin, wrap(async () => ({ categories: CATEGORIES, retiredCategories: RETIRED_CATEGORIES, pairs: await game.listLibrary() })));
  api.post('/admin/shapes', requireAdmin, wrap(async (req) => game.createPair(pairSchema.parse(req.body))));
  api.patch('/admin/shapes/:id', requireAdmin, wrap(async (req) => {
    const body = z.object({ enabled: z.boolean() }).parse(req.body);
    await game.setPairEnabled(String(req.params.id), body.enabled);
  }));
  api.delete('/admin/shapes/:id', requireAdmin, wrap(async (req) => { await game.deletePair(String(req.params.id)); }));

  api.use((_req, res) => res.status(404).json({ error: 'not_found', message: 'Not found.' }));

  // ---------------- errors (never leak internals)
  api.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof GameError) return res.status(err.status).json({ error: err.code, message: err.message });
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'bad_request', message: 'Invalid request.', issues: err.issues.map((i) => i.path.join('.')) });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'bad_request', message: 'Invalid JSON.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'too_large', message: 'That file is too large. Please use a photo under 4 MB.' });
    console.error('[api]', err);
    res.status(500).json({ error: 'server_error', message: 'Something went wrong on our side — no points were changed. Please try again.' });
  });
  return api;
}

function uuid(v: unknown): string {
  const s = String(v);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) throw new GameError('not_found', 'Not found.', 404);
  return s;
}
