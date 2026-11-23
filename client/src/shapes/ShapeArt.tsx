import { ICONS } from './iconMap';
import type { ShapeView } from '../lib/types';

export const CATEGORY_META: Record<string, { name: string; icon: string; tint: string; ink: string }> = {
  objects: { name: 'Objects & Everyday Things', icon: 'Package', tint: '#FFF4D6', ink: '#B7791F' },
  food: { name: 'Food & Drinks', icon: 'Utensils', tint: '#FFE3EF', ink: '#D63F7E' },
  animals: { name: 'Animals & Nature', icon: 'PawPrint', tint: '#DDF8EE', ink: '#1F9E74' },
  weather: { name: 'Nature & Weather', icon: 'CloudSun', tint: '#E1F1FF', ink: '#2B7BC4' },
  people: { name: 'People & Roles', icon: 'Users', tint: '#EDE9FF', ink: '#5B3FEA' },
  fun: { name: 'Fun & Entertainment', icon: 'PartyPopper', tint: '#FFE3EF', ink: '#D63F7E' },
  travel: { name: 'Travel & Transport', icon: 'Plane', tint: '#E1F1FF', ink: '#2B7BC4' },
  workplace: { name: 'Workplace & Team Building', icon: 'Briefcase', tint: '#EDE9FF', ink: '#5B3FEA' },
  abstract: { name: 'Abstract/Fun Matches', icon: 'Sparkles', tint: '#FFF4D6', ink: '#B7791F' },
  home: { name: 'Home Items', icon: 'House', tint: '#DDF8EE', ink: '#1F9E74' },
  visual: { name: 'Visual Shape Matches', icon: 'Shapes', tint: '#EDE9FF', ink: '#5B3FEA' },
  starters: { name: 'Funny Conversation Starters', icon: 'MessageCircle', tint: '#FFF4D6', ink: '#B7791F' },
};

const CLIP: Record<string, string> = {
  left: 'inset(0 50% 0 0)',
  right: 'inset(0 0 0 50%)',
  top: 'inset(0 0 50% 0)',
  bottom: 'inset(50% 0 0 0)',
};

/** Renders a shape: a Lucide SVG (optionally only one half), or a text-and-icon card for abstract shapes. */
export function ShapeIcon({ icon, category, size = 120, strokeWidth = 1.75, color }: { icon: string | null; category: string; size?: number; strokeWidth?: number; color?: string }) {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.objects;
  const [name, half] = (icon ?? '').split('#');
  const Icon = (name && ICONS[name]) || null;
  if (!Icon) {
    const Fallback = ICONS[meta.icon];
    return (
      <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }} aria-hidden>
        <span className="absolute inset-[8%] rounded-full" style={{ background: meta.ink, opacity: 0.14 }} />
        {Fallback && <Fallback size={size * 0.62} strokeWidth={strokeWidth} color={color ?? meta.ink} />}
      </span>
    );
  }
  return (
    <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }} aria-hidden>
      {half && (
        // A faint ghost of the full shape shows what the missing half completes.
        <span className="absolute inset-0 flex items-center justify-center opacity-15">
          <Icon size={size} strokeWidth={strokeWidth} color={color ?? meta.ink} strokeDasharray="4 6" />
        </span>
      )}
      <span className="absolute inset-0 flex items-center justify-center" style={{ clipPath: half ? CLIP[half] : undefined }}>
        <Icon size={size} strokeWidth={strokeWidth} color={color ?? meta.ink} fill={half ? (color ?? meta.ink) : 'none'} fillOpacity={half ? 0.25 : 0} />
      </span>
    </span>
  );
}

/** The hero of the participant screen: a tilted die-cut sticker card. */
export function ShapeCard({ shape, tilt = -2.5, size = 'lg' }: { shape: ShapeView; tilt?: number; size?: 'lg' | 'md' }) {
  const meta = CATEGORY_META[shape.category] ?? CATEGORY_META.objects;
  const big = size === 'lg';
  return (
    <figure
      className="sticker relative mx-auto flex flex-col items-center overflow-hidden"
      style={{ transform: `rotate(${tilt}deg)`, width: big ? 'min(78vw, 300px)' : 200, background: meta.tint }}
      aria-label={`Your shape: ${shape.name}`}
    >
      <div className={big ? 'pt-8 pb-3' : 'pt-5 pb-2'}>
        <ShapeIcon icon={shape.icon} category={shape.category} size={big ? 168 : 96} />
      </div>
      <figcaption
        className={`w-full border-t-[3px] border-ink bg-paper text-center font-display font-extrabold leading-none text-ink ${big ? 'px-4 py-4 text-[clamp(1.8rem,9vw,2.6rem)]' : 'px-3 py-3 text-2xl'}`}
        style={{ fontVariationSettings: '"wdth" 90' }}
      >
        {shape.name}
      </figcaption>
    </figure>
  );
}
