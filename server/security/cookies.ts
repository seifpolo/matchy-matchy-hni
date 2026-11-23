export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k || k in out) continue;
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignore malformed */ }
  }
  return out;
}

export function serializeCookie(name: string, value: string, o: { httpOnly?: boolean; secure?: boolean; sameSite?: 'lax' | 'strict'; path?: string; expires?: Date; maxAge?: number }) {
  let s = `${name}=${encodeURIComponent(value)}; Path=${o.path ?? '/'}`;
  if (o.expires) s += `; Expires=${o.expires.toUTCString()}`;
  if (o.maxAge !== undefined) s += `; Max-Age=${o.maxAge}`;
  if (o.httpOnly) s += '; HttpOnly';
  if (o.secure) s += '; Secure';
  if (o.sameSite) s += `; SameSite=${o.sameSite === 'lax' ? 'Lax' : 'Strict'}`;
  return s;
}
