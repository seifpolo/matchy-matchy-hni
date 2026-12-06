import { useEffect, useState } from 'react';

const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';

/**
 * A player's photo inside the HNI circle, or the default avatar (initials) when there is no photo
 * or it fails to load.
 */
export function Avatar({ name, photoUrl, size = 48, ring = 'magenta', className = '' }: {
  name: string; photoUrl?: string | null; size?: number; ring?: 'magenta' | 'white' | 'gold' | 'none'; className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [photoUrl]);
  const ringColor = { magenta: '#91195A', white: '#FFFFFF', gold: '#F1BD19', none: 'transparent' }[ring];
  const border = Math.max(2, Math.round(size / 20));
  const show = photoUrl && !failed;
  return (
    <span
      className={`relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-magenta-tint font-display font-bold text-magenta ${className}`}
      style={{ width: size, height: size, boxShadow: `0 0 0 ${border}px ${ringColor}`, fontSize: Math.max(14, size * 0.38) }}
      aria-hidden={!show}
    >
      {show ? (
        <img src={photoUrl!} alt={`Photo of ${name}`} width={size} height={size} className="h-full w-full object-cover" onError={() => setFailed(true)} loading="lazy" />
      ) : (
        <span>{initials(name)}</span>
      )}
    </span>
  );
}
