import express from 'express';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config as defaultConfig } from './config.js';
import { createPool, type Db } from './db/pool.js';
import { migrate, seedShapes } from './db/migrate.js';
import { GameService, type GameOptions } from './engine/game.js';
import { AdminAuth } from './security/auth.js';
import { buildApi } from './http/routes.js';
import { RealtimeHub } from './realtime/hub.js';

export interface AppHandle {
  http: Server; db: Db; game: GameService; auth: AdminAuth; hub: RealtimeHub;
  listen(port?: number): Promise<number>;
  close(): Promise<void>;
}

export async function createApp(opts: { databaseUrl?: string; game?: GameOptions; serveClient?: boolean; startLoops?: boolean } = {}): Promise<AppHandle> {
  const cfg = { ...defaultConfig, ...(opts.game?.config ?? {}) };
  const db = createPool(opts.databaseUrl ?? cfg.databaseUrl);
  await migrate(db);
  await seedShapes(db);

  const game = new GameService(db, opts.game);
  const auth = new AdminAuth(db);
  if (await auth.bootstrap(cfg.adminEmail, cfg.adminPassword)) console.log(`[admin] created facilitator account ${cfg.adminEmail}`);

  const app = express();
  app.disable('x-powered-by');
  if (cfg.trustProxy) app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });
  app.use('/api', buildApi(game, auth, { secureCookies: cfg.isProd, cronSecret: cfg.cronSecret }));

  if (opts.serveClient !== false) {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const dist = [path.resolve(here, '../dist'), path.resolve(here, '../../dist')].find((d) => existsSync(path.join(d, 'index.html')));
    if (dist) {
      app.use(express.static(dist, { index: false, maxAge: '1h', setHeaders: (res, file) => {
        if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } }));
      app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
    }
  }

  const http = createServer(app);
  const hub = new RealtimeHub(http, game, auth);
  if (cfg.redisUrl) {
    await hub.useRedis(cfg.redisUrl);
    console.log('[realtime] Redis adapter enabled (multi-instance mode)');
  }
  game.bus = hub;
  await game.loadTimers();

  const loops: NodeJS.Timeout[] = [];
  if (opts.startLoops !== false) {
    let ticking = false;
    loops.push(setInterval(() => {
      if (ticking) return; ticking = true;
      game.tick().catch((e) => console.error('[tick]', e)).finally(() => { ticking = false; });
    }, cfg.tickMs));
    let maint = false;
    loops.push(setInterval(() => {
      if (maint) return; maint = true;
      game.maintenance().catch((e) => console.error('[maint]', e)).finally(() => { maint = false; });
    }, cfg.maintenanceMs));
  }

  return {
    http, db, game, auth, hub,
    listen: (port = cfg.port) => new Promise((resolve) => http.listen(port, () => resolve((http.address() as any).port))),
    close: async () => {
      loops.forEach(clearInterval);
      hub.close();
      await new Promise<void>((r) => http.close(() => r()));
      await db.end();
    },
  };
}
