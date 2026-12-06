import sharp from 'sharp';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { GameError } from './engine/types.js';

/**
 * Player profile photos.
 *
 * Safety: the server never stores the uploaded file. It checks the real file signature
 * (not the file name or the browser's claim), decodes it with a pixel limit, and re-encodes a
 * fresh 256×256 WebP. Re-encoding drops EXIF/GPS location data and anything hidden in the file.
 *
 * Privacy: photos are served only through signed, expiring links handed to people in the same
 * game (or a signed-in facilitator). The link reveals no player name or code.
 */

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (Vercel's request limit is 4.5 MB)
export const PHOTO_SIZE = 256;
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Identify JPG / PNG / WebP from the first bytes of the file. */
export function sniffImageType(buf: Buffer): (typeof ACCEPTED_TYPES)[number] | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

/** Validate and convert an upload into a small, clean, square WebP. */
export async function processPhoto(buf: Buffer): Promise<Buffer> {
  if (!buf?.length) throw new GameError('photo_empty', 'No photo was received. Please choose a photo again.');
  if (buf.length > MAX_UPLOAD_BYTES) throw new GameError('photo_too_large', 'That photo is too large. Please use one under 4 MB.', 413);
  if (!sniffImageType(buf)) throw new GameError('photo_type', 'Please use a JPG, PNG or WebP photo.', 415);
  try {
    return await sharp(buf, { limitInputPixels: 40_000_000, failOn: 'error', animated: false })
      .rotate() // respect phone camera orientation, then discard the metadata
      .resize(PHOTO_SIZE, PHOTO_SIZE, { fit: 'cover', position: 'attention' })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw new GameError('photo_unreadable', "We couldn't read that photo. Please try a different one.", 415);
  }
}

// ---- Signed links -----------------------------------------------------------------------------

const LINK_HOURS = 12;

function sign(secret: string, data: string) {
  return createHmac('sha256', secret).update(`photo:${data}`).digest('base64url').slice(0, 32);
}

/** A cache-friendly link (stable for an hour) that expires after ~12 hours. */
export function photoUrl(secret: string, participantId: string, version: number, now = Date.now()): string | null {
  if (!version) return null;
  const hour = 3_600_000;
  const exp = Math.floor(now / hour) * hour + LINK_HOURS * hour;
  return `/api/photos/${participantId}/${version}.webp?exp=${exp}&sig=${sign(secret, `${participantId}:${version}:${exp}`)}`;
}

export function verifyPhotoLink(secret: string, participantId: string, version: string, exp: string, sig: string, now = Date.now()) {
  if (!/^\d+$/.test(version) || !/^\d{10,15}$/.test(exp) || typeof sig !== 'string' || sig.length !== 32) return false;
  if (Number(exp) < now) return false;
  const expected = Buffer.from(sign(secret, `${participantId}:${version}:${exp}`));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
