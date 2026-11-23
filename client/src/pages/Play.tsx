import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Volume2, VolumeX, Lightbulb, WifiOff, Pause } from 'lucide-react';
import { api, ApiError, randomId } from '../lib/api';
import { clearPlayer, loadPlayer } from '../lib/storage';
import { useSocket } from '../lib/socket';
import { fmtClock, useCountdown } from '../lib/clock';
import { burst, chime, rain, setSound, soundEnabled, unlockAudio, vibrate } from '../lib/fx';
import type { LeaderEntry, MatchResult, ParticipantState, ShapeView } from '../lib/types';
import { Banner, CodeTiles, LeaderList, Logo, Medal, Spinner } from '../components/ui';
import { ShapeCard, ShapeIcon } from '../shapes/ShapeArt';

type Celebration = { partnerName: string; score: number } | null;

export default function Play() {
  const { code = '' } = useParams();
  const nav = useNavigate();
  const token = loadPlayer(code)?.token ?? null;
  const [st, setSt] = useState<ParticipantState | null>(null);
  const [fatal, setFatal] = useState('');
  const [celebration, setCelebration] = useState<Celebration>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => { if (!token) nav(`/join/${code}`, { replace: true }); }, [token]);

  const expire = useCallback((msg: string) => { clearPlayer(code); setFatal(msg); }, [code]);

  const celebrate = useCallback((partnerName: string, score: number) => {
    setCelebration({ partnerName, score });
    burst(); chime('success'); vibrate([60, 40, 120]);
    setTimeout(() => setCelebration(null), 2600);
  }, []);

  const { conn } = useSocket(token ? { participantToken: token } : null, {
    state: (s: ParticipantState) => setSt(s),
    session: (p: { session: ParticipantState['session']; leaderboard: LeaderEntry[] | null }) =>
      setSt((cur) => (cur ? { ...cur, session: p.session, leaderboard: p.leaderboard } : cur)),
    match: (p: { partnerName: string; score: number }) => celebrate(p.partnerName, p.score),
    notice: (p: { message: string }) => { setToast(p.message); vibrate(80); setTimeout(() => setToast(null), 4000); },
    warning: (p: { remainingMs: number }) => { if (p.remainingMs <= 30_000) vibrate([100, 60, 100]); },
    removed: (p: { message: string }) => expire(p.message),
    auth_error: (p: { message: string }) => expire(p.message),
  });

  // HTTP fallback: initial load, and a slow poll while the socket is down.
  const refresh = useCallback(() => {
    if (!token) return;
    api<ParticipantState>('/play/state', { token }).then(setSt).catch((e: ApiError) => { if (e.status === 401) expire(e.message); });
  }, [token]);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (conn === 'online') return;
    const t = setInterval(refresh, 8000);
    return () => clearInterval(t);
  }, [conn, refresh]);

  if (fatal) return (
    <Shell>
      <div className="mt-16 space-y-5 text-center">
        <h1 className="text-3xl font-extrabold">{fatal}</h1>
        <Link to={`/join/${code}`} className="btn-primary">Join again</Link>
      </div>
    </Shell>
  );
  if (!st) return <Shell><Spinner label="Loading your game" /></Shell>;

  const status = st.session.status;
  return (
    <Shell>
      {conn !== 'online' && (
        <div className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-ink py-1.5 text-sm font-semibold text-white" role="status">
          <WifiOff size={16} /> Reconnecting… your score is safe.
        </div>
      )}
      {status === 'lobby' && <Lobby st={st} />}
      {(status === 'running' || status === 'paused') && <Game st={st} token={token!} onMatch={celebrate} setSt={setSt} />}
      {status === 'finished' && <Finished st={st} />}

      <AnimatePresence>
        {celebration && (
          <motion.div key="cel" className="fixed inset-0 z-40 grid place-items-center bg-mint/95 p-6 text-center"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="alert">
            <motion.div initial={{ scale: 0.5, rotate: -10 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 12 }}>
              <p className="font-display text-[clamp(2.4rem,12vw,4.5rem)] font-extrabold leading-[0.95] text-ink" aria-label="It's a match!">
                <span className="block text-[0.7em]" aria-hidden>🎉 🎉 🎉</span>
                <span className="block">IT'S A</span><span className="block">MATCH!</span>
              </p>
              <p className="mt-4 text-xl font-bold text-ink">Great job! You and {celebration.partnerName} both earned 1 point!</p>
              <p className="mt-6 inline-block rounded-2xl border-[3px] border-ink bg-paper px-6 py-3 font-display text-3xl font-extrabold text-ink shadow-sticker">⭐ Score: {celebration.score}</p>
              <p className="mt-6 font-semibold text-ink/80">Here comes your new shape…</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {toast && (
          <motion.div className="fixed inset-x-4 bottom-6 z-30 mx-auto max-w-sm rounded-2xl border-[3px] border-ink bg-sun px-4 py-3 text-center font-bold text-ink shadow-sticker"
            initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} role="status">{toast}</motion.div>
        )}
      </AnimatePresence>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-grape text-white">
      <div className="mx-auto max-w-md px-5 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))]">{children}</div>
    </main>
  );
}

