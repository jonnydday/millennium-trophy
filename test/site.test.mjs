import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { trips } = JSON.parse(fs.readFileSync(new URL('../public/data/trips.json', import.meta.url)));

test('every year from 2000 appears once, in order, with a valid winner', () => {
  trips.forEach((t, i) => {
    assert.equal(t.year, 2000 + i);
    assert.ok(['North', 'South', 'Halved'].includes(t.winner), `${t.year}`);
  });
});

test('the record matches the known total for 2000 to 2026', () => {
  const known = trips.filter((t) => t.year <= 2026);
  assert.equal(known.filter((t) => t.winner === 'North').length, 16);
  assert.equal(known.filter((t) => t.winner === 'South').length, 11);
});

// A stand-in for Google: a small folder tree and pictures.
const folder = 'application/vnd.google-apps.folder';
const tree = [
  { id: 'cork', name: '2004 Cork', mimeType: folder, parents: ['root'] },
  { id: 'bobs', name: "Bob's phone", mimeType: folder, parents: ['cork'] },
  { id: 'misc', name: 'Misc', mimeType: folder, parents: ['root'] },
  { id: 'p1', name: 'a.heic', mimeType: 'image/heif', parents: ['cork'], thumbnailLink: 'https://lh3.example.test/p1=s220' },
  { id: 'v1', name: 'b.mov', mimeType: 'video/quicktime', parents: ['bobs'], thumbnailLink: 'https://lh3.example.test/v1=s220' },
  { id: 'p2', name: 'c.jpg', mimeType: 'image/jpeg', parents: ['misc'] },
  { id: 'doc', name: 'notes.pdf', mimeType: 'application/pdf', parents: ['cork'] },
];
const calls = [];
globalThis.fetch = async (input) => {
  const url = new URL(input);
  calls.push(url);
  if (!url.searchParams.has('q')) return new Response('jpeg', { headers: { 'content-type': 'image/jpeg' } });
  assert.equal(url.searchParams.get('key'), 'test-key');
  const parents = [...url.searchParams.get('q').matchAll(/'([^']+)' in parents/g)].map((m) => m[1]);
  return Response.json({ files: tree.filter((f) => parents.includes(f.parents[0])) });
};
const photos = await import('../api/photos.js');
const media = await import('../api/media/[id].js');
const { cleanEntry, handlers } = await import('../lib/courses.js');
const picture = (id, size) => media.GET(new Request(`https://site.test/api/media/${id}?size=${size}`));

test('the site says so when no folder is connected', async () => {
  assert.equal((await (await photos.GET()).json()).connected, false);
  assert.equal((await picture('p1', 480)).status, 404);
});

test('photos are grouped by the year folder they sit in, at any depth', async () => {
  Object.assign(process.env, { GOOGLE_API_KEY: 'test-key', DRIVE_FOLDER_ID: 'root' });
  const text = await (await photos.GET()).text();
  assert.ok(!text.includes('test-key'));
  assert.deepEqual(JSON.parse(text).items.map((i) => [i.id, i.year, i.video]).sort(), [
    ['p1', 2004, false], ['p2', null, false], ['v1', 2004, true],
  ]);
});

test('pictures come back at the size asked for, and only from the trophy folder', async () => {
  assert.equal((await picture('p1', 1600)).status, 200);
  assert.equal(calls.at(-1).href, 'https://lh3.example.test/p1=s1600');
  await picture('p1', 9999);
  assert.equal(calls.at(-1).href, 'https://lh3.example.test/p1=s480');
  assert.equal((await picture('secret', 480)).status, 404);
});

const saved = { all: {}, version: null };
const courses = handlers({
  ready: () => true,
  read: async () => ({ ...saved }),
  write: async (all, version) => {
    assert.equal(version, saved.version);
    Object.assign(saved, { all, version: `v${Object.keys(all).length}` });
  },
});
const put = (body, code) => courses.PUT(new Request('https://site.test/api/courses', {
  method: 'PUT', headers: { 'x-group-code': code }, body: JSON.stringify(body),
}));

test('courses cannot be read or saved until a group code is set', async () => {
  assert.equal((await courses.GET()).status, 404);
  assert.equal((await put({ year: 2004, courses: [] }, 'undefined')).status, 404);
});

test('courses are saved per year with the group code, and refused without it', async () => {
  process.env.EDIT_CODE = 'mulligan';
  const cork = { year: 2004, courses: [{ name: 'Test Links', rounds: 2 }] };
  assert.equal((await put(cork, 'wrong')).status, 403);
  assert.deepEqual(saved.all, {});
  assert.equal((await put(cork, 'mulligan')).status, 200);
  assert.equal((await put({ year: 2005, courses: [] }, 'mulligan')).status, 200);
  assert.deepEqual(await (await courses.GET()).json(), { 2004: cork.courses, 2005: [] });
});

test('badly formed course lists are refused', async () => {
  for (const body of [{ year: 1999, courses: [] }, { year: 2004, courses: [{ name: '' }] }, { year: 2004, courses: 'x' }, null]) {
    assert.equal(cleanEntry(body), null);
    assert.equal((await put(body, 'mulligan')).status, 400);
  }
});
