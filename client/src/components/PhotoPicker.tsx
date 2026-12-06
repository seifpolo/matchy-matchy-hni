import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { ACCEPT, PhotoError, preparePhoto } from '../lib/photo';
import { Avatar } from './Avatar';

/**
 * Optional profile photo: take one with the camera or choose from the gallery, see a preview,
 * replace or remove it. The prepared (small, square) photo is handed to `onChange`.
 */
export function PhotoPicker({ name, value, existingUrl, onChange, onRemoveExisting, busy = false, tone = 'onMagenta' }: {
  name: string;
  value: Blob | null;
  existingUrl?: string | null;
  onChange: (blob: Blob | null) => void;
  onRemoveExisting?: () => void;
  busy?: boolean;
  tone?: 'onMagenta' | 'onWhite';
}) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [working, setWorking] = useState(false);

  useEffect(() => {
    if (!value) { setPreview(null); return; }
    const url = URL.createObjectURL(value);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [value]);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr(''); setWorking(true);
    try { onChange(await preparePhoto(file)); }
    catch (ex) { setErr(ex instanceof PhotoError ? ex.message : "We couldn't open that photo. Please try another one."); }
    finally { setWorking(false); }
  }

  const shown = preview ?? existingUrl ?? null;
  const light = tone === 'onMagenta';
  const linkCls = `inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-base underline underline-offset-4 disabled:opacity-50 ${light ? 'text-white hover:bg-white/10' : 'text-magenta hover:bg-magenta-tint'}`;
  return (
    <div className="flex items-center gap-4">
      <Avatar name={name || '?'} photoUrl={shown} size={84} ring={light ? 'white' : 'magenta'} />
      <div className="min-w-0 space-y-1">
        <p className={`font-display text-lg font-bold ${light ? 'text-white' : 'text-ink'}`}>Profile photo <span className="font-normal opacity-80">(optional)</span></p>
        <div className="flex flex-wrap gap-x-1">
          <button type="button" className={linkCls} onClick={() => camera.current?.click()} disabled={busy || working}>
            <Camera size={18} aria-hidden /> {shown ? 'Retake' : 'Take photo'}
          </button>
          <button type="button" className={linkCls} onClick={() => gallery.current?.click()} disabled={busy || working}>
            <ImagePlus size={18} aria-hidden /> {shown ? 'Replace' : 'Choose photo'}
          </button>
          {shown && (
            <button type="button" className={linkCls} disabled={busy || working}
              onClick={() => { if (value) onChange(null); else onRemoveExisting?.(); }}>
              <Trash2 size={18} aria-hidden /> Remove
            </button>
          )}
        </div>
        {working && <p className={`text-sm ${light ? 'text-white/85' : 'text-ink-soft'}`} role="status">Preparing photo…</p>}
        {err && <p role="alert" className="rounded-xl bg-paper px-3 py-1.5 text-sm text-magenta">{err}</p>}
      </div>
      {/* capture="user" opens the front camera on phones that support it */}
      <input ref={camera} type="file" accept={ACCEPT} capture="user" className="sr-only" tabIndex={-1} aria-hidden onChange={pick} />
      <input ref={gallery} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden onChange={pick} />
    </div>
  );
}
