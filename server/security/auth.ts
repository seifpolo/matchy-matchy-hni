import { randomBytes } from 'node:crypto';
import type { Db } from '../db/pool.js';
import { hashPassword, sha256, verifyPassword } from './codes.js';

export const ADMIN_COOKIE = 'mm_admin';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export class AdminAuth {
  constructor(private db: Db) {}

  /** Create the first admin from env vars if no admin exists yet. */
  async bootstrap(email: string, password: string) {
    if (!email || !password) return false;
    const n = await this.db.query('SELECT count(*)::int n FROM admins');
    if (n.rows[0].n > 0) return false;
    await this.createAdmin(email, password);
    return true;
  }

  async createAdmin(email: string, password: string) {
    if (password.length < 8) throw new Error('Admin password must be at least 8 characters.');
    await this.db.query('INSERT INTO admins(email, password_hash) VALUES ($1,$2) ON CONFLICT (email) DO UPDATE SET password_hash=EXCLUDED.password_hash',
      [email.trim().toLowerCase(), await hashPassword(password)]);
  }

  async login(email: string, password: string): Promise<{ token: string; adminId: string; expiresAt: Date } | null> {
    const r = await this.db.query('SELECT id, password_hash FROM admins WHERE email=$1', [String(email).trim().toLowerCase()]);
    const row = r.rows[0];
    // Always run a hash to keep timing similar for unknown emails.
    const ok = row ? await verifyPassword(String(password), row.password_hash) : (await verifyPassword(String(password), 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAA'), false);
    if (!row || !ok) return null;
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await this.db.query('INSERT INTO admin_sessions(admin_id, token_hash, expires_at) VALUES ($1,$2,$3)', [row.id, sha256(token), expiresAt]);
    await this.db.query('DELETE FROM admin_sessions WHERE expires_at < now()');
    return { token, adminId: row.id, expiresAt };
  }

  async verify(token: string | undefined): Promise<{ adminId: string; email: string } | null> {
    if (!token || token.length > 200) return null;
    const r = await this.db.query(
      `SELECT a.id, a.email FROM admin_sessions s JOIN admins a ON a.id = s.admin_id
        WHERE s.token_hash=$1 AND s.expires_at > now()`, [sha256(token)]);
    return r.rows[0] ? { adminId: r.rows[0].id, email: r.rows[0].email } : null;
  }

  async logout(token: string | undefined) {
    if (token) await this.db.query('DELETE FROM admin_sessions WHERE token_hash=$1', [sha256(token)]);
  }
}
