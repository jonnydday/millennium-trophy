// Courses added on the site, kept in one small file in Vercel Blob storage:
// { "2026": [{ "name": "Secret Valley", "rounds": 1 }] }
import { get, put } from '@vercel/blob';

const FILE = 'courses.json';

export const blobStore = {
  ready: () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN),
  async read() {
    const found = await get(FILE, { access: 'private', useCache: false });
    if (!found) return { all: {}, version: null };
    return { all: await new Response(found.stream).json(), version: found.blob.etag };
  },
  // Refused by the store if someone else saved since `version` was read.
  write: (all, version) => put(FILE, JSON.stringify(all), {
    access: 'private',
    contentType: 'application/json',
    ...(version && { allowOverwrite: true, ifMatch: version }),
  }),
};

// The course list from a request, or null if it is not one.
export function cleanEntry(body) {
  if (!Number.isInteger(body?.year) || body.year < 2000 || body.year > 2099) return null;
  if (!Array.isArray(body.courses) || body.courses.length > 20) return null;
  const courses = [];
  for (const c of body.courses) {
    const name = typeof c?.name === 'string' ? c.name.trim() : '';
    if (!name || name.length > 80) return null;
    if (c.rounds !== undefined && !(Number.isInteger(c.rounds) && c.rounds > 0 && c.rounds < 10)) return null;
    courses.push(c.rounds ? { name, rounds: c.rounds } : { name });
  }
  return { year: body.year, courses };
}

// Anyone can read the courses. Saving needs the group code (EDIT_CODE).
export function handlers(store) {
  const reply = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
  const ready = () => store.ready() && Boolean(process.env.EDIT_CODE);
  return {
    async GET() {
      if (!ready()) return reply({ error: 'Not set up' }, 404);
      return reply((await store.read()).all);
    },
    async PUT(request) {
      if (!ready()) return reply({ error: 'Not set up' }, 404);
      if (request.headers.get('x-group-code') !== encodeURIComponent(process.env.EDIT_CODE)) {
        return reply({ error: 'Wrong group code' }, 403);
      }
      const entry = cleanEntry(await request.json().catch(() => null));
      if (!entry) return reply({ error: 'Bad course list' }, 400);
      const { all, version } = await store.read();
      await store.write({ ...all, [entry.year]: entry.courses }, version);
      return reply({ saved: true });
    },
  };
}
