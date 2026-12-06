/**
 * Vercel Function entry point — used ONLY by Vercel. Railway ignores this file and keeps
 * starting the game with `npm start` exactly as before.
 *
 * Vercel serves the built website (dist/) from its CDN and sends /api/* and /socket.io/*
 * here (see vercel.json). The compiled server is produced by `npm run build`.
 * Read README-UPDATE.md ("Vercel") before deploying: REDIS_URL is required there.
 */
import { createApp } from '../dist-server/server/app.js';

const app = await createApp({ serveClient: false });

export default app.http;
