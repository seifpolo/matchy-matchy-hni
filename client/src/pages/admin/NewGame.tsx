import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { AdminShell } from './AdminShell';
import { Banner } from '../../components/ui';
import { ACTIVE_CATEGORIES, CATEGORY_META, ShapeIcon } from '../../shapes/ShapeArt';

const PRESETS = [5, 10, 15];

export default function NewGame() {
  const nav = useNavigate();
  const [eventName, setEventName] = useState('Company Team Building');
  const [minutes, setMinutes] = useState(10);
  const [custom, setCustom] = useState(false);
  const [maxP, setMaxP] = useState('');
  const [cats, setCats] = useState<string[]>(ACTIVE_CATEGORIES);
  const [late, setLate] = useState(true);
  const [board, setBoard] = useState(true);
  const [hint, setHint] = useState<'off' | 'after_delay' | 'always'>('after_delay');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!cats.length) { setErr('Pick at least one shape category.'); return; }
    setBusy(true); setErr('');
    try {
      const s = await api<{ id: string }>('/admin/sessions', { body: {
        eventName, durationMinutes: minutes,
        settings: { maxParticipants: maxP ? Number(maxP) : null, categories: cats.length === ACTIVE_CATEGORIES.length ? [] : cats, allowLateJoin: late, leaderboardVisible: board, hintMode: hint },
      } });
      nav(`/admin/games/${s.id}`);
    } catch (ex) { setErr((ex as Error).message); setBusy(false); }
  }

  const toggle = (c: string) => setCats((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));

  return (
    <AdminShell title="Create new game">
      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <div className="panel space-y-5 p-6">
          {err && <Banner tone="error">{err}</Banner>}
          <div className="space-y-1.5">
            <label htmlFor="ev">Event name</label>
            <input id="ev" className="field" required maxLength={80} value={eventName} onChange={(e) => setEventName(e.target.value)} />
          </div>
          <fieldset className="space-y-2">
            <legend >Game length</legend>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((m) => (
                <button type="button" key={m} aria-pressed={!custom && minutes === m} onClick={() => { setCustom(false); setMinutes(m); }}
                  className={`btn btn-sm ${!custom && minutes === m ? 'bg-magenta text-white' : 'bg-paper border-2 border-ink/15'}`}>{m} minutes</button>
              ))}
              <button type="button" aria-pressed={custom} onClick={() => setCustom(true)} className={`btn btn-sm ${custom ? 'bg-magenta text-white' : 'bg-paper border-2 border-ink/15'}`}>Custom</button>
            </div>
            {custom && (
              <label className="flex items-center gap-2">
                <input type="number" min={0.5} max={240} step={0.5} className="field w-32" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="Custom minutes" />
                <span >minutes</span>
              </label>
            )}
          </fieldset>
          <div className="space-y-1.5">
            <label htmlFor="max" >Maximum players <span className="text-ink-soft">(optional)</span></label>
            <input id="max" type="number" min={2} max={2000} className="field w-40" placeholder="No limit" value={maxP} onChange={(e) => setMaxP(e.target.value)} />
          </div>
          <Toggle checked={late} onChange={setLate} label="Allow late joining" help="People who arrive after the start get a shape straight away." />
          <Toggle checked={board} onChange={setBoard} label="Show the leaderboard on phones" help="When off, players only see their own score until the end." />
          <fieldset className="space-y-2">
            <legend >Partner hint</legend>
            {([['after_delay', 'After 45 seconds without a match, show the player the name and photo of the person holding their matching shape'], ['off', 'No hints — players find their match on their own']] as const).map(([v, l]) => (
              <label key={v} className="flex items-start gap-2"><input type="radio" name="hint" className="mt-1 h-4 w-4 accent-[#91195A]" checked={hint === v} onChange={() => setHint(v)} /><span>{l}</span></label>
            ))}
          </fieldset>
        </div>

        <div className="panel space-y-4 p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">Shape categories</h2>
            <button type="button" className="text-base underline underline-offset-4" onClick={() => setCats(cats.length ? [] : ACTIVE_CATEGORIES)}>{cats.length ? 'Clear all' : 'Select all'}</button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {ACTIVE_CATEGORIES.map((id) => [id, CATEGORY_META[id]] as const).map(([id, m]) => (
              <label key={id} className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 ${cats.includes(id) ? 'border-magenta bg-magenta-tint' : 'border-ink/10 opacity-60'}`}>
                <input type="checkbox" className="h-4 w-4 accent-[#91195A]" checked={cats.includes(id)} onChange={() => toggle(id)} />
                <ShapeIcon icon={m.icon} category={id} size={28} strokeWidth={2} />
                <span >{m.name}</span>
              </label>
            ))}
          </div>
          <p className="text-ink-soft">{ACTIVE_CATEGORIES.length} categories · every shape has one clear partner, like Lock and Key.</p>
          <button className="btn-grape w-full py-4 text-xl" disabled={busy}>{busy ? 'Creating…' : 'Create game'}</button>
        </div>
      </form>
    </AdminShell>
  );
}

function Toggle({ checked, onChange, label, help }: { checked: boolean; onChange: (v: boolean) => void; label: string; help: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-1 h-5 w-5 accent-[#91195A]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span><span className="block">{label}</span><span className="text-sm text-ink-soft">{help}</span></span>
    </label>
  );
}
