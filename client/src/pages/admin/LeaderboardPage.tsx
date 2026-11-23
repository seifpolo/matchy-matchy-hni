import { Link, useParams } from 'react-router-dom';
import { AdminShell, useAdminGame } from './AdminShell';
import { Banner, Medal, Spinner } from '../../components/ui';
import { Podium, TieBreakNote } from './Podium';

export default function LeaderboardPage() {
  const { id = '' } = useParams();
  const { snap, err } = useAdminGame(id);
  if (err) return <AdminShell><Banner tone="error">{err}</Banner></AdminShell>;
  if (!snap) return <AdminShell><Spinner /></AdminShell>;
  return (
    <AdminShell title={`Leaderboard — ${snap.session.eventName}`}
      actions={<><Link className="btn-plain btn-sm" to={`/admin/games/${id}`}>Back to dashboard</Link><a className="btn-plain btn-sm" href={`/api/admin/sessions/${id}/export.csv`}>Export results</a></>}>
      {snap.leaderboard.length > 0 && <div className="mx-auto mb-8 max-w-2xl"><Podium entries={snap.leaderboard} /></div>}
      <div className="panel overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b-2 border-ink/10 text-sm text-ink-soft">
            <tr><th className="px-5 py-3 font-semibold">Rank</th><th className="px-5 py-3 font-semibold">Participant</th><th className="px-5 py-3 font-semibold">Code</th><th className="px-5 py-3 text-right font-semibold">Score</th><th className="px-5 py-3 text-right font-semibold">Reached score at</th></tr>
          </thead>
          <tbody>
            {snap.leaderboard.map((e) => (
              <tr key={e.participantId} className="border-b border-ink/5 last:border-0">
                <td className="px-5 py-2.5 font-display text-lg font-bold"><Medal rank={e.rank} /></td>
                <td className="px-5 py-2.5 font-semibold">{e.name}</td>
                <td className="px-5 py-2.5 font-display tracking-widest text-ink-soft">{e.code}</td>
                <td className="px-5 py-2.5 text-right font-display text-lg font-extrabold tabular-nums">{e.score}</td>
                <td className="px-5 py-2.5 text-right tabular-nums text-ink-soft">{e.score ? new Date(e.reachedAt).toLocaleTimeString() : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4"><TieBreakNote /></div>
    </AdminShell>
  );
}
