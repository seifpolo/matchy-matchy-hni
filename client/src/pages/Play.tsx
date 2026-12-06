import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Volume2, VolumeX, Search, WifiOff, Pause } from 'lucide-react';
import { api, ApiError, randomId } from '../lib/api';
import { clearPlayer, getItem, loadPlayer, setItem } from '../lib/storage';
import { useSocket } from '../lib/socket';
import { fmtClock, useCountdown } from '../lib/clock';
import { burst, chime, rain, setSound, soundEnabled, unlockAudio, vibrate } from '../lib/fx';
import { deletePhoto, PhotoError, uploadPhoto } from '../lib/photo';
import type { HintResult, LeaderEntry, MatchResult, ParticipantState } from '../lib/types';
import { Banner, BrandCircles, CodeTiles, HniLogo, LeaderList, Logo, Medal, Spinner } from '../components/ui';
import { Avatar } from '../components/Avatar';
import { PhotoPicker } from '../components/PhotoPicker';
import { ShapeCard } from '../shapes/ShapeArt';

type Celebration = { partnerName: string; partnerPhotoUrl?: string | null; score: number } | null;

export default function Play() {
  const { code = '' } = useParams();
  const nav = useNavigate();
  const location = useLocation() as { state?: { photoNote?: string } };
  const token = loadPlayer(code)?.token ?? null;
  const [st, setSt] = useState<ParticipantState | null>(null);
  const [fatal, setFatal] = useState('');
  const [celebration, setCelebration] = useState<Celebration>(null);
  const [toast, setToast] = useState<string | null>(location.state?.photoNote ?? null);

  useEffect(() => { if (!token) nav(`/join/${code}`, { replace: true }); }, [token]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 5000); return () => clearTimeout(t); } }, [toast]);

  const expire = useCallback((msg: string) => { clearPlayer(code); setFatal(msg); }, [code]);

  const celebrate = useCallback((c: NonNullable<Celebration>) => {
    setCelebration(c);
    burst(); chime('success'); vibrate([60, 40, 120]);
    setTimeout(() => setCelebration(null), 2800);
  }, []);

  const { conn } = useSocket(token ? { participantToken: token } : null, {
    state: (s: ParticipantState) => setSt(s),
    session: (p: { session: ParticipantState['session']; leaderboard: LeaderEntry[] | null }) =>
      setSt((cur) => (cur ? { ...cur, session: p.session, leaderboard: p.leaderboard } : cur)),
    match: (p: { partnerName: string; partnerPhotoUrl?: string | null; score: number }) => celebrate(p),
    notice: (p: { message: string }) => { setToast(p.message); vibrate(80); },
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
        <h1 className="text-3xl">{fatal}</h1>
        <Link to={`/join/${code}`} className="btn-primary">Join again</Link>
      </div>
    </Shell>
  );
  if (!st) return <Shell><Spinner label="Loading your game" /></Shell>;

  const status = st.session.status;
  return (
    <Shell>
      {conn !== 'online' && (
        <div className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-ink py-1.5 text-sm text-white" role="status">
          <WifiOff size={16} /> Reconnecting… your score is safe.
        </div>
      )}
      {status === 'lobby' && <Lobby st={st} token={token!} onToast={setToast} />}
      {(status === 'running' || status === 'paused') && <Game st={st} token={token!} onMatch={celebrate} setSt={setSt} />}
      {status === 'finished' && <Finished st={st} />}

      <AnimatePresence>
        {celebration && (
          <motion.div key="cel" className="fixed inset-0 z-40 grid place-items-center bg-emerald p-6 text-center text-white"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="alert">
            <motion.div className="flex flex-col items-center" initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 14 }}>
              <p className="font-display text-[clamp(2.4rem,12vw,4.5rem)] font-bold leading-[0.95]" aria-label="It's a match!">
                <span className="block text-[0.7em]" aria-hidden>🎉 🎉 🎉</span>
                <span className="block">IT'S A</span><span className="block">MATCH!</span>
              </p>
              <Avatar name={celebration.partnerName} photoUrl={celebration.partnerPhotoUrl} size={96} ring="white" className="mt-6" />
              <p className="mt-4 text-xl">Great job! You and {celebration.partnerName} both earned 1 point!</p>
              <p className="mt-5 inline-block rounded-full bg-paper px-6 py-2.5 font-display text-3xl font-bold text-magenta">⭐ Score: {celebration.score}</p>
              <p className="mt-5 text-white/90">Here comes your new shape…</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {toast && (
          <motion.div className="fixed inset-x-4 bottom-6 z-30 mx-auto max-w-sm rounded-2xl bg-paper px-4 py-3 text-center text-magenta shadow-lift"
            initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} role="status">{toast}</motion.div>
        )}
      </AnimatePresence>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative min-h-dvh overflow-hidden bg-magenta text-white">
      <BrandCircles />
      <div className="relative mx-auto max-w-md px-5 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))]">{children}</div>
    </main>
  );
}

