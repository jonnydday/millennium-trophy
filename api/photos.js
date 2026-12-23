import { canPlay } from '../lib/media.js';
import { folderListing, isConfigured, SetupProblem } from '../lib/drive.js';

// GET /api/photos -> every photo and video, grouped on the page by year.
export async function GET() {
  if (!isConfigured()) {
    return Response.json({ connected: false, items: [] }, { headers: { 'cache-control': 'no-store' } });
  }
  try {
    const { items: files, years } = await folderListing();
    const items = files.map((f) => ({
      id: f.id,
      year: f.year,
      video: f.mimeType.startsWith('video/'),
      caption: f.description || '',
      playable: canPlay(f),
      taken: f.imageMediaMetadata?.time || f.createdTime,
      hasPicture: Boolean(f.thumbnailLink),
    }));
    return Response.json(
      { connected: true, folder: `https://drive.google.com/drive/folders/${process.env.DRIVE_FOLDER_ID}`, years, items },
      { headers: { 'cache-control': 'public, max-age=60, s-maxage=300' } },
    );
  } catch (err) {
    console.error(err);
    return Response.json(
      { connected: true, error: err instanceof SetupProblem ? err.message : 'Google Drive could not be reached', items: [] },
      { status: 502, headers: { 'cache-control': 'no-store' } },
    );
  }
}
