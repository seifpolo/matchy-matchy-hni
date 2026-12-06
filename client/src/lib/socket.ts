import { io, type Socket } from 'socket.io-client';
import { useEffect, useRef, useState } from 'react';

export type ConnState = 'connecting' | 'online' | 'offline';

/**
 * One socket per screen. socket.io reconnects automatically with backoff and falls back to
 * HTTP long-polling on networks that block WebSockets. Handlers are kept in a ref so callers
 * can pass inline functions.
 */
export function useSocket(auth: Record<string, string> | null, handlers: Record<string, (payload: any) => void>) {
  const [conn, setConn] = useState<ConnState>('connecting');
  const ref = useRef(handlers);
  ref.current = handlers;
  const sockRef = useRef<Socket | null>(null);
  const key = auth ? JSON.stringify(auth) : '';

  useEffect(() => {
    if (!auth) return;
    // WebSocket first (required when hosted on Vercel, faster everywhere). On Railway, if a venue's
    // network blocks WebSockets, Socket.IO falls back to HTTP long-polling automatically.
    // Set VITE_WEBSOCKET_ONLY=true for Vercel builds: long-polling cannot work across Vercel instances.
    const wsOnly = import.meta.env.VITE_WEBSOCKET_ONLY === 'true';
    const s = io({
      path: '/socket.io', auth, withCredentials: true, reconnectionDelayMax: 4000,
      transports: wsOnly ? ['websocket'] : ['websocket', 'polling'],
      tryAllTransports: !wsOnly,
    });
    sockRef.current = s;
    s.on('connect', () => setConn('online'));
    s.on('disconnect', () => setConn('offline'));
    s.io.on('reconnect_attempt', () => setConn('connecting'));
    s.onAny((event, payload) => ref.current[event]?.(payload));
    // When a phone wakes up (screen unlocked), ask for fresh state immediately.
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      if (s.connected) s.emit('state:request'); else s.connect();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); s.close(); sockRef.current = null; };
  }, [key]);

  return { conn, socket: sockRef };
}
