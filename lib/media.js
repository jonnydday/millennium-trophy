// Vercel's free plan allows a limited amount of data a month, and long videos
// would use it up, so those show as a still instead.
const MAX_VIDEO_BYTES = 150_000_000;
const PIECE_BYTES = 4_000_000; // Vercel caps a reply at 4.5 MB

export const canPlay = (file) =>
  file.mimeType.startsWith('video/') && Number(file.size) > 0 && Number(file.size) <= MAX_VIDEO_BYTES;

// The part of a video to send for a Range header, or null if it asks for nothing valid.
export function piece(range, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const asked = m[1] && m[2] ? Number(m[2]) : size - 1;
  const to = Math.min(asked, size - 1, from + PIECE_BYTES - 1);
  return from <= to ? { from, to } : null;
}

// Drops the blocks of a JPEG that hold camera details, including where it was taken.
export function withoutCameraDetails(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  const kept = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff && bytes[at + 1] !== 0xda) {
    const end = at + 2 + bytes.readUInt16BE(at + 2);
    if (![0xe1, 0xed].includes(bytes[at + 1])) kept.push(bytes.subarray(at, end));
    at = end;
  }
  kept.push(bytes.subarray(at));
  return Buffer.concat(kept);
}
