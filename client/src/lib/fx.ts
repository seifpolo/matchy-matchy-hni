import confetti from 'canvas-confetti';
import { getItem, setItem } from './storage';

// Official HNI palette: Magenta Purple, Summit Gold, Flat White, Majorelle Blue, Dusty Apple Green.
const COLORS = ['#91195A', '#F1BD19', '#FFFFFF', '#5B58E0', '#28A456'];
export const prefersReducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function burst(big = false) {
  if (prefersReducedMotion()) return;
  const opts = { colors: COLORS, disableForReducedMotion: true, zIndex: 60 };
  confetti({ ...opts, particleCount: big ? 160 : 90, spread: 80, startVelocity: 45, origin: { y: 0.6 } });
  setTimeout(() => confetti({ ...opts, particleCount: big ? 80 : 40, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } }), 180);
  setTimeout(() => confetti({ ...opts, particleCount: big ? 80 : 40, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } }), 300);
}

export function rain(seconds = 4) {
  if (prefersReducedMotion()) return;
  const end = Date.now() + seconds * 1000;
  (function frame() {
    confetti({ particleCount: 4, angle: 60, spread: 55, origin: { x: 0 }, colors: COLORS, disableForReducedMotion: true });
    confetti({ particleCount: 4, angle: 120, spread: 55, origin: { x: 1 }, colors: COLORS, disableForReducedMotion: true });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
}

// ---- Sound: a tiny synthesized chime (no audio files, works offline). Off until the player taps.
let ctx: AudioContext | null = null;
export const soundEnabled = () => getItem('mm:sound') !== 'off';
export function setSound(on: boolean) { setItem('mm:sound', on ? 'on' : 'off'); }

function audio(): AudioContext | null {
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch { return null; }
}
/** Call from a user gesture (tap) so iOS allows audio later. */
export function unlockAudio() { if (soundEnabled()) audio(); }

export function chime(kind: 'success' | 'fail' | 'tick' = 'success') {
  if (!soundEnabled()) return;
  const a = audio(); if (!a) return;
  const notes = kind === 'success' ? [523.25, 659.25, 783.99, 1046.5] : kind === 'fail' ? [311.13, 233.08] : [880];
  const t0 = a.currentTime;
  notes.forEach((f, i) => {
    const o = a.createOscillator(); const g = a.createGain();
    o.type = kind === 'fail' ? 'triangle' : 'sine';
    o.frequency.value = f;
    const start = t0 + i * (kind === 'success' ? 0.09 : 0.14);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
    o.connect(g).connect(a.destination);
    o.start(start); o.stop(start + 0.4);
  });
}

export function vibrate(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
}
