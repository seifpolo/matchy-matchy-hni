import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../lib/api';
import { useSocket } from '../../lib/socket';
import type { AdminSnapshot } from '../../lib/types';
import { HniLogo, Logo, Spinner } from '../../components/ui';

export function RequireAdmin({ children }: { children: ReactNode }) {
  const nav = useNavigate();
  const loc = useLocation();
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    api('/admin/me').then(() => setOk(true)).catch(() => { setOk(false); nav(`/admin/login?next=${encodeURIComponent(loc.pathname)}`, { replace: true }); });
  }, []);
  if (!ok) return <div className="min-h-dvh bg-mist"><Spinner label="Checking sign-in" /></div>;
  return <>{children}</>;
}

export function AdminShell({ children, title, actions }: { children: ReactNode; title?: ReactNode; actions?: ReactNode }) {
  const nav = useNavigate();
  const link = ({ isActive }: { isActive: boolean }) => `rounded-full px-4 py-2 ${isActive ? 'bg-magenta text-white' : 'text-ink hover:bg-magenta-tint'}`;
  return (
    <div className="min-h-dvh bg-mist">
      <header className="bg-paper shadow-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-6 py-3">
          <Link to="/admin" aria-label="Game control center" className="flex items-center gap-4">
            <HniLogo height={34} />
            <span className="h-8 w-px bg-ink/15" aria-hidden />
            <Logo size="sm" />
          </Link>
          <nav className="flex gap-1" aria-label="Admin">
            <NavLink to="/admin" end className={link}>Games</NavLink>
            <NavLink to="/admin/shapes" className={link}>Shape library</NavLink>
          </nav>
          <button className="ml-auto text-base text-ink-soft underline underline-offset-4"
            onClick={async () => { await api('/admin/logout', { body: {} }).catch(() => {}); nav('/admin/login'); }}>Sign out</button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-8">
        {(title || actions) && (
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            {title && <h1 className="text-3xl font-bold">{title}</h1>}
            {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

/** Live admin snapshot: HTTP first, then pushed over the socket on every change. */
export function useAdminGame(id: string) {
  const [snap, setSnap] = useState<AdminSnapshot | null>(null);
  const [err, setErr] = useState('');
  const refresh = () => api<AdminSnapshot>(`/admin/sessions/${id}`).then(setSnap).catch((e: ApiError) => setErr(e.message));
  useEffect(() => { refresh(); }, [id]);
  const { conn } = useSocket({ adminSessionId: id }, { 'admin:state': (s: AdminSnapshot) => setSnap(s) });
  return { snap, setSnap, err, conn, refresh };
}

export function joinUrl(snap: AdminSnapshot) {
  const base = (snap.session.publicUrl || window.location.origin).replace(/\/$/, '');
  return `${base}/join/${snap.session.code}`;
}
