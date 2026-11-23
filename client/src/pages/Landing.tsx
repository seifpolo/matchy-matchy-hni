import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo } from '../components/ui';
import { ShapeIcon } from '../shapes/ShapeArt';

export default function Landing() {
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return (
    <main className="min-h-dvh bg-grape text-white">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-10 pt-[max(2.5rem,env(safe-area-inset-top))]">
        <Logo size="lg" light />
        <p className="mt-4 max-w-xs text-lg font-semibold text-white/90">Find your match. Make connections. Win the game!</p>

        {/* Lock meets Key: the whole game in one picture. */}
        <div className="relative my-10 flex h-48 items-center justify-center" aria-hidden>
          <div className="sticker absolute left-[8%] grid h-36 w-32 -rotate-6 place-items-center bg-sun-light"><ShapeIcon icon="Lock" category="objects" size={80} /></div>
          <div className="sticker absolute right-[8%] grid h-36 w-32 rotate-6 place-items-center bg-mint-light"><ShapeIcon icon="KeyRound" category="animals" size={80} /></div>
        </div>

        <form className="mt-auto space-y-3" onSubmit={(e) => { e.preventDefault(); if (clean.length === 6) nav(`/join/${clean}`); }}>
          <label htmlFor="code" className="block font-display text-xl font-bold">Got a game code?</label>
          <input id="code" className="field text-center font-display text-3xl tracking-[0.3em] uppercase" inputMode="text" autoCapitalize="characters" autoComplete="off"
            placeholder="ABC123" value={clean} onChange={(e) => setCode(e.target.value)} />
          <button className="btn-primary w-full py-4 text-xl" disabled={clean.length !== 6}>Join game</button>
          <p className="text-center text-sm text-white/75">Or scan the QR code on the big screen.</p>
        </form>
        <Link to="/admin" className="mt-8 text-center text-sm font-semibold text-white/80 underline underline-offset-4">I'm the facilitator</Link>
      </div>
    </main>
  );
}