function SoundToggle() {
  const [on, setOn] = useState(soundEnabled());
  return (
    <button type="button" className="rounded-xl p-2 text-white/90 hover:bg-white/10" aria-pressed={on} aria-label={on ? 'Mute sounds' : 'Turn sounds on'}
      onClick={() => { setSound(!on); setOn(!on); if (!on) { unlockAudio(); chime('tick'); } }}>
      {on ? <Volume2 /> : <VolumeX />}
    </button>
  );
}

// ---------------------------------------------------------------- lobby

function Lobby({ st }: { st: ParticipantState }) {
  return (
    <section className="space-y-6">
      <header className="flex items-center justify-between"><Logo size="sm" light /><SoundToggle /></header>
      <div>
        <h1 className="text-[clamp(2.2rem,11vw,3.2rem)] font-extrabold leading-[0.95]">Welcome, {st.me.name}!</h1>
        <p className="mt-2 text-xl font-semibold text-white/90">Get ready to find your match!</p>
      </div>

      <div className="sticker flex items-center gap-4 p-5 text-ink">
        <div className="relative h-16 w-16 shrink-0" aria-hidden>
          <span className="absolute inset-0 animate-wobble rounded-2xl border-[3px] border-ink bg-sun" />
          <span className="absolute inset-0 grid place-items-center font-display text-2xl font-extrabold">{st.session.participantCount}</span>
        </div>
        <div>
          <p className="font-display text-xl font-bold leading-tight">{st.session.participantCount} {st.session.participantCount === 1 ? 'player has' : 'players have'} joined</p>
          <p className="text-ink-soft">Waiting for the facilitator to start.</p>
        </div>
      </div>

      <div>
        <p className="mb-2 font-semibold text-white/80">Your code for this game</p>
        <CodeTiles code={st.me.code} />
      </div>

      <ol className="space-y-3 rounded-[24px] bg-white/10 p-5">
        {[
          ['You get a shape', 'Something like a Key, a Burger or a Bee.'],
          ['Find its partner', 'Walk around and ask people what they have. Key looks for Lock!'],
          ['Type their code', 'One of you enters the other’s code. You both score a point.'],
          ['Repeat until time’s up', 'You both get new shapes. Most matches wins!'],
        ].map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sun font-display font-extrabold text-ink">{i + 1}</span>
            <span><strong className="block font-display text-lg">{t}</strong><span className="text-white/80">{d}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------- gameplay

function Game({ st, token, onMatch, setSt }: { st: ParticipantState; token: string; onMatch: (n: string, s: number) => void; setSt: (s: ParticipantState) => void }) {
  const remaining = useCountdown(st.session);
  const paused = st.session.status === 'paused';
  const timeUp = !paused && remaining <= 0;
  const final30 = !paused && remaining > 0 && remaining <= 30_000;
  const a = st.assignment;
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'warn' | 'info'; text: string; key: number } | null>(null);
  const [hint, setHint] = useState<ShapeView | null>(null);
  const [now, setNow] = useState(Date.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

  useEffect(() => { setHint(null); }, [a?.id]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const offset = st.session.serverNow - Date.now();
  const hintReady = a?.hintAvailableAt != null && now + offset >= a.hintAvailableAt;

  async function check(e: React.FormEvent) {
    e.preventDefault();
    if (pending || !a || paused || timeUp) return;
    if (clean.length !== 5) { setFeedback({ tone: 'warn', text: 'Codes have 5 characters.', key: Date.now() }); return; }
    unlockAudio();
    setPending(true); setFeedback(null);
    const requestId = randomId(12); // same id on retries → the server answers once
    let result: MatchResult | null = null;
    for (let attempt = 0; attempt < 3 && !result; attempt++) {
      try {
        result = await api<MatchResult>('/play/match', { token, body: { code: clean, requestId, assignmentId: a.id } });
      } catch (ex) {
        const err = ex as ApiError;
        if ((err.status === 0 || err.status >= 500) && attempt < 2) { await new Promise((r) => setTimeout(r, 700 * (attempt + 1))); continue; }
        result = { ok: false, kind: 'error', message: err.message };
      }
    }
    setPending(false);
    if (!result) return;
    if (result.ok) {
      setInput('');
      if (result.kind === 'match') onMatch(result.partnerName ?? 'your match', result.score ?? st.me.score + 1);
      else setFeedback({ tone: 'info', text: result.message, key: Date.now() });
      api<ParticipantState>('/play/state', { token }).then(setSt).catch(() => {});
    } else {
      chime('fail'); vibrate(200);
      setFeedback({ tone: result.kind === 'no_match' || result.kind === 'just_missed' ? 'error' : 'warn', text: result.message, key: Date.now() });
      if (result.kind === 'stale') api<ParticipantState>('/play/state', { token }).then(setSt).catch(() => {});
      inputRef.current?.select();
    }
  }

  async function getHint() {
    try { setHint((await api<{ lookingFor: ShapeView }>('/play/hint', { token })).lookingFor); }
    catch (e) { setFeedback({ tone: 'info', text: (e as Error).message, key: Date.now() }); }
  }

  return (
    <section className="space-y-5">
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <Logo size="sm" light />
          <p className="mt-1 truncate text-lg font-semibold">Hello, {st.me.name}! 👋</p>
        </div>
        <SoundToggle />
      </header>

      <div className="grid grid-cols-2 gap-3">
        <div className={`rounded-2xl border-[3px] border-ink px-4 py-2 text-ink ${final30 ? 'animate-pulse-ring bg-bubble' : paused ? 'bg-white/80' : 'bg-paper'}`} aria-live="off">
          <p className="text-sm font-semibold">{paused ? 'Paused' : 'Time left'}</p>
          <p className="font-display text-3xl font-extrabold tabular-nums" aria-label={`Time remaining ${fmtClock(remaining)}`}>⏱ {fmtClock(remaining)}</p>
        </div>
        <div className="rounded-2xl border-[3px] border-ink bg-sun px-4 py-2 text-ink">
          <p className="text-sm font-semibold">Your score{st.me.rank ? ` · #${st.me.rank}` : ''}</p>
          <p className="font-display text-3xl font-extrabold tabular-nums" aria-live="polite">⭐ {st.me.score}</p>
        </div>
      </div>

      {final30 && <p className="rounded-2xl bg-bubble px-4 py-2 text-center font-display text-lg font-extrabold text-ink" role="status">🔥 FINAL 30 SECONDS! FIND YOUR MATCH!</p>}
      {paused && <Banner tone="info"><span className="inline-flex items-center gap-2"><Pause size={16} /> The facilitator paused the game. The clock is stopped — hang tight!</span></Banner>}

      <div className="py-2">
        <AnimatePresence mode="wait">
          {a ? (
            <motion.div key={a.id} initial={{ rotateY: 90, scale: 0.8, opacity: 0 }} animate={{ rotateY: 0, scale: 1, opacity: 1 }} exit={{ rotateY: -90, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 220, damping: 18 }}>
              <p className="mb-3 text-center font-display text-lg font-bold text-white/90">Your shape</p>
              <ShapeCard shape={a.shape} tilt={a.version % 2 ? -2.5 : 2} />
            </motion.div>
          ) : (
            <motion.div key="none" className="sticker mx-auto grid h-72 w-[min(78vw,300px)] place-items-center bg-white/90 p-6 text-center text-ink">
              <p className="font-display text-xl font-bold">{timeUp ? "⏰ TIME'S UP!" : 'Dealing you a new shape…'}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {a && st.session.settings.hintMode !== 'off' && (
        hint ? (
          <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
            <span className="grid h-14 w-14 place-items-center rounded-xl bg-paper"><ShapeIcon icon={hint.icon} category={hint.category} size={40} /></span>
            <p className="font-semibold">You're looking for: <strong className="font-display text-xl">{hint.name}</strong></p>
          </div>
        ) : hintReady ? (
          <button type="button" onClick={getHint} className="mx-auto flex items-center gap-2 rounded-xl px-3 py-2 font-semibold text-white/90 underline underline-offset-4 hover:bg-white/10">
            <Lightbulb size={18} /> Stuck? Show me what my match is
          </button>
        ) : null
      )}

      <div className="text-center">
        <p className="mb-2 font-display text-lg font-bold">Your unique code</p>
        <CodeTiles code={st.me.code} />
        <p className="mt-2 text-sm text-white/80">Share this code when someone finds your match.</p>
      </div>

      <form onSubmit={check} className="space-y-3 rounded-[24px] bg-ink p-4">
        <label htmlFor="partner" className="block font-display text-xl font-bold">Found your match?</label>
        <input id="partner" ref={inputRef} className="field text-center font-display text-3xl font-extrabold tracking-[0.35em] uppercase"
          placeholder="ENTER CODE" autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} maxLength={7} enterKeyHint="send"
          value={clean} onChange={(e) => { setInput(e.target.value); setFeedback(null); }} disabled={paused || timeUp || !a}
          aria-describedby="match-feedback" />
        <button className="btn-go w-full py-4 text-2xl" disabled={pending || paused || timeUp || !a || clean.length === 0}>
          {pending ? 'Checking…' : timeUp ? "Time's up" : 'CHECK MATCH'}
        </button>
        <div id="match-feedback" aria-live="assertive">
          {feedback && (
            <p key={feedback.key} className={`animate-shake rounded-xl px-3 py-2 text-center font-bold text-ink ${feedback.tone === 'error' ? 'bg-bubble' : feedback.tone === 'warn' ? 'bg-sun' : 'bg-mint'}`}>
              {feedback.text}
            </p>
          )}
        </div>
      </form>

      <p className="text-center font-semibold text-white/85">Walk around, meet people, and find your perfect match!</p>

      {st.leaderboard && st.leaderboard.length > 0 && (
        <details className="rounded-2xl bg-white/10 p-4">
          <summary className="cursor-pointer font-display text-lg font-bold">Live leaderboard</summary>
          <div className="mt-3 text-ink"><LeaderList entries={st.leaderboard.slice(0, 5)} highlight={st.me.id} /></div>
        </details>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- finished

function Finished({ st }: { st: ParticipantState }) {
  const champ = st.me.rank === 1;
  useEffect(() => { if (champ) rain(5); else burst(); }, []);
  const top3 = (st.leaderboard ?? []).slice(0, 3);
  return (
    <section className="space-y-6 text-center">
      <header className="flex items-center justify-between"><Logo size="sm" light /><SoundToggle /></header>
      <p className="font-display text-5xl font-extrabold">⏰ TIME'S UP!</p>
      {champ ? (
        <div className="sticker bg-sun p-6 text-ink">
          <p className="font-display text-2xl font-extrabold">🏆 MATCHY MATCHY CHAMPION 🏆</p>
          <p className="mt-2 font-display text-5xl font-extrabold">{st.me.name}</p>
          <p className="mt-2 text-xl font-bold">⭐ {st.me.matches} {st.me.matches === 1 ? 'MATCH' : 'MATCHES'} · Congratulations!</p>
        </div>
      ) : (
        <div className="sticker p-6 text-ink">
          <p className="text-lg font-semibold">You finished</p>
          <p className="font-display text-6xl font-extrabold">{st.me.rank ? <Medal rank={st.me.rank} /> : '—'}{st.me.rank && st.me.rank > 3 ? <span className="text-3xl">th</span> : null}</p>
          <p className="mt-1 text-xl font-bold">with {st.me.score} {st.me.score === 1 ? 'match' : 'matches'}</p>
          <p className="mt-2 text-ink-soft">{st.me.score > 0 ? `That's ${st.me.score} new ${st.me.score === 1 ? 'person' : 'people'} you talked to.` : 'Next round is yours!'}</p>
        </div>
      )}
      {top3.length > 0 && (
        <div className="rounded-[24px] bg-white/10 p-4 text-left text-ink">
          <p className="mb-3 font-display text-lg font-bold text-white">Top players</p>
          <LeaderList entries={st.leaderboard!.slice(0, 10)} highlight={st.me.id} />
        </div>
      )}
      <Link to={`/results/${st.session.code}`} className="btn-primary">See full results</Link>
    </section>
  );
}
