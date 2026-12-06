import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { Banner, BrandCircles, HniLogo, Logo } from '../../components/ui';

export default function AdminLogin() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      await api('/admin/login', { body: { email, password } });
      const next = params.get('next');
      nav(next && next.startsWith('/admin') ? next : '/admin', { replace: true });
    } catch (ex) { setErr((ex as Error).message); setBusy(false); }
  }
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-magenta p-6">
      <BrandCircles />
      <form onSubmit={submit} className="sticker relative w-full max-w-sm space-y-4 p-7">
        <HniLogo height={40} />
        <Logo size="md" />
        <h1 className="text-2xl font-bold">Facilitator sign-in</h1>
        {err && <Banner tone="error">{err}</Banner>}
        <div className="space-y-1.5">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" required autoComplete="username" className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="pw">Password</label>
          <input id="pw" type="password" required autoComplete="current-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button className="btn-grape w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  );
}
