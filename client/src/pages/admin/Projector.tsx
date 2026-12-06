import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Maximize, X } from 'lucide-react';
import { fmtClock, useCountdown } from '../../lib/clock';
import { rain } from '../../lib/fx';
import { joinUrl, useAdminGame } from './AdminShell';
import { activityText, BrandCircles, HniLogo, LeaderList, Logo, QR, Spinner } from '../../components/ui';
import { Podium, TieBreakNote } from './Podium';

/** Fullscreen presentation mode, readable from the back of the room. */
export default function Projector() {
  const { id = '' } = useParams();
  const { snap } = useAdminGame(id);
  const remaining = useCountdown(snap?.session);
  const celebrated = useRef(false);
  const status = snap?.session.status;

  useEffect(() => {
    if (status === 'finished' && !celebrated.current) { celebrated.current = true; rain(6); }
    if (status !== 'finished') celebrated.current = false;
  }, [status]);

  if (!snap) return <div className="min-h-dvh bg-magenta text-white"><Spinner /></div>;
  const s = snap.session;
  const final30 = s.status === 'running' && remaining <= 30_000;
  const matches = snap.activity.filter((a) => a.type === 'match' || a.type === 'milestone').slice(0, 6);

  return (
    <div className="relative min-h-dvh overflow-hidden bg-magenta text-white">
      <BrandCircles />
      <div className="absolute right-4 top-4 z-10 flex gap-2 opacity-30 transition-opacity hover:opacity-100 focus-within:opacity-100">
        <button className="rounded-xl bg-white/10 p-2" aria-label="Full screen" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}><Maximize /></button>
        <Link className="rounded-xl bg-white/10 p-2" aria-label="Exit projector mode" to={`/admin/games/${id}`}><X /></Link>
      </div>

      <div className="relative flex min-h-dvh flex-col px-[4vw] py-[3vh]">
        <header className="flex items-start justify-between gap-6">
          <div>
            <HniLogo light height={Math.max(36, Math.round(window.innerHeight * 0.06))} />
            <div className="mt-[2vh]"><Logo size="xl" light /></div>
          </div>
          <p className="mt-[1vh] pr-[4vw] text-right font-display text-[2.4vw] font-bold leading-tight text-white/90">{s.eventName}</p>
        </header>

        {s.status === 'lobby' && (
          <main className="grid flex-1 grid-cols-[auto_1fr] items-center gap-[5vw]">
            <div className="sticker p-5"><QR value={joinUrl(snap)} size={Math.min(window.innerHeight * 0.52, 520)} /></div>
            <div>
              <p className="font-display text-[5vw] font-bold leading-none">Scan to join!</p>
              <p className="mt-4 text-[2vw] text-white/80">or go to <strong className="text-white">{joinUrl(snap).replace(/^https?:\/\//, '')}</strong></p>
              <p className="mt-8 inline-flex items-baseline gap-4 rounded-3xl bg-white/10 px-8 py-5">
                <span className="font-display text-[7vw] font-bold leading-none text-white tabular-nums">{snap.stats.participants}</span>
                <span className="text-[2.2vw] font-bold">{snap.stats.participants === 1 ? 'player is in' : 'players are in'}</span>
              </p>
              <div className="mt-6 flex max-h-[18vh] flex-wrap gap-2 overflow-hidden">
                <AnimatePresence>
                  {snap.participants.filter((p) => p.status === 'active').slice(-40).map((p) => (
                    <motion.span key={p.id} initial={{ scale: 0 }} animate={{ scale: 1 }} className="rounded-full bg-white/15 px-4 py-1.5 text-[max(1.3vw,14px)]">{p.name}</motion.span>
                  ))}
                </AnimatePresence>
              </div>
            </div>
          </main>
        )}

        {(s.status === 'running' || s.status === 'paused') && (
          <main className="grid flex-1 grid-cols-[1.1fr_1fr] gap-[4vw] pt-[3vh]">
            <div className="flex flex-col">
              <div className={`rounded-[3vw] px-[3vw] py-[2vh] ${final30 ? 'animate-pulse-ring bg-paper text-magenta' : s.status === 'paused' ? 'bg-paper text-ink' : 'bg-white/15'}`}>
                <p className="font-display text-[2vw] font-bold">{s.status === 'paused' ? '⏸ Paused' : final30 ? '🔥 FINAL 30 SECONDS!' : 'Time remaining'}</p>
                <p className="font-display text-[11vw] font-bold leading-none tabular-nums">{fmtClock(remaining)}</p>
              </div>
              <div className="mt-[3vh] grid grid-cols-2 gap-[2vw]">
                <Big label="players" value={snap.stats.participants} />
                <Big label="matches made" value={snap.stats.totalMatches} />
              </div>
              <ul className="mt-[3vh] space-y-2 text-[1.6vw]" aria-live="polite">
                <AnimatePresence initial={false}>
                  {matches.map((a) => (
                    <motion.li key={a.id} initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} className="text-white/85">
                      {a.type === 'match' ? '💞 ' : '⭐ '}{activityText(a)}
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </div>
            <div>
              <p className="mb-3 font-display text-[2.4vw] font-bold">Top 10</p>
              <LeaderList entries={snap.leaderboard.slice(0, 10)} dark big />
            </div>
          </main>
        )}

        {s.status === 'finished' && (
          <main className="flex flex-1 flex-col items-center justify-center text-center">
            <p className="font-display text-[3vw] font-bold text-white">⏰ TIME'S UP!</p>
            {snap.leaderboard[0] && (
              <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 160, damping: 12, delay: 0.3 }}>
                <p className="mt-2 font-display text-[2.6vw] font-bold">🏆 MATCHY MATCHY CHAMPION 🏆</p>
                <p className="font-display text-[9vw] font-bold leading-none">{snap.leaderboard[0].name}</p>
                <p className="mt-2 font-display text-[3vw] font-bold">⭐ {snap.leaderboard[0].score} {snap.leaderboard[0].score === 1 ? 'MATCH' : 'MATCHES'}</p>
              </motion.div>
            )}
            <div className="mt-[4vh] w-full max-w-[60vw] text-white"><Podium entries={snap.leaderboard} big /></div>
            <div className="mt-4"><TieBreakNote light /></div>
          </main>
        )}
      </div>
    </div>
  );
}

function Big({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[2vw] bg-white/10 px-[2vw] py-[2vh]">
      <p className="font-display text-[6vw] font-bold leading-none tabular-nums text-white">{value}</p>
      <p className="text-[1.8vw] font-bold text-white/80">{label}</p>
    </div>
  );
}
