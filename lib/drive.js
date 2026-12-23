// Reads the shared Google Drive folder. The folder is set to "anyone with the
// link can view", so a plain API key is enough and no Google password is stored.
//
// Folder layout: one folder per trip inside the shared folder, with a name that
// starts with the year ("2004 Cork"). Folders inside those are included too.

const API = 'https://www.googleapis.com/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const MAX_DEPTH = 4;
const PARENTS_PER_QUERY = 25;
const KEEP_MS = 5 * 60 * 1000;

export const isConfigured = () => Boolean(process.env.GOOGLE_API_KEY && process.env.DRIVE_FOLDER_ID);

async function listChildren(parents) {
  const files = [];
  let pageToken = '';
  do {
    const url = new URL(API);
    url.search = new URLSearchParams({
      key: process.env.GOOGLE_API_KEY,
      q: `(${parents.map((id) => `'${id}' in parents`).join(' or ')}) and trashed = false`,
      fields: 'nextPageToken, files(id, name, description, mimeType, parents, createdTime, thumbnailLink, imageMediaMetadata(time))',
      pageSize: '1000',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      ...(pageToken && { pageToken }),
    });
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Google Drive listing failed (${res.status})`);
    const page = await res.json();
    files.push(...page.files);
    pageToken = page.nextPageToken || '';
  } while (pageToken);
  return files;
}

// Every photo and video under the shared folder, each tagged with its trip year.
async function readFolder() {
  const items = [];
  let level = new Map([[process.env.DRIVE_FOLDER_ID, null]]); // folder id -> year
  for (let depth = 0; depth < MAX_DEPTH && level.size; depth++) {
    const next = new Map();
    const ids = [...level.keys()];
    for (let i = 0; i < ids.length; i += PARENTS_PER_QUERY) {
      for (const f of await listChildren(ids.slice(i, i + PARENTS_PER_QUERY))) {
        const inherited = level.get(f.parents?.find((p) => level.has(p))) ?? null;
        if (f.mimeType === FOLDER) {
          next.set(f.id, inherited ?? (Number(f.name.match(/^\s*(20\d\d)\b/)?.[1]) || null));
        } else if (/^(image|video)\//.test(f.mimeType)) {
          items.push({ ...f, year: inherited });
        }
      }
    }
    level = next;
  }
  return items;
}

// The listing is remembered for five minutes so page views do not each hit Google.
let remembered = null;
export async function folderItems() {
  if (remembered && Date.now() - remembered.at < KEEP_MS) return remembered.items;
  remembered = { at: Date.now(), items: await readFolder() };
  return remembered.items;
}
