import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import type { PublicSession } from '../../lib/types';
import { AdminShell } from './AdminShell';
import { Spinner } from '../../components/ui';
import { StatusPill } from './GameDashboard';

export default function AdminHome() {
  const [list, setList] = useState<PublicSession[] | null>(null);
  useEffect(() => { api<PublicSession[]>('/admin/sessions').then(setList).catch(() => setList([])); }, []);
  return (
    <AdminShell title="Your games" actions={<Link className="btn-grape" to="/admin/games/new">Create new game</Link>}>
      {!list && <Spinner />}
      {list && !list.length && (
        <div className="panel p-10 text-center">
          <p className="text-xl font-bold">No games yet.</p>
          <p className="mt-1 text-ink-soft">Create one, put the QR code on the projector, and let people join from their phones.</p>
          <Link className="btn-grape mt-5" to="/admin/games/new">Create your first game</Link>
        </div>
      )}
      {list && list.length > 0 && (
        <div className="panel overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b-2 border-ink/10 text-sm text-ink-soft">
              <tr><th className="px-5 py-3 font-semibold">Event</th><th className="px-5 py-3 font-semibold">Join code</th><th className="px-5 py-3 font-semibold">Status</th><th className="px-5 py-3 font-semibold">Players</th><th className="px-5 py-3 font-semibold">Matches</th><th className="px-5 py-3 font-semibold">Length</th></tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id} className="border-b border-ink/5 last:border-0 hover:bg-mist">
                  <td className="px-5 py-3 font-bold"><Link className="underline-offset-4 hover:underline" to={`/admin/games/${s.id}`}>{s.eventName}</Link></td>
                  <td className="px-5 py-3 font-display font-bold tracking-widest">{s.code}</td>
                  <td className="px-5 py-3"><StatusPill status={s.status} /></td>
                  <td className="px-5 py-3 tabular-nums">{s.participantCount}</td>
                  <td className="px-5 py-3 tabular-nums">{s.totalMatches}</td>
                  <td className="px-5 py-3 tabular-nums">{Math.round(s.durationMs / 60000)} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminShell>
  );
}
