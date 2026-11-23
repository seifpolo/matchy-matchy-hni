import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { api, ApiError, randomId } from '../lib/api';
import { loadPlayer, savePlayer } from '../lib/storage';
import type { PublicSession } from '../lib/types';
import { Banner, Logo, Spinner } from '../components/ui';
import { unlockAudio } from '../lib/fx';

export default function Join() {
  const { code = '' } = useParams();
  const nav = useNavigate();
  const [info, setInfo] = useState<PublicSession | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [name, setName] = useState(loadPlayer(code)?.name ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    if (loadPlayer(code)?.token) { nav(`/play/${code.toUpperCase()}`, { replace: true }); return; }
    api<PublicSession>(`/sessions/${encodeURIComponent(code)}`).then(setInfo).catch((e) => setLoadErr(e.message));
  }, [code]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return; // ignore double taps
    const n = name.replace(/\s+/g, ' ').trim();
    if (!n) { setErr('Please enter your name.'); return; }
    unlockAudio();
    submitting.current = true; setBusy(true); setErr('');
    // The nonce is stored BEFORE the request: a retry after a dropped response re-uses it,
    // so the server returns the same registration instead of creating a duplicate player.
    const stored = loadPlayer(code);
    const nonce = stored?.nonce ?? randomId(18);
    savePlayer(code, { nonce, name: n });
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await api<{ token: string; sessionCode: string; participantId: string }>(`/sessions/${encodeURIComponent(code)}/join`, { body: { name: n, nonce } });
        savePlayer(r.sessionCode, { token: r.token, nonce, name: n, participantId: r.participantId });
        nav(`/play/${r.sessionCode}`, { replace: true });
        return;
      } catch (ex) {
        const e2 = ex as ApiError;
        if (e2.status === 0 && attempt < 2) { await new Promise((r) => setTimeout(r, 800 * (attempt + 1))); continue; }
        setErr(e2.message);
        break;
      }
    }
    submitting.current = false; setBusy(false);
  }

  return (
    <main className="min-h-dvh bg-grape text-white">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-8 pt-[max(2rem,env(safe-area-inset-top))]">
        <motion.div initial={{ scale: 0.6, rotate: -8, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }}>
          <Logo size="lg" light />
        </motion.div>
        <p className="mt-3 text-lg font-semibold text-white/90">Find your match. Make connections. Win the game!</p>

        {!info && !loadErr && <Spinner label="Finding your game" />}
        {loadErr && <div className="mt-10"><Banner tone="error">{loadErr}</Banner></div>}

        {info && (
          <form onSubmit={submit} className="mt-auto space-y-4">
            <p className="text-white/80">You're joining <strong className="text-white">{info.eventName}</strong>{info.participantCount ? ` with ${info.participantCount} other${info.participantCount === 1 ? '' : 's'}` : ''}.</p>
            {info.status === 'finished' && <Banner tone="warn">This game has finished. Ask the facilitator for the next one.</Banner>}
            {info.status !== 'lobby' && info.status !== 'finished' && !info.settings.allowLateJoin && <Banner tone="warn">This game already started and isn't taking late players.</Banner>}
            <label htmlFor="name" className="block font-display text-2xl font-bold">Enter your name</label>
            <input id="name" className="field text-xl" maxLength={40} autoComplete="given-name" enterKeyHint="go" autoFocus
              placeholder="First name is perfect" value={name} onChange={(e) => { setName(e.target.value); setErr(''); }}
              aria-invalid={!!err} aria-describedby={err ? 'name-err' : undefined} />
            {err && <p id="name-err" role="alert" className="rounded-xl bg-bubble px-4 py-2 font-semibold text-ink">{err}</p>}
            <button className="btn-primary w-full py-5 text-2xl" disabled={busy || info.status === 'finished'}>
              {busy ? 'Joining…' : "LET'S PLAY!"}
            </button>
            <p className="text-center text-sm text-white/70">No sign-up. Your name is only shown in this game.</p>
          </form>
        )}
      </div>
    </main>
  );
}
