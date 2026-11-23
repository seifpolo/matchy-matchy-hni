import { CATEGORIES, LIBRARY, type RawPair } from './library.js';

export interface ShapeDef { id: string; name: string; icon: string | null }
export interface PairDef { id: string; category: string; a: ShapeDef; b: ShapeDef }

/** Normalise a display name to a stable identity: case, accents, spacing and punctuation-insensitive. */
export function normalizeShapeId(name: string): string {
  return name
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function cleanDisplayName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

export function pairIdFor(aId: string, bId: string): string {
  return `pair_${aId}__${bId}`;
}

export class LibraryConflictError extends Error {
  constructor(public conflicts: string[]) {
    super(`Shape library conflicts:\n - ${conflicts.join('\n - ')}`);
  }
}

/**
 * Validate a set of pairs: every shape identity appears in exactly one pair, no pair matches
 * a shape to itself, names are non-empty and categories are known. Throws on any conflict.
 */
export function validatePairs(
  pairs: { category: string; a: { name: string; icon: string | null }; b: { name: string; icon: string | null } }[],
  knownCategories: string[] = Object.keys(CATEGORIES),
): PairDef[] {
  const conflicts: string[] = [];
  const owner = new Map<string, string>();
  const out: PairDef[] = [];
  for (const p of pairs) {
    const aName = cleanDisplayName(p.a.name);
    const bName = cleanDisplayName(p.b.name);
    const aId = normalizeShapeId(aName);
    const bId = normalizeShapeId(bName);
    const label = `${aName} ↔ ${bName}`;
    if (!aId || !bId) { conflicts.push(`${label}: empty shape name`); continue; }
    if (aId === bId) { conflicts.push(`${label}: a shape cannot match itself`); continue; }
    if (!knownCategories.includes(p.category)) conflicts.push(`${label}: unknown category "${p.category}"`);
    for (const id of [aId, bId]) {
      const prev = owner.get(id);
      if (prev) conflicts.push(`"${id}" appears in both [${prev}] and [${label}]`);
      else owner.set(id, label);
    }
    out.push({
      id: pairIdFor(aId, bId),
      category: p.category,
      a: { id: aId, name: aName, icon: p.a.icon },
      b: { id: bId, name: bName, icon: p.b.icon },
    });
  }
  if (conflicts.length) throw new LibraryConflictError(conflicts);
  return out;
}

export function validateLibrary(lib: RawPair[] = LIBRARY): PairDef[] {
  return validatePairs(lib.map(([category, a, b]) => ({
    category, a: { name: a[0], icon: a[1] }, b: { name: b[0], icon: b[1] },
  })));
}
