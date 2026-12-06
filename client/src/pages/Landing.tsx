import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandCircles, HniLogo, Logo } from '../components/ui';
import { ShapeBadge } from '../shapes/ShapeArt';

export default function Landing() {
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return (
    <main className="relative min-h-dvh overflow-hidden bg-magenta text-white">
      <BrandCircles />
      <div className="relative mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))]">
        <HniLogo light height={36} />
        <div className="mt-10">
          <Logo size="lg" light />
          <p className="mt-3 max-w-xs text-lg text-white/90">Find your match. Make connections. Win the game!</p>
        </div>

        {/* Lock meets Key: the whole game in one picture. */}
        <div className="my-10 flex items-center justify-center gap-6" aria-hidden>
          <ShapeBadge shape={{ icon: 'Lock', category: 'objects' }} size={120} ring="#FFFFFF" />
          <ShapeBadge shape={{ icon: 'KeyRound', category: 'objects' }} size={120} ring="#FFFFFF" />
        </div>

        <form className="mt-auto space-y-3" onSubmit={(e) => { e.preventDefault(); if (clean.length === 6) nav(`/join/${clean}`); }}>
          <label htmlFor="code" className="block font-display text-xl font-bold">Got a game code?</label>
          <input id="code" className="field text-center font-display text-3xl font-bold tracking-[0.3em] uppercase" inputMode="text" autoCapitalize="characters" autoComplete="off"
            placeholder="ABC123" value={clean} onChange={(e) => setCode(e.target.value)} />
          <button className="btn-primary w-full py-4 text-xl" disabled={clean.length !== 6}>Join game</button>
          <p className="text-center text-white/85">Or scan the QR code on the big screen.</p>
        </form>
        <Link to="/admin" className="mt-8 text-center text-white/90 underline underline-offset-4">I'm the facilitator</Link>
      </div>
    </main>
  );
}
