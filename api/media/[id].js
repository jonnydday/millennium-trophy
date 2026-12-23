import { API, authorization, folderListing, isConfigured } from '../../lib/drive.js';
import { canPlay, piece, withoutCameraDetails } from '../../lib/media.js';

const SIZES = new Set(['480', '1600']);
const missing = (status) => new Response('Not available', { status, headers: { 'cache-control': 'no-store' } });

// Google resizes the picture and turns iPhone HEIC photos into a format every
// browser shows. Vercel keeps each one for a month, so most views never reach Google.
async function picture(file, asked) {
  if (!file.thumbnailLink) return missing(404);
  const size = SIZES.has(asked) ? asked : '480';
  const res = await fetch(file.thumbnailLink.replace(/=s\d+$/, `=s${size}`), { headers: await authorization() });
  if (!res.ok) return missing(502);
  return new Response(withoutCameraDetails(Buffer.from(await res.arrayBuffer())), {
    headers: {
      'content-type': res.headers.get('content-type') || 'image/jpeg',
      'cache-control': 'public, max-age=86400, s-maxage=2592000',
    },
  });
}

async function video(file, range) {
  if (!canPlay(file)) return missing(404);
  const size = Number(file.size);
  const part = piece(range, size);
  if (!part) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  const span = `${part.from}-${part.to}`;
  const res = await fetch(`${API}/${file.id}?alt=media&supportsAllDrives=true`, {
    headers: { ...(await authorization()), range: `bytes=${span}` },
  });
  if (res.status !== 206) return missing(502);
  return new Response(await res.arrayBuffer(), {
    status: 206,
    headers: {
      // iPhone .mov files play in more browsers when labelled as MP4.
      'content-type': file.mimeType === 'video/quicktime' ? 'video/mp4' : file.mimeType,
      'content-range': `bytes ${span}/${size}`,
      'accept-ranges': 'bytes',
      'cache-control': 'private, max-age=3600',
    },
  });
}

// GET /api/media/<file id>?size=480|1600 -> a picture of the photo or video still.
// GET /api/media/<file id>?play=1        -> the video, in pieces.
export async function GET(request) {
  if (!isConfigured()) return missing(404);
  const url = new URL(request.url);
  const id = url.pathname.split('/').pop();
  try {
    // Only files in the trophy folder are served.
    const file = (await folderListing()).items.find((f) => f.id === id);
    if (!file) return missing(404);
    return url.searchParams.has('play')
      ? await video(file, request.headers.get('range'))
      : await picture(file, url.searchParams.get('size'));
  } catch (err) {
    console.error(err);
    return missing(502);
  }
}
