/** localStorage wrapped so private-mode browsers or blocked storage never crash the game. */
const mem = new Map<string, string>();

export function getItem(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return mem.get(key) ?? null; }
}
export function setItem(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { mem.set(key, value); }
}
export function removeItem(key: string) {
  try { localStorage.removeItem(key); } catch { mem.delete(key); }
}

export interface PlayerSession { token: string; nonce: string; name: string; participantId: string }

const key = (code: string) => `mm:player:${code.toUpperCase()}`;

export function loadPlayer(code: string): Partial<PlayerSession> | null {
  const raw = getItem(key(code));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
export function savePlayer(code: string, p: Partial<PlayerSession>) {
  setItem(key(code), JSON.stringify({ ...(loadPlayer(code) ?? {}), ...p }));
}
export function clearPlayer(code: string) { removeItem(key(code)); }
