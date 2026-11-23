import { useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import type { LeaderEntry } from '../lib/types';

/** Wordmark: two halves that "match". */
export function Logo({ size = 'md', light = false }: { size?: 'sm' | 'md' | 'lg' | 'xl'; light?: boolean }) {
  const cls = { sm: 'text-xl', md: 'text-3xl', lg: 'text-5xl', xl: 'text-[clamp(3rem,8vw,7rem)]' }[size];
  return (
    <span className={`font-display font-extrabold leading-[0.9] tracking-tight ${cls} ${light ? 'text-white' : 'text-ink'}`} style={{ fontVariationSettings: '"wdth" 85' }}>
      Matchy<span className="inline-block -rotate-3 rounded-[0.25em] bg-sun px-[0.18em] mx-[0.08em] text-ink border-[0.06em] border-ink">Matchy</span>
    </span>
  );
}

export function CodeTiles({ code, size = 'lg' }: { code: string; size?: 'lg' | 'md' }) {
  return (
    <span className="inline-flex gap-1.5" aria-label={`Your code is ${code.split('').join(' ')}`} role="text">
      {code.split('').map((ch, i) => (
        <span key={i} aria-hidden
          className={`grid place-items-center rounded-xl border-[3px] border-ink bg-sun font-display font-extrabold text-ink shadow-sticker-sm ${size === 'lg' ? 'h-14 w-12 text-4xl' : 'h-10 w-9 text-2xl'}`}>
          {ch}
        </span>
      ))}
    </span>
  );
}

export function QR({ value, size = 280, className = '' }: { value: string; size?: number; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#17213A', light: '#FFFFFF' } }).then(setSvg).catch(() => setSvg(''));
  }, [value]);
  return <div className={className} style={{ width: size, height: size }} role="img" aria-label={`QR code to join: ${value}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

const MEDAL = ['🥇', '🥈', '🥉'];
export function Medal({ rank }: { rank: number }) {
  return rank <= 3 ? <span aria-label={`Rank ${rank}`}>{MEDAL[rank - 1]}</span> : <span className="tabular-nums">{rank}</span>;
}

export function LeaderList({ entries, highlight, dark = false, big = false, showCodes = false }: { entries: LeaderEntry[]; highlight?: string; dark?: boolean; big?: boolean; showCodes?: boolean }) {
  if (!entries.length) return <p className={dark ? 'text-white/60' : 'text-ink-soft'}>No scores yet — the first match takes the lead.</p>;
  return (
    <ol className="space-y-1.5">
      {entries.map((e) => (
        <li key={e.participantId}
          className={`flex items-center gap-3 rounded-xl px-3 ${big ? 'py-2.5 text-2xl' : 'py-2 text-base'} ${e.participantId === highlight ? 'bg-sun text-ink font-bold' : dark ? 'bg-white/5' : 'bg-mist'}`}>
          <span className={`w-9 text-center font-display font-bold ${big ? 'text-3xl' : 'text-lg'}`}><Medal rank={e.rank} /></span>
          <span className="min-w-0 flex-1 truncate font-semibold">{e.name}{showCodes && e.code ? <span className="ml-2 text-xs font-normal opacity-60">{e.code}</span> : null}</span>
          <span className={`font-display font-extrabold tabular-nums ${big ? 'text-3xl' : 'text-lg'}`}>{e.score}</span>
        </li>
      ))}
    </ol>
  );
}

export function Banner({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  const c = { info: 'bg-grape-light text-ink', warn: 'bg-sun-light text-ink', error: 'bg-bubble-light text-ink' }[tone];
  return <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-sm font-semibold ${c}`}>{children}</div>;
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-16" role="status">
      <span className="h-10 w-10 animate-spin rounded-full border-4 border-current border-t-transparent opacity-70" />
      <span className="text-sm font-semibold opacity-70">{label}…</span>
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
    default: return a.type;
  }
}

export const timeOf = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
