import { folderItems, isConfigured } from '../../lib/drive.js';

const SIZES = new Set(['480', '1600']);
const missing = (status) => new Response('Picture unavailable', { status, headers: { 'cache-control': 'no-store' } });

// GET /api/media/<file id>?size=480|1600 -> a picture of the photo or video still.
// Google resizes it and turns iPhone HEIC photos into a format every browser shows.
// Vercel keeps each picture for a month, so most views never reach Google.
export async function GET(request) {
  if (!isConfigured()) return missing(404);
  const url = new URL(request.url);
  const id = url.pathname.split('/').pop();
  try {
    // Only files in the trophy folder are served.
    const file = (await folderItems()).find((f) => f.id === id);
    if (!file?.thumbnailLink) return missing(404);
    const size = SIZES.has(url.searchParams.get('size')) ? url.searchParams.get('size') : '480';
    const res = await fetch(file.thumbnailLink.replace(/=s\d+$/, `=s${size}`));
    if (!res.ok) return missing(502);
    return new Response(await res.arrayBuffer(), {
      headers: {
        'content-type': res.headers.get('content-type') || 'image/jpeg',
        'cache-control': 'public, max-age=86400, s-maxage=2592000',
      },
    });
  } catch (err) {
    console.error(err);
    return missing(502);
  }
}
