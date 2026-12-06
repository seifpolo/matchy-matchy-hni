import type { LeaderEntry } from '../../lib/types';
import { Avatar } from '../../components/Avatar';

/** 2nd · 1st · 3rd podium. */
export function Podium({ entries, big = false }: { entries: LeaderEntry[]; big?: boolean }) {
  const [first, second, third] = entries;
  const col = (e: LeaderEntry | undefined, place: 1 | 2 | 3) => {
    if (!e) return <div />;
    const h = { 1: big ? 'h-56' : 'h-36', 2: big ? 'h-40' : 'h-24', 3: big ? 'h-28' : 'h-16' }[place];
    const top = '';
    const medal = { 1: '🥇', 2: '🥈', 3: '🥉' }[place];
    return (
      <div className="flex min-w-0 flex-col items-center justify-end">
        <Avatar name={e.name} photoUrl={e.photoUrl} size={big ? 110 : 64} ring="white" />
        <p className={`mt-2 w-full truncate text-center font-display font-bold ${big ? 'text-4xl' : 'text-xl'}`}><span aria-hidden>{medal} </span>{e.name}</p>
        <p className={`opacity-90 ${big ? 'text-2xl' : ''}`}>{e.score} {e.score === 1 ? 'match' : 'matches'}</p>
        <div className={`mt-2 w-full rounded-t-2xl bg-paper ${top} ${h} grid place-items-center font-display font-bold text-magenta ${big ? 'text-6xl' : 'text-3xl'}`}>{place}</div>
      </div>
    );
  };
  return (
    <div className="grid grid-cols-3 items-end gap-3" aria-label="Podium">
      {col(second, 2)}{col(first, 1)}{col(third, 3)}
    </div>
  );
}

export function TieBreakNote({ light = false }: { light?: boolean }) {
  return (
    <p className={`text-sm ${light ? 'text-white/90' : 'text-ink-soft'}`}>
      Ties are ranked by who reached that score first; if still tied, by a fixed player id — so the order never changes between screens.
    </p>
  );
}
