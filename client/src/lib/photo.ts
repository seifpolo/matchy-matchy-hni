/**
 * Prepares a profile photo on the phone before upload: checks the type, then crops it to a square
 * and shrinks it to 512 px. A 6 MB camera photo becomes ~60 KB, so uploads are fast on event Wi-Fi.
 * The server checks and re-encodes it again; this step is only for speed and convenience.
 */
export const ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX_ORIGINAL_BYTES = 20 * 1024 * 1024;
const SIZE = 512;

export class PhotoError extends Error {}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions); } catch { /* fall back */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function preparePhoto(file: File): Promise<Blob> {
  // iPhones convert camera photos to JPEG for this kind of upload; we still accept only these types.
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new PhotoError('Please choose a JPG, PNG or WebP photo.');
  if (file.size > MAX_ORIGINAL_BYTES) throw new PhotoError('That photo is too large. Please choose one under 20 MB.');
  let img: ImageBitmap | HTMLImageElement;
  try { img = await decode(file); } catch { throw new PhotoError("We couldn't open that photo. Please try another one."); }
  const w = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const h = 'naturalHeight' in img ? img.naturalHeight : img.height;
  if (!w || !h) throw new PhotoError("We couldn't open that photo. Please try another one.");
  const side = Math.min(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new PhotoError('Your browser cannot prepare photos. You can join without one.');
  ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
  if ('close' in img) img.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.86));
  if (!blob) throw new PhotoError('Your browser cannot prepare photos. You can join without one.');
  return blob;
}

export async function uploadPhoto(token: string, blob: Blob): Promise<{ photoUrl: string | null }> {
  let res: Response;
  try {
    res = await fetch('/api/play/photo', { method: 'POST', headers: { 'content-type': blob.type || 'image/jpeg', authorization: `Bearer ${token}` }, body: blob });
  } catch {
    throw new PhotoError('No connection — your photo was not uploaded.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new PhotoError(data?.message ?? 'Your photo could not be uploaded.');
  return data;
}

export async function deletePhoto(token: string) {
  await fetch('/api/play/photo', { method: 'DELETE', headers: { authorization: `Bearer ${token}`, 'x-matchy': '1' } });
}
