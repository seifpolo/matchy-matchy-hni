import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { parseCookies as parseCookie } from '../security/cookies.js';
import type { GameService } from '../engine/game.js';
import type { Broadcaster, ParticipantState } from '../engine/types.js';
import { ADMIN_COOKIE, type AdminAuth } from '../security/auth.js';

const room = { p: (id: string) => `p:${id}`, s: (id: string) => `s:${id}`, a: (id: string) => `a:${id}` };

/**
 * Socket.IO fan-out. All mutations go through HTTP; sockets only push server state.
 * On every (re)connect the client immediately receives its full authoritative state,
 * so refreshes, dropped Wi-Fi and multiple tabs all converge on the same view.
 */
export class RealtimeHub implements Broadcaster {
  io: Server;
  private adminTimers = new Map<string, NodeJS.Timeout>();
  private conns = new Map<string, number>();
  /** True when sockets are spread over several server instances (Redis adapter attached). */
  multiInstance = false;
  private redisClients: { quit(): Promise<unknown> }[] = [];

  constructor(http: HttpServer, private game: GameService, private auth: AdminAuth) {
    this.io = new Server(http, {
      path: '/socket.io',
      serveClient: false,
      pingInterval: 10_000,
      pingTimeout: 8_000,
      connectionStateRecovery: { maxDisconnectionDuration: 60_000 },
    });
    this.io.on('connection', (socket) => this.onConnection(socket).catch((e) => {
      console.error('[socket]', e.message);
      socket.disconnect(true);
    }));
  }

  /**
   * Share real-time messages between server instances through Redis (needed on Vercel, where
   * phones of the same game may be connected to different instances). Not used on Railway.
   */
  async useRedis(url: string) {
    const [{ createClient }, { createAdapter }] = await Promise.all([import('redis'), import('@socket.io/redis-adapter')]);
    const pub = createClient({ url });
    const sub = pub.duplicate();
    pub.on('error', (e) => console.error('[redis]', e.message));
    sub.on('error', (e) => console.error('[redis]', e.message));
    await Promise.all([pub.connect(), sub.connect()]);
    this.io.adapter(createAdapter(pub, sub));
    this.redisClients = [pub, sub];
    this.multiInstance = true;
  }

  private async onConnection(socket: Socket) {
    const authData = socket.handshake.auth ?? {};
    if (typeof authData.participantToken === 'string') {
      const p = await this.game.authParticipant(authData.participantToken);
      if (!p) { socket.emit('auth_error', { message: 'Your game session has expired. Please rejoin.' }); socket.disconnect(true); return; }
      socket.data.pid = p.id;
      socket.join([room.p(p.id), room.s(p.sessionId)]);
      this.conns.set(p.id, (this.conns.get(p.id) ?? 0) + 1);
      await this.game.setConnected(p.id, true);
      const st = await this.game.participantState(p.id);
      if (st) socket.emit('state', st);
      socket.on('state:request', async () => {
        const s = await this.game.participantState(p.id).catch(() => null);
        if (s) socket.emit('state', s);
      });
      socket.on('disconnect', async () => {
        const n = (this.conns.get(p.id) ?? 1) - 1;
        if (n > 0) { this.conns.set(p.id, n); return; }
        this.conns.delete(p.id);
        if (this.multiInstance) {
          // The same phone (another tab) may still be connected to a different instance.
          const still = await this.io.in(room.p(p.id)).fetchSockets().catch(() => []);
          if (still.length) return;
        }
        this.game.setConnected(p.id, false).catch(() => {});
      });
      return;
    }
    const token = parseCookie(socket.handshake.headers.cookie ?? '')[ADMIN_COOKIE];
    const admin = await this.auth.verify(token);
    const sessionId = typeof authData.adminSessionId === 'string' ? authData.adminSessionId : null;
    if (!admin || !sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId)) { socket.emit('auth_error', { message: 'Please sign in.' }); socket.disconnect(true); return; }
    socket.join(room.a(sessionId));
    socket.emit('admin:state', await this.game.adminSnapshot(sessionId));
  }

  // ---- Broadcaster
  participantState(pid: string, state: ParticipantState) { this.io.to(room.p(pid)).emit('state', state); }
  participantEvent(pid: string, event: string, payload: unknown) { this.io.to(room.p(pid)).emit(event, payload); }
  sessionEvent(sessionId: string, event: string, payload: unknown) { this.io.to(room.s(sessionId)).emit(event, payload); }
  kick(pid: string) { this.io.in(room.p(pid)).disconnectSockets(true); }

  /** Throttled admin snapshot push (at most ~4/s per session). */
  adminDirty(sessionId: string) {
    if (this.adminTimers.has(sessionId)) return;
    this.adminTimers.set(sessionId, setTimeout(async () => {
      this.adminTimers.delete(sessionId);
      // With several instances the facilitator may be connected elsewhere, so always publish.
      if (!this.multiInstance && !(this.io.sockets.adapter.rooms.get(room.a(sessionId))?.size)) return;
      try { this.io.to(room.a(sessionId)).emit('admin:state', await this.game.adminSnapshot(sessionId)); } catch { /* session deleted */ }
    }, 250));
  }

  close() {
    for (const t of this.adminTimers.values()) clearTimeout(t);
    this.io.close();
    for (const c of this.redisClients) c.quit().catch(() => {});
  }
}