function SoundToggle() {
  const [on, setOn] = useState(soundEnabled());
  return (
    <button type="button" className="rounded-xl p-2 text-white hover:bg-white/10" aria-pressed={on} aria-label={on ? 'Mute sounds' : 'Turn sounds on'}
      onClick={() => { setSound(!on); setOn(!on); if (!on) { unlockAudio(); chime('tick'); } }}>
      {on ? <Volume2 /> : <VolumeX />}
    </button>
  );
}

function Header({ name }: { name?: string }) {
  return (
    <header className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <HniLogo light height={26} />
        <p className="mt-2 font-display text-xl font-bold leading-none">Matchy Matchy</p>
        {name && <p className="mt-1 truncate text-lg">Hello, {name}! 👋</p>}
      </div>
      <SoundToggle />
    </header>
  );
}

// ---------------------------------------------------------------- lobby

function Lobby({ st, token, onToast }: { st: ParticipantState; token: string; onToast: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function change(blob: Blob | null) {
    setBusy(true);
    try {
      if (blob) await uploadPhoto(token, blob); else await deletePhoto(token);
    } catch (e) { onToast(e instanceof PhotoError ? e.message : 'Your photo could not be updated.'); }
    finally { setBusy(false); }
  }
  return (
    <section className="space-y-6">
      <Header />
      <div className="flex items-center gap-4">
        <Avatar name={st.me.name} photoUrl={st.me.photoUrl} size={72} ring="white" />
        <div>
          <h1 className="text-[clamp(2rem,10vw,2.8rem)] leading-[0.95]">Welcome, {st.me.name}!</h1>
          <p className="mt-1 text-xl text-white/90">Get ready to find your match!</p>
        </div>
      </div>

      <div className="sticker flex items-center gap-4 p-5 text-ink">
        <span className="relative grid h-16 w-16 shrink-0 place-items-center" aria-hidden>
          <span className="brand-ring absolute inset-0 animate-breathe" style={{ borderWidth: 7, borderColor: '#91195A' }} />
          <span className="font-display text-2xl font-bold text-magenta">{st.session.participantCount}</span>
        </span>
        <div>
          <p className="font-display text-xl font-bold leading-tight">{st.session.participantCount} {st.session.participantCount === 1 ? 'player has' : 'players have'} joined</p>
          <p className="text-ink-soft">Waiting for the facilitator to start.</p>
        </div>
      </div>

      <div>
        <p className="mb-2 text-white/90">Your code for this game</p>
        <CodeTiles code={st.me.code} />
      </div>

      <div className="rounded-[24px] bg-white/10 p-4">
        <PhotoPicker name={st.me.name} value={null} existingUrl={st.me.photoUrl} busy={busy} onChange={change} onRemoveExisting={() => change(null)} />
      </div>

      <ol className="space-y-3 rounded-[24px] bg-white/10 p-5">
        {[
          ['You get a shape', 'Something like a Lock, a Dog or the Sun.'],
          ['Find its partner', 'Walk around and ask people what they have. Lock looks for Key!'],
          ['Type their code', 'One of you enters the other’s code. You both score a point.'],
          ['Repeat until time’s up', 'You both get new shapes. Most matches wins!'],
        ].map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-paper font-display font-bold text-magenta">{i + 1}</span>
            <span><span className="block font-display text-lg font-bold">{t}</span><span className="text-white/90">{d}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------- gameplay

const dismissedKey = (assignmentId: string) => `mm:hint-dismissed:${assignmentId}`;

function Game({ st, token, onMatch, setSt }: { st: ParticipantState; token: string; onMatch: (c: NonNullable<Celebration>) => void; setSt: (s: ParticipantState) => void }) {
  const remaining = useCountdown(st.session);
  const paused = st.session.status === 'paused';
  const timeUp = !paused && remaining <= 0;
  const final30 = !paused && remaining > 0 && remaining <= 30_000;
  const a = st.assignment;
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'warn' | 'info'; text: string; key: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

  // ---- 45-second partner hint -----------------------------------------------------------------
  // The unlock time comes from the server (shape start time + 45 s), so a refresh or reconnect
  // never restarts it. The partner is always fetched from the server at the moment it is shown.
  const [hint, setHint] = useState<HintResult | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(false);
  const offset = useRef(0);
  const currentId = useRef<string | null>(a?.id ?? null);
  currentId.current = a?.id ?? null;
  useEffect(() => { offset.current = st.session.serverNow - Date.now(); }, [st.session.serverNow]);

  const fetchHint = useCallback(async (show: boolean) => {
    try {
      const r = await api<HintResult>('/play/hint', { token });
      if (!r.assignmentId || r.assignmentId !== currentId.current) { setHintOpen(false); return null; } // outdated
      if (r.status === 'partner' || r.status === 'none') {
        setHint(r);
        if (show) { setHintOpen(true); vibrate(60); }
      }
      return r;
    } catch { return null; }
  }, [token]);

  useEffect(() => {
    // New shape, pause/resume or game end → cancel any hint from the previous shape.
    setHint(null); setHintOpen(false);
    setHintDismissed(!!(a && getItem(dismissedKey(a.id))));
    if (!a || paused || a.hintAvailableAt == null || getItem(dismissedKey(a.id))) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (at: number) => {
      const wait = Math.max(0, at - (Date.now() + offset.current)) + 250;
      timer = setTimeout(async () => {
        const r = await fetchHint(true);
        if (r?.status === 'locked') schedule(r.availableAt); // clocks disagreed slightly: try again on time
      }, wait);
    };
    schedule(a.hintAvailableAt);
    return () => clearTimeout(timer);
  }, [a?.id, paused, a?.hintAvailableAt, fetchHint]);

  // While the hint is visible, keep it current: the partner may match someone else or leave.
  useEffect(() => {
    if (!hintOpen) return;
    const t = setInterval(() => fetchHint(false), 5000);
    return () => clearInterval(t);
  }, [hintOpen, fetchHint]);

  function dismissHint() {
    if (a) setItem(dismissedKey(a.id), '1');
    setHintOpen(false); setHintDismissed(true);
  }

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
      setHintOpen(false);
      if (result.kind === 'match') onMatch({ partnerName: result.partnerName ?? 'your match', partnerPhotoUrl: result.partnerPhotoUrl, score: result.score ?? st.me.score + 1 });
      else setFeedback({ tone: 'info', text: result.message, key: Date.now() });
      api<ParticipantState>('/play/state', { token }).then(setSt).catch(() => {});
    } else {
      chime('fail'); vibrate(200);
      setFeedback({ tone: result.kind === 'no_match' || result.kind === 'just_missed' ? 'error' : 'warn', text: result.message, key: Date.now() });
      if (result.kind === 'stale') api<ParticipantState>('/play/state', { token }).then(setSt).catch(() => {});
      inputRef.current?.select();
    }
  }

  const hintUnlocked = a?.hintAvailableAt != null && Date.now() + offset.current >= a.hintAvailableAt;

  return (
    <section className="space-y-5">
      <Header name={st.me.name} />

      <div className="grid grid-cols-2 gap-3 text-ink">
        <div className={`rounded-2xl bg-paper px-4 py-2 ${final30 ? 'animate-pulse-ring' : ''}`} aria-live="off">
          <p className="text-sm text-ink-soft">{paused ? 'Paused' : 'Time remaining'}</p>
          <p className={`font-display text-3xl font-bold tabular-nums ${final30 ? 'text-magenta' : ''}`} aria-label={`Time remaining ${fmtClock(remaining)}`}>⏱ {fmtClock(remaining)}</p>
        </div>
        <div className="rounded-2xl bg-paper px-4 py-2">
          <p className="text-sm text-ink-soft">Your score{st.me.rank ? ` · #${st.me.rank}` : ''}</p>
          <p className="font-display text-3xl font-bold tabular-nums text-magenta" aria-live="polite">⭐ {st.me.score}</p>
        </div>
      </div>

      {final30 && <p className="rounded-2xl bg-paper px-4 py-2 text-center font-display text-lg font-bold text-magenta" role="status">🔥 FINAL 30 SECONDS! FIND YOUR MATCH!</p>}
      {paused && <Banner tone="info"><span className="inline-flex items-center gap-2"><Pause size={16} /> The facilitator paused the game. The clock is stopped — hang tight!</span></Banner>}

      <div className="py-1">
        <AnimatePresence mode="wait">
          {a ? (
            <motion.div key={a.id} initial={{ rotateY: 90, scale: 0.85, opacity: 0 }} animate={{ rotateY: 0, scale: 1, opacity: 1 }} exit={{ rotateY: -90, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 220, damping: 18 }}>
              <p className="mb-3 text-center font-display text-lg font-bold">Your shape</p>
              <ShapeCard shape={a.shape} />
            </motion.div>
          ) : (
            <motion.div key="none" className="sticker mx-auto grid h-72 w-[min(82vw,320px)] place-items-center p-6 text-center text-ink">
              <p className="font-display text-xl font-bold">{timeUp ? "⏰ TIME'S UP!" : 'Dealing you a new shape…'}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {a && hintDismissed && hintUnlocked && !hintOpen && (
        <button type="button" onClick={() => fetchHint(true)} className="mx-auto flex items-center gap-2 rounded-full px-3 py-2 text-white underline underline-offset-4 hover:bg-white/10">
          <Search size={18} aria-hidden /> Show my matching partner again
        </button>
      )}

      <div className="text-center">
        <p className="mb-2 font-display text-lg font-bold">Your unique code</p>
        <CodeTiles code={st.me.code} />
        <p className="mt-2 text-white/90">Share this code when someone finds your match.</p>
      </div>

      <form onSubmit={check} className="space-y-3 rounded-[24px] bg-paper p-4 text-ink shadow-lift">
        <label htmlFor="partner" className="block font-display text-xl font-bold">Found your match?</label>
        <input id="partner" ref={inputRef} className="field text-center font-display text-3xl font-bold tracking-[0.35em] uppercase"
          placeholder="ENTER CODE" autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} maxLength={7} enterKeyHint="send"
          value={clean} onChange={(e) => { setInput(e.target.value); setFeedback(null); }} disabled={paused || timeUp || !a}
          aria-describedby="match-feedback" />
        <button className="btn-go w-full py-4 text-2xl" disabled={pending || paused || timeUp || !a || clean.length === 0}>
          {pending ? 'Checking…' : timeUp ? "Time's up" : 'CHECK MATCH'}
        </button>
        <div id="match-feedback" aria-live="assertive">
          {feedback && (
            <p key={feedback.key} className={`animate-shake rounded-xl px-3 py-2 text-center ${feedback.tone === 'error' ? 'bg-magenta-tint text-magenta' : feedback.tone === 'warn' ? 'bg-mist text-ink' : 'bg-emerald text-white'}`}>
              {feedback.text}
            </p>
          )}
        </div>
      </form>

      <p className="text-center text-white/90">Walk around, meet people, and find your perfect match!</p>

      {st.leaderboard && st.leaderboard.length > 0 && (
        <details className="rounded-2xl bg-white/10 p-4">
          <summary className="cursor-pointer font-display text-lg font-bold">Live leaderboard</summary>
          <div className="mt-3"><LeaderList entries={st.leaderboard.slice(0, 5)} highlight={st.me.id} dark /></div>
        </details>
      )}

      <AnimatePresence>
        {hintOpen && hint && (hint.status === 'partner' || hint.status === 'none') && (
          <motion.div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/50 p-4 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div role="dialog" aria-modal="true" aria-labelledby="hint-title" className="sticker w-full max-w-sm p-6 text-center text-ink"
              initial={{ y: 60 }} animate={{ y: 0 }} exit={{ y: 60 }}>
              <h2 id="hint-title" className="text-2xl">Still looking for your match? 🔍</h2>
              {hint.status === 'partner' ? (
                <>
                  <p className="mt-3 text-xl">Your matching partner is <span className="font-display font-bold text-magenta">{hint.partner.name}</span>!</p>
                  <div className="my-5 flex justify-center"><Avatar name={hint.partner.name} photoUrl={hint.partner.photoUrl} size={144} ring="magenta" /></div>
                  {!hint.partner.photoUrl && <p className="-mt-2 mb-4 text-ink-soft">{hint.partner.name} didn't add a photo — ask around!</p>}
                </>
              ) : (
                <p className="my-5 text-lg">{hint.message}</p>
              )}
              <button type="button" className="btn-grape w-full" onClick={dismissHint} autoFocus>Got it!</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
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
      <Header />
      <p className="font-display text-5xl font-bold">⏰ TIME'S UP!</p>
      {champ ? (
        <div className="sticker relative overflow-hidden p-6 text-ink">
          <span className="brand-ring absolute -bottom-12 -right-12 h-32 w-32" style={{ borderWidth: 16, borderColor: '#F1BD19' }} aria-hidden />
          <p className="relative font-display text-2xl font-bold text-magenta">🏆 MATCHY MATCHY CHAMPION 🏆</p>
          <div className="mt-4 flex justify-center"><Avatar name={st.me.name} photoUrl={st.me.photoUrl} size={96} ring="magenta" /></div>
          <p className="mt-3 font-display text-5xl font-bold">{st.me.name}</p>
          <p className="mt-2 text-xl">⭐ {st.me.matches} {st.me.matches === 1 ? 'MATCH' : 'MATCHES'} · Congratulations!</p>
        </div>
      ) : (
        <div className="sticker p-6 text-ink">
          <p className="text-lg">You finished</p>
          <p className="font-display text-6xl font-bold">{st.me.rank ? <Medal rank={st.me.rank} /> : '—'}{st.me.rank && st.me.rank > 3 ? <span className="text-3xl">th</span> : null}</p>
          <p className="mt-1 text-xl">with {st.me.score} {st.me.score === 1 ? 'match' : 'matches'}</p>
          <p className="mt-2 text-ink-soft">{st.me.score > 0 ? `That's ${st.me.score} new ${st.me.score === 1 ? 'person' : 'people'} you talked to.` : 'Next round is yours!'}</p>
        </div>
      )}
      {top3.length > 0 && (
        <div className="rounded-[24px] bg-white/10 p-4 text-left">
          <p className="mb-3 font-display text-lg font-bold">Top players</p>
          <LeaderList entries={st.leaderboard!.slice(0, 10)} highlight={st.me.id} dark />
        </div>
      )}
      <Link to={`/results/${st.session.code}`} className="btn-primary">See full results</Link>
    </section>
  );
}
