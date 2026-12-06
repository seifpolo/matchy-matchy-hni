import { ICONS } from './iconMap';
import type { ShapeView } from '../lib/types';

/** Category names. Retired v1 categories stay listed only so old pairs still show a name in the admin. */
export const CATEGORY_META: Record<string, { name: string; icon: string; retired?: boolean }> = {
  objects: { name: 'Everyday Objects', icon: 'Package' },
  food: { name: 'Food & Drinks', icon: 'Utensils' },
  animals: { name: 'Animals', icon: 'PawPrint' },
  weather: { name: 'Nature & Weather', icon: 'CloudSun' },
  people: { name: 'People & Roles', icon: 'Users' },
  fun: { name: 'Fun & Entertainment', icon: 'PartyPopper' },
  travel: { name: 'Travel & Transport', icon: 'Plane' },
  workplace: { name: 'Workplace', icon: 'Briefcase' },
  home: { name: 'Home Items', icon: 'House' },
  abstract: { name: 'Abstract/Fun Matches (retired)', icon: 'Sparkles', retired: true },
  visual: { name: 'Visual Shape Matches (retired)', icon: 'Shapes', retired: true },
  starters: { name: 'Funny Conversation Starters (retired)', icon: 'MessageCircle', retired: true },
};
export const ACTIVE_CATEGORIES = Object.entries(CATEGORY_META).filter(([, m]) => !m.retired).map(([id]) => id);

const CLIP: Record<string, string> = {
  left: 'inset(0 50% 0 0)', right: 'inset(0 0 0 50%)', top: 'inset(0 0 50% 0)', bottom: 'inset(50% 0 0 0)',
};

/**
 * A shape's icon. HNI icon style (guide p.35): bold outlined icons. Every v2 shape has its own icon;
 * the half-icon (`Name#left`) and category-icon fallbacks are kept only for retired v1 pairs.
 */
export function ShapeIcon({ icon, category, size = 120, strokeWidth, color = '#231F20' }: {
  icon: string | null; category: string; size?: number; strokeWidth?: number; color?: string;
}) {
  const sw = strokeWidth ?? (size >= 80 ? 1.9 : 2.25);
  const [name, half] = (icon ?? '').split('#');
  const Icon = (name && ICONS[name]) || ICONS[(CATEGORY_META[category] ?? CATEGORY_META.objects).icon] || null;
  if (!Icon) return <span style={{ width: size, height: size }} aria-hidden />;
  return (
    <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }} aria-hidden>
      {half && (
        <span className="absolute inset-0 flex items-center justify-center opacity-15">
          <Icon size={size} strokeWidth={sw} color={color} strokeDasharray="4 6" />
        </span>
      )}
      <span className="absolute inset-0 flex items-center justify-center" style={{ clipPath: half ? CLIP[half] : undefined }}>
        <Icon size={size} strokeWidth={sw} color={color} />
      </span>
    </span>
  );
}

/**
 * The HNI circle with the icon centred inside it (guide p.30 & p.35). Ring thickness follows the
 * guide's thin ratio (1/10 of the size). Same size and stroke for every shape, so all icons look alike in weight.
 */
export function ShapeBadge({ shape, size = 220, ring = '#91195A' }: { shape: Pick<ShapeView, 'icon' | 'category'>; size?: number; ring?: string }) {
  return (
    <span className="relative inline-grid place-items-center rounded-full bg-paper" style={{ width: size, height: size }}>
      <span className="brand-ring absolute inset-0" style={{ borderWidth: Math.round(size / 10), borderColor: ring }} aria-hidden />
      <ShapeIcon icon={shape.icon} category={shape.category} size={Math.round(size * 0.5)} />
    </span>
  );
}

/** The centrepiece of the participant screen. */
export function ShapeCard({ shape, size = 'lg' }: { shape: ShapeView; tilt?: number; size?: 'lg' | 'md' }) {
  const big = size === 'lg';
  return (
    <figure className="sticker relative mx-auto flex flex-col items-center px-6 pb-6 pt-7" style={{ width: big ? 'min(82vw, 320px)' : 220 }} aria-label={`Your shape: ${shape.name}`}>
      <ShapeBadge shape={shape} size={big ? 200 : 120} />
      <figcaption className={`mt-5 text-center font-display font-bold leading-none text-magenta ${big ? 'text-[clamp(2rem,10vw,2.75rem)]' : 'text-2xl'}`}>
        {shape.name}
      </figcaption>
    </figure>
  );
}
