import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { api, ApiError, randomId } from '../lib/api';
import { loadPlayer, savePlayer } from '../lib/storage';
import { PhotoError, uploadPhoto } from '../lib/photo';
import type { PublicSession } from '../lib/types';
import { Banner, BrandCircles, HniLogo, Logo, Spinner } from '../components/ui';
import { PhotoPicker } from '../components/PhotoPicker';
import { unlockAudio } from '../lib/fx';

export default function Join() {
  const { code = '' } = useParams();
  const nav = useNavigate();
  const [info, setInfo] = useState<PublicSession | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [name, setName] = useState(loadPlayer(code)?.name ?? '');
  const [photo, setPhoto] = useState<Blob | null>(null);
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
        let photoNote = '';
        if (photo) {
          // Joining never depends on the photo: if the upload fails, the player is still in the game.
          try { await uploadPhoto(r.token, photo); }
          catch (pe) { photoNote = pe instanceof PhotoError ? pe.message : 'Your photo could not be uploaded.'; }
        }
        nav(`/play/${r.sessionCode}`, { replace: true, state: photoNote ? { photoNote } : undefined });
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
    <main className="relative min-h-dvh overflow-hidden bg-magenta text-white">
      <BrandCircles />
      <div className="relative mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))]">
        <HniLogo light height={32} />
        <motion.div className="mt-8" initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 240, damping: 16 }}>
          <Logo size="lg" light />
        </motion.div>
        <p className="mt-3 text-lg text-white/90">Find your match. Make connections. Win the game!</p>

        {!info && !loadErr && <Spinner label="Finding your game" />}
        {loadErr && <div className="mt-10"><Banner tone="error">{loadErr}</Banner></div>}

        {info && (
          <form onSubmit={submit} className="mt-auto space-y-5 pt-8">
            <p className="text-white/90">You're joining <span className="font-bold text-white">{info.eventName}</span>{info.participantCount ? ` with ${info.participantCount} other${info.participantCount === 1 ? '' : 's'}` : ''}.</p>
            {info.status === 'finished' && <Banner tone="warn">This game has finished. Ask the facilitator for the next one.</Banner>}
            {info.status !== 'lobby' && info.status !== 'finished' && !info.settings.allowLateJoin && <Banner tone="warn">This game already started and isn't taking late players.</Banner>}
            <div className="space-y-2">
              <label htmlFor="name" className="block font-display text-2xl font-bold">Enter your name</label>
              <input id="name" className="field text-xl" maxLength={40} autoComplete="given-name" enterKeyHint="go" autoFocus
                placeholder="First name is perfect" value={name} onChange={(e) => { setName(e.target.value); setErr(''); }}
                aria-invalid={!!err} aria-describedby={err ? 'name-err' : undefined} />
              {err && <p id="name-err" role="alert" className="rounded-xl bg-paper px-4 py-2 text-magenta">{err}</p>}
            </div>
            <PhotoPicker name={name} value={photo} onChange={setPhoto} busy={busy} />
            <button className="btn-primary w-full py-5 text-2xl" disabled={busy || info.status === 'finished'}>
              {busy ? 'Joining…' : "LET'S PLAY!"}
            </button>
            <p className="text-center text-white/85">
              No sign-up. Your name{photo ? ' and photo are' : ' is'} shown only to people in this game{photo ? '; the photo is deleted a few days after the game ends' : ''}.
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
