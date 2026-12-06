import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { AdminShell } from './AdminShell';
import { Banner, Spinner } from '../../components/ui';
import { ACTIVE_CATEGORIES, CATEGORY_META, ShapeIcon } from '../../shapes/ShapeArt';
import { ICONS } from '../../shapes/iconMap';

interface Pair { id: string; category: string; enabled: boolean; builtin: boolean; used: boolean; retired: boolean; a: { id: string; name: string; icon: string | null }; b: { id: string; name: string; icon: string | null } }

export default function Shapes() {
  const [pairs, setPairs] = useState<Pair[] | null>(null);
  const [filter, setFilter] = useState('');
  const [cat, setCat] = useState('all');
  const [showRetired, setShowRetired] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);
  const load = () => api<{ pairs: Pair[] }>('/admin/shapes').then((r) => setPairs(r.pairs));
  useEffect(() => { load(); }, []);

  const shown = useMemo(() => (pairs ?? []).filter((p) =>
    (showRetired ? p.retired : !p.retired) &&
    (cat === 'all' || p.category === cat) &&
    (!filter || `${p.a.name} ${p.b.name}`.toLowerCase().includes(filter.toLowerCase()))), [pairs, filter, cat, showRetired]);

  async function toggle(p: Pair) {
    setPairs((cur) => cur!.map((x) => (x.id === p.id ? { ...x, enabled: !p.enabled } : x)));
    try { await api(`/admin/shapes/${encodeURIComponent(p.id)}`, { method: 'PATCH', body: { enabled: !p.enabled } }); }
    catch (e) { setMsg({ tone: 'error', text: (e as Error).message }); load(); }
  }
  async function del(p: Pair) {
    if (!window.confirm(`Delete ${p.a.name} ↔ ${p.b.name}? This cannot be undone.`)) return;
    try { await api(`/admin/shapes/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); load(); }
    catch (e) { setMsg({ tone: 'error', text: (e as Error).message }); }
  }

  return (
    <AdminShell title="Shape library">
      <p className="-mt-3 mb-6 max-w-2xl text-ink-soft">Every shape has exactly one partner. Switched-off pairs are never dealt in new games. Pairs that have been played can be switched off but not deleted, so past results stay intact. Version 2 retired the hard-to-recognise version-1 pairs; they are kept for history.</p>
      {msg && <div className="mb-4"><Banner tone={msg.tone}>{msg.text}</Banner></div>}
      <AddPair onAdded={(t) => { setMsg({ tone: 'info', text: t }); load(); }} onError={(t) => setMsg({ tone: 'error', text: t })} />

      <div className="mb-4 mt-8 flex flex-wrap items-center gap-3">
        <input className="field max-w-xs py-2 text-base" placeholder="Search shapes" aria-label="Search shapes" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <select className="field max-w-xs py-2 text-base" aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="all">All categories</option>
          {Object.entries(CATEGORY_META).filter(([, m]) => showRetired || !m.retired).map(([id, m]) => <option key={id} value={id}>{m.name}</option>)}
        </select>
        <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#91195A]" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} /> Show retired pairs</label>
        {pairs && <span className="text-ink-soft">{shown.length} shown · {pairs.filter((p) => p.enabled && !p.retired).length} pairs in play</span>}
      </div>
      {!pairs ? <Spinner /> : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((p) => (
            <li key={p.id} className={`panel flex items-center gap-3 p-3 ${p.enabled ? '' : 'opacity-50'}`}>
              <ShapeIcon icon={p.a.icon} category={p.category} size={40} strokeWidth={2} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{p.a.name} <span className="text-ink-faint">↔</span> {p.b.name}</span>
                <span className="text-sm text-ink-soft">{CATEGORY_META[p.category]?.name ?? p.category}{p.builtin ? '' : ' · custom'}{p.retired ? ' · retired' : ''}</span>
              </span>
              <ShapeIcon icon={p.b.icon} category={p.category} size={40} strokeWidth={2} />
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-[#91195A]" checked={p.enabled} disabled={p.retired} onChange={() => toggle(p)} aria-label={`${p.enabled ? 'Disable' : 'Enable'} ${p.a.name} and ${p.b.name}`} />
              </label>
              {!p.used && <button className="rounded-lg p-1 text-ink-soft hover:text-magenta" onClick={() => del(p)} aria-label={`Delete ${p.a.name} and ${p.b.name}`}><Trash2 size={16} /></button>}
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}

function AddPair({ onAdded, onError }: { onAdded: (t: string) => void; onError: (t: string) => void }) {
  const [category, setCategory] = useState('objects');
  const [a, setA] = useState({ name: '', icon: '' });
  const [b, setB] = useState({ name: '', icon: '' });
  const icons = useMemo(() => Object.keys(ICONS).sort(), []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/admin/shapes', { body: { category, a: { name: a.name, icon: a.icon || null }, b: { name: b.name, icon: b.icon || null } } });
      onAdded(`Added ${a.name} ↔ ${b.name}.`);
      setA({ name: '', icon: '' }); setB({ name: '', icon: '' });
    } catch (ex) { onError((ex as Error).message); }
  }
  const side = (label: string, v: typeof a, set: typeof setA) => (
    <fieldset className="flex items-end gap-2">
      <legend className="sr-only">{label}</legend>
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-mist"><ShapeIcon icon={v.icon || null} category={category} size={32} strokeWidth={2} /></span>
      <label className="flex-1 space-y-1"><span className="text-sm">{label}</span>
        <input className="field py-2 text-base" required maxLength={40} value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} /></label>
      <label className="w-40 space-y-1"><span className="text-sm">Icon</span>
        <select className="field py-2 text-base" value={v.icon} onChange={(e) => set({ ...v, icon: e.target.value })}>
          <option value="">Text card</option>
          {icons.map((i) => <option key={i} value={i}>{i}</option>)}
        </select></label>
    </fieldset>
  );
  return (
    <form onSubmit={submit} className="panel grid gap-4 p-5 lg:grid-cols-[auto_1fr_1fr_auto] lg:items-end">
      <label className="space-y-1"><span className="text-sm">Category</span>
        <select className="field py-2 text-base" value={category} onChange={(e) => setCategory(e.target.value)}>
          {ACTIVE_CATEGORIES.map((id) => <option key={id} value={id}>{CATEGORY_META[id].name}</option>)}
        </select></label>
      {side('Shape A', a, setA)}
      {side('Shape B (its only match)', b, setB)}
      <button className="btn-grape">Add pair</button>
    </form>
  );
}
