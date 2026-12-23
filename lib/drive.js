// Reads the shared Google Drive folder. The folder stays private: it is shared
// with friends, and with a Google service account that lets the site look in.
//
// Folder layout: one folder per trip inside the shared folder, with a name that
// starts with the year ("2004 Cork"). Folders inside those are included too.

import { createSign } from 'node:crypto';

export const API = 'https://www.googleapis.com/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const MAX_DEPTH = 4;
const PARENTS_PER_QUERY = 25;
const KEEP_MS = 5 * 60 * 1000;

export const isConfigured = () => Boolean(process.env.GOOGLE_SERVICE_ACCOUNT && process.env.DRIVE_FOLDER_ID);

// A short-lived pass to read the folder, made from the service account's key file.
let pass = null;
export async function authorization() {
  const now = Math.floor(Date.now() / 1000);
  if (!pass || pass.expires < now + 60) {
    const account = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT);
    const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const claim = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/drive.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })}`;
    const signature = createSign('RSA-SHA256').update(claim).sign(account.private_key, 'base64url');
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${claim}.${signature}`,
      }),
    });
    if (!res.ok) throw new Error(`Google sign-in failed (${res.status})`);
    const data = await res.json();
    pass = { value: data.access_token, expires: now + data.expires_in };
  }
  return { authorization: `Bearer ${pass.value}` };
}

async function listChildren(parents) {
  const files = [];
  let pageToken = '';
  do {
    const url = new URL(API);
    url.search = new URLSearchParams({
      q: `(${parents.map((id) => `'${id}' in parents`).join(' or ')}) and trashed = false`,
      fields: 'nextPageToken, files(id, name, description, mimeType, size, parents, createdTime, thumbnailLink, imageMediaMetadata(time))',
      pageSize: '1000',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      ...(pageToken && { pageToken }),
    });
    const res = await fetch(url, { headers: await authorization() });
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
