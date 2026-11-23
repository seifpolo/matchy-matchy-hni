import { useEffect, useRef, useState } from 'react';
import type { PublicSession } from './types';

/**
 * Server-authoritative countdown. Each session payload carries `serverNow`; we keep the offset
 * between the phone's clock and the server's, then count down to the server's `endsAt`.
 * A refresh or a phone with the wrong time therefore shows the same countdown as everyone else.
 */
export function useCountdown(session: PublicSession | null | undefined): number {
  const offset = useRef(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (session) offset.current = session.serverNow - Date.now();
  }, [session?.serverNow]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  if (!session) return 0;
  if (session.status === 'running' && session.endsAt) return Math.max(0, session.endsAt - (now + offset.current));
  return session.remainingMs;
}

export function serverNow(session: PublicSession | null | undefined, offsetFallback = 0) {
  return Date.now() + (session ? session.serverNow - Date.now() : offsetFallback);
}

export function fmtClock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
