import { useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import type { LeaderEntry } from '../lib/types';
import { Avatar } from './Avatar';

/**
 * Official HNI logo (vector artwork taken from the HNI Brand Guidelines v2.0, "Logo Uses" page).
 * White version on Magenta Purple or dark backgrounds, colour version on white (guide p.10).
 * To swap in files from the brand team, replace the SVGs in client/public/brand/ (same file names).
 */
export function HniLogo({ variant = 'medium', light = false, height = 40, className = '' }: {
  variant?: 'full' | 'medium' | 'emblem'; light?: boolean; height?: number; className?: string;
}) {
  const file = { full: 'hni-logo', medium: 'hni-logo-medium', emblem: 'hni-emblem' }[variant];
  return <img src={`/brand/${file}${light ? "-white" : ""}.svg`} alt="HNI — Human Network International" style={{ height }} className={`w-auto self-start ${className}`} />;
}

/** Game title, set in the brand title face (Myriad Pro bold). */
export function Logo({ size = 'md', light = false }: { size?: 'sm' | 'md' | 'lg' | 'xl'; light?: boolean }) {
  const cls = { sm: 'text-xl', md: 'text-3xl', lg: 'text-5xl', xl: 'text-[clamp(3rem,7vw,6.5rem)]' }[size];
  return <span className={`font-display font-bold leading-[0.95] ${cls} ${light ? 'text-white' : 'text-magenta'}`}>Matchy Matchy</span>;
}

/** Decorative HNI circles placed in a corner (guide p.31–33: corner placement, magenta/gold/white rings). */
export function BrandCircles({ tone = 'onMagenta' }: { tone?: 'onMagenta' | 'onWhite' }) {
  // On Magenta only white rings (the guide forbids mixing hot colours on magenta); on white, magenta + gold.
  const [big, small] = tone === 'onMagenta' ? ['rgba(255,255,255,.10)', 'rgba(255,255,255,.22)'] : ['#91195A', '#F1BD19'];
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <span className="brand-ring absolute -right-24 -top-24 h-72 w-72" style={{ borderWidth: 56, borderColor: big }} />
      <span className="brand-ring absolute -bottom-20 -left-20 h-56 w-56" style={{ borderWidth: 22, borderColor: small }} />
    </div>
  );
}

export function CodeTiles({ code, size = 'lg', onMagenta = true }: { code: string; size?: 'lg' | 'md'; onMagenta?: boolean }) {
  return (
    <span className="inline-flex gap-1.5" aria-label={`Your code is ${code.split('').join(' ')}`} role="text">
      {code.split('').map((ch, i) => (
        <span key={i} aria-hidden
          className={`grid place-items-center rounded-xl font-display font-bold ${onMagenta ? 'bg-paper text-magenta' : 'bg-magenta text-white'} ${size === 'lg' ? 'h-14 w-12 text-4xl' : 'h-10 w-9 text-2xl'}`}>
          {ch}
        </span>
      ))}
    </span>
  );
}

export function QR({ value, size = 280, className = '' }: { value: string; size?: number; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#231F20', light: '#FFFFFF' } }).then(setSvg).catch(() => setSvg(''));
  }, [value]);
  return <div className={className} style={{ width: size, height: size }} role="img" aria-label={`QR code to join: ${value}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

const MEDAL = ['🥇', '🥈', '🥉'];
export function Medal({ rank }: { rank: number }) {
  return rank <= 3 ? <span aria-label={`Rank ${rank}`}>{MEDAL[rank - 1]}</span> : <span className="tabular-nums">{rank}</span>;
}

export function LeaderList({ entries, highlight, dark = false, big = false, showCodes = false }: { entries: LeaderEntry[]; highlight?: string; dark?: boolean; big?: boolean; showCodes?: boolean }) {
  if (!entries.length) return <p className={dark ? 'text-white/80' : 'text-ink-soft'}>No scores yet — the first match takes the lead.</p>;
  return (
    <ol className="space-y-1.5">
      {entries.map((e) => {
        const me = e.participantId === highlight;
        return (
          <li key={e.participantId}
            className={`flex items-center gap-3 rounded-2xl px-3 ${big ? 'py-2 text-2xl' : 'py-1.5 text-base'} ${me ? 'bg-magenta text-white' : dark ? 'bg-white/10 text-white' : 'bg-mist text-ink'}`}>
            <span className={`w-9 text-center font-display font-bold ${big ? 'text-3xl' : 'text-lg'}`}><Medal rank={e.rank} /></span>
            <Avatar name={e.name} photoUrl={e.photoUrl} size={big ? 52 : 34} ring={me || dark ? 'white' : 'none'} />
            <span className="min-w-0 flex-1 truncate">{e.name}{showCodes && e.code ? <span className="ml-2 text-sm opacity-70">{e.code}</span> : null}</span>
            <span className={`font-display font-bold tabular-nums ${big ? 'text-3xl' : 'text-lg'}`}>{e.score}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Banner({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  const c = { info: 'bg-paper text-ink border-l-4 border-violet', warn: 'bg-paper text-ink border-l-4 border-gold', error: 'bg-paper text-magenta border-l-4 border-magenta' }[tone];
  return <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-base shadow-card ${c}`}>{children}</div>;
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-16" role="status">
      <span className="h-10 w-10 animate-spin rounded-full border-4 border-current border-t-transparent opacity-70" />
      <span className="text-base opacity-80">{label}…</span>
    </div>
  );
}

export function activityText(a: { type: string; details: any }): string {
  const d = a.details ?? {};
  switch (a.type) {
    case 'created': return `Game created (${Math.round(d.durationMs / 60000)} min)`;
    case 'joined': return `${d.name} joined${d.late ? ' late' : ''}`;
    case 'started': return `The game started with ${d.players} players`;
    case 'paused': return 'The game has been paused';
    case 'resumed': return 'The game resumed';
    case 'match': return `${d.a} and ${d.b} found a match`;
    case 'milestone': return `${d.name} reached ${d.score} points`;
    case 'time_warning': return d.remainingMs >= 60_000 ? `${d.remainingMs / 60_000} minute${d.remainingMs > 60_000 ? 's' : ''} remaining` : `${d.remainingMs / 1000} seconds remaining`;
    case 'finished': return d.winner ? `Time's up! ${d.winner} wins with ${d.score}` : "Time's up!";
    case 'ended_early': return d.winner ? `Game ended by the facilitator — ${d.winner} wins` : 'Game ended by the facilitator';
    case 'reset': return 'The game was reset';
    case 'removed': return `${d.name} was removed`;
    case 'released': return `${d.name} went offline — their shape was released`;
    case 'shuffle': return 'A waiting player was dealt a fresh shape';
    case 'photos_deleted': return `All player photos were deleted (${d.count})`;
    default: return a.type;
  }
}

export const timeOf = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
