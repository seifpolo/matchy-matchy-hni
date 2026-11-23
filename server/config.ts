import { randomBytes } from 'node:crypto';

function num(v: string | undefined, d: number): number {
  const n = Number(v);
  return Number.isFinite(n) && v !== '' && v !== undefined ? n : d;
}

const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.APP_SECRET) {
  throw new Error('APP_SECRET must be set in production (32+ random characters).');
}

export const config = {
  isProd,
  port: num(process.env.PORT, 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://postgres@localhost:5432/matchy',
  /** Used to derive participant session tokens (HMAC). Rotating it logs every participant out. */
  appSecret: process.env.APP_SECRET ?? randomBytes(32).toString('hex'),
  /** Public base URL used in join links / QR codes, e.g. https://matchy.example.com */
  publicUrl: process.env.PUBLIC_URL ?? '',
  trustProxy: process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1',
  adminEmail: process.env.ADMIN_EMAIL ?? '',
  adminPassword: process.env.ADMIN_PASSWORD ?? '',
  /** A disconnected player keeps their shape this long before it is released. */
  offlineReleaseMs: num(process.env.OFFLINE_RELEASE_MS, 120_000),
  /** Players stranded without a counterpart this long may be re-shuffled. */
  rescueAfterMs: num(process.env.RESCUE_AFTER_MS, 20_000),
  /** Hint ("you are looking for …") unlocks after holding a shape this long (hintMode=after_delay). */
  hintDelayMs: num(process.env.HINT_DELAY_MS, 45_000),
  tickMs: num(process.env.TICK_MS, 250),
  maintenanceMs: num(process.env.MAINTENANCE_MS, 3_000),
};
