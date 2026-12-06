import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Play, Pause, Square, RotateCcw, Download, MonitorPlay, Trophy, QrCode, Copy, UserMinus, WifiOff, ImageOff } from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import { api } from '../../lib/api';
import { fmtClock, useCountdown } from '../../lib/clock';
import type { AdminSnapshot, SessionStatus } from '../../lib/types';
import { AdminShell, joinUrl, useAdminGame } from './AdminShell';
import { activityText, Banner, LeaderList, QR, Spinner, timeOf } from '../../components/ui';

export function StatusPill({ status }: { status: SessionStatus }) {
  const m = {
    lobby: ['Waiting', 'bg-violet text-white'],
    running: ['Running', 'bg-emerald text-white'],
    paused: ['Paused', 'bg-paper text-ink border-2 border-ink/20'],
    finished: ['Finished', 'bg-magenta text-white'],
  }[status];
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${m[1]}`}><span className="h-2 w-2 rounded-full bg-current" />{m[0]}</span>;
}

export default function GameDashboard() {
  const { id = '' } = useParams();
  const { snap, setSnap, err, conn } = useAdminGame(id);
  const [actionErr, setActionErr] = useState('');
  const [busy, setBusy] = useState('');
  const [showQr, setShowQr] = useState(false);
  const remaining = useCountdown(snap?.session);

  if (err) return <AdminShell><Banner tone="error">{err}</Banner></AdminShell>;
  if (!snap) return <AdminShell><Spinner /></AdminShell>;
  const s = snap.session;
  const url = joinUrl(snap);

  async function act(action: 'start' | 'pause' | 'resume' | 'end' | 'reset', confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(action); setActionErr('');
    try { setSnap(await api<AdminSnapshot>(`/admin/sessions/${id}/${action}`, { body: {} })); }
    catch (e) { setActionErr((e as Error).message); }
    finally { setBusy(''); }
  }
  async function deletePhotos() {
    if (!window.confirm(`Delete all ${snap!.stats.photos} player photos for this game now? This cannot be undone. Players can still play.`)) return;
    try { await api(`/admin/sessions/${id}/photos/delete`, { body: {} }); } catch (e) { setActionErr((e as Error).message); }
  }
  async function remove(pid: string, name: string) {
    if (!window.confirm(`Remove ${name} from this game? Their phone will be disconnected.`)) return;
    try { await api(`/admin/sessions/${id}/participants/${pid}/remove`, { body: {} }); } catch (e) { setActionErr((e as Error).message); }
  }

  const active = snap.participants.filter((p) => p.status === 'active');
  return (
    <AdminShell
      title={<span className="flex flex-wrap items-center gap-3">{s.eventName} <StatusPill status={s.status} /></span>}
      actions={<>
        <button className="btn-plain btn-sm" onClick={() => setShowQr(true)}><QrCode size={16} /> Display QR code</button>
        <Link className="btn-plain btn-sm" to={`/admin/games/${id}/projector`}><MonitorPlay size={16} /> Projector mode</Link>
        <Link className="btn-plain btn-sm" to={`/admin/games/${id}/leaderboard`}><Trophy size={16} /> View leaderboard</Link>
        <a className="btn-plain btn-sm" href={`/api/admin/sessions/${id}/export.csv`}><Download size={16} /> Export results</a>
      </>}
    >
      <p className="-mt-4 mb-6 text-ink-soft">Game control center · join code <strong className="font-display tracking-widest text-ink">{s.code}</strong>{conn !== 'online' && <span className="ml-3 inline-flex items-center gap-1 text-magenta"><WifiOff size={14} /> live updates reconnecting</span>}</p>
      {actionErr && <div className="mb-4"><Banner tone="error">{actionErr}</Banner></div>}

      <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Game statistics">
        <Stat label="Time remaining" value={fmtClock(remaining)} tone={s.status === 'running' && remaining <= 30_000 ? 'hot' : undefined} />
        <Stat label="Participants" value={String(snap.stats.participants)} sub={`${snap.stats.connected} online now`} />
        <Stat label="Successful matches" value={String(snap.stats.totalMatches)} />
        <Stat label="Average score" value={snap.stats.averageScore.toFixed(1)} />
        <Stat label="Waiting for a partner" value={String(snap.stats.waitingForCounterpart)} sub="re-dealt automatically if it lasts" />
      </section>

      <section className="panel mb-6 flex flex-wrap items-center gap-3 p-4" aria-label="Game controls">
        {s.status === 'lobby' && <button className="btn-go" disabled={!!busy || active.length < 2} onClick={() => act('start')}><Play size={20} /> Start game</button>}
        {s.status === 'running' && <button className="btn-primary" disabled={!!busy} onClick={() => act('pause')}><Pause size={20} /> Pause game</button>}
        {s.status === 'paused' && <button className="btn-go" disabled={!!busy} onClick={() => act('resume')}><Play size={20} /> Resume game</button>}
        {(s.status === 'running' || s.status === 'paused') && <button className="btn-danger" disabled={!!busy} onClick={() => act('end', 'End the game now? Scores freeze and the winner is announced.')}><Square size={18} /> End game</button>}
        <button className="btn-plain" disabled={!!busy || s.status === 'lobby' && snap.stats.totalMatches === 0} onClick={() => act('reset', 'Reset this game? All scores and matches are cleared; players stay in the lobby.')}><RotateCcw size={18} /> Reset game</button>
        <Link className="btn-plain" to="/admin/games/new">Create new game</Link>
        {snap.stats.photos > 0 && <button className="btn-danger" onClick={deletePhotos}><ImageOff size={18} /> Delete all photos ({snap.stats.photos})</button>}
        {s.status === 'lobby' && active.length < 2 && <span className="text-sm text-ink-soft">Waiting for at least 2 players to join.</span>}
      </section>

      {s.status === 'finished' && snap.leaderboard[0] && (
        <section className="sticker relative mb-6 flex items-center gap-6 overflow-hidden p-6">
          <span className="brand-ring absolute -right-12 -top-12 h-40 w-40" style={{ borderWidth: 24, borderColor: '#F1BD19' }} aria-hidden />
          <Avatar name={snap.leaderboard[0].name} photoUrl={snap.leaderboard[0].photoUrl} size={96} />
          <div>
          <p className="font-display text-xl font-bold text-magenta">🏆 Matchy Matchy champion</p>
          <p className="font-display text-5xl font-bold">{snap.leaderboard[0].name}</p>
          <p className="text-lg">⭐ {snap.leaderboard[0].score} {snap.leaderboard[0].score === 1 ? 'match' : 'matches'} · {s.finishReason === 'manual' ? 'ended by you' : 'time ran out'}</p>
          <Link className="btn-grape mt-4" to={`/admin/games/${id}/projector`}>Show the winner on the projector</Link>
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="panel overflow-hidden" aria-label="Participants">
          <div className="flex items-center justify-between border-b-2 border-ink/10 px-5 py-3">
            <h2 className="text-xl font-bold">Participants</h2>
            <span className="text-ink-soft">{active.length} playing · {snap.stats.photos} with photo</span>
          </div>
          {active.length === 0 ? (
            <div className="p-8 text-center">
              <p className="font-bold">Nobody has joined yet.</p>
              <p className="text-ink-soft">Show the QR code — people join at <span className="text-ink">{url}</span></p>
            </div>
          ) : (
            <div className="max-h-[560px] overflow-auto">
              <table className="w-full text-left text-base">
                <thead className="sticky top-0 bg-paper text-ink-soft">
                  <tr><th className="px-5 py-2">Rank</th><th className="px-2 py-2">Name</th><th className="px-2 py-2">Code</th><th className="px-2 py-2">Current shape</th><th className="px-2 py-2 text-right">Score</th><th className="px-5 py-2"><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {[...active].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)).map((p) => (
                    <tr key={p.id} className="border-t border-ink/5">
                      <td className="px-5 py-2 font-display font-bold tabular-nums">{p.rank}</td>
                      <td className="px-2 py-2">
                        <span className="inline-flex items-center gap-2">
                          <span className="relative">
                            <Avatar name={p.name} photoUrl={p.photoUrl} size={32} ring="none" />
                            <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-paper ${p.connected ? 'bg-emerald-apple' : 'bg-ink-faint'}`} title={p.connected ? 'Online' : 'Offline'} aria-label={p.connected ? 'Online' : 'Offline'} />
                          </span>
                          {p.name}
                          {s.status === 'lobby' && <span className="text-sm text-emerald">Ready</span>}
                        </span>
                      </td>
                      <td className="px-2 py-2 font-display tracking-widest">{p.code}</td>
                      <td className="px-2 py-2 text-ink-soft">{p.shape ?? '—'}</td>
                      <td className="px-2 py-2 text-right font-display text-base font-bold tabular-nums">{p.score}</td>
                      <td className="px-5 py-2 text-right">
                        <button className="rounded-lg p-1.5 text-ink-soft hover:bg-magenta-tint hover:text-magenta" onClick={() => remove(p.id, p.name)} aria-label={`Remove ${p.name}`}><UserMinus size={16} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="space-y-6">
          <section className="panel p-5" aria-label="Live leaderboard">
            <h2 className="mb-3 text-xl font-bold">Live leaderboard</h2>
            <LeaderList entries={snap.leaderboard.slice(0, 10)} />
          </section>
          <section className="panel p-5" aria-label="Activity">
            <h2 className="mb-3 text-xl font-bold">Activity</h2>
            <ol className="max-h-80 space-y-2 overflow-auto text-sm" aria-live="polite">
              {snap.activity.map((a) => (
                <li key={a.id} className="flex gap-3"><time className="shrink-0 tabular-nums text-ink-faint">{timeOf(a.at)}</time><span>{activityText(a)}</span></li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      {showQr && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/80 p-6" role="dialog" aria-modal="true" aria-label="Join QR code" onClick={() => setShowQr(false)}>
          <div className="sticker space-y-4 p-8 text-center" onClick={(e) => e.stopPropagation()}>
            <p className="font-display text-3xl font-bold">Scan to join {s.eventName}</p>
            <QR value={url} size={360} className="mx-auto" />
            <p className="font-display text-2xl font-bold tracking-widest">{s.code}</p>
            <div className="flex justify-center gap-2">
              <button className="btn-plain btn-sm" onClick={() => navigator.clipboard?.writeText(url)}><Copy size={14} /> Copy link</button>
              <button className="btn-grape btn-sm" autoFocus onClick={() => setShowQr(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'hot' }) {
  return (
    <div className={`panel p-4 ${tone === 'hot' ? 'ring-4 ring-gold' : ''}`}>
      <p className="text-sm text-ink-soft">{label}</p>
      <p className={`font-display text-4xl font-bold tabular-nums ${tone === 'hot' ? 'text-magenta' : ''}`}>{value}</p>
      {sub && <p className="text-sm text-ink-soft">{sub}</p>}
    </div>
  );
}
