import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createVerify, generateKeyPairSync } from 'node:crypto';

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

// A stand-in for Google: a sign-in, a small folder tree, pictures and a video.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = JSON.stringify({
  client_email: 'site@example.test',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
});
const video = Buffer.alloc(9_000_000, 7);
// A JPEG with a camera-details block (holding a location) and a colour profile.
const block = (marker, text) => Buffer.concat([Buffer.from([0xff, marker, 0, text.length + 2]), Buffer.from(text)]);
const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8]), block(0xe1, 'Exif GPS 51.9'), block(0xe2, 'ICC_PROFILE'),
  Buffer.from([0xff, 0xda, 0, 2]), Buffer.from('pixels'), Buffer.from([0xff, 0xd9]),
]);
const folder = 'application/vnd.google-apps.folder';
const tree = [
  { id: 'cork', name: '2004 Cork', mimeType: folder, parents: ['root'] },
  { id: 'bobs', name: "Bob's phone", mimeType: folder, parents: ['cork'] },
  { id: 'misc', name: 'Misc', mimeType: folder, parents: ['root'] },
  { id: 'p1', name: 'a.heic', mimeType: 'image/heif', parents: ['cork'], thumbnailLink: 'https://lh3.example.test/p1=s220' },
  { id: 'v1', name: 'b.mov', mimeType: 'video/quicktime', size: String(video.length), parents: ['bobs'], thumbnailLink: 'https://lh3.example.test/v1=s220' },
  { id: 'p2', name: 'c.jpg', mimeType: 'image/jpeg', parents: ['misc'] },
  { id: 'v2', name: 'long.mp4', mimeType: 'video/mp4', size: '900000000', parents: ['cork'], thumbnailLink: 'https://lh3.example.test/v2=s220' },
  { id: 'doc', name: 'notes.pdf', mimeType: 'application/pdf', parents: ['cork'] },
];
const calls = [];
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  calls.push(url);
  if (url.host === 'oauth2.googleapis.com') {
    const [head, claim, signature] = init.body.get('assertion').split('.');
    assert.ok(createVerify('RSA-SHA256').update(`${head}.${claim}`).verify(publicKey, signature, 'base64url'));
    return Response.json({ access_token: 'pass', expires_in: 3600 });
  }
  assert.equal(init.headers.authorization, 'Bearer pass');
  if (url.searchParams.get('alt') === 'media') {
    const [from, to] = init.headers.range.match(/\d+/g).map(Number);
    return new Response(video.subarray(from, to + 1), { status: 206 });
  }
  if (url.pathname === '/drive/v3/files/root') return Response.json({ mimeType: folder });
  if (url.pathname.startsWith('/drive/v3/files/')) return new Response('', { status: 404 });
  if (!url.searchParams.has('q')) return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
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

test('a badly pasted key is reported without quoting it', async () => {
  Object.assign(process.env, { GOOGLE_SERVICE_ACCOUNT: 'SECRET{', DRIVE_FOLDER_ID: 'root' });
  const text = await (await photos.GET()).text();
  assert.match(text, /not the whole JSON key/);
  assert.ok(!text.includes('SECRET'));
});

test('the site says so when the folder is not shared with it', async () => {
  Object.assign(process.env, { GOOGLE_SERVICE_ACCOUNT: account, DRIVE_FOLDER_ID: 'private' });
  const res = await photos.GET();
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /not shared with the site/);
});

test('photos are grouped by the year folder they sit in, at any depth', async () => {
  Object.assign(process.env, { GOOGLE_SERVICE_ACCOUNT: account, DRIVE_FOLDER_ID: 'root' });
  const text = await (await photos.GET()).text();
  assert.ok(!/pass|example\.test|heic/.test(text), 'no keys, Google links or file names are given out');
  assert.deepEqual(JSON.parse(text).items.map((i) => [i.id, i.year, i.video]).sort(), [
    ['p1', 2004, false], ['p2', null, false], ['v1', 2004, true], ['v2', 2004, true],
  ]);
  assert.deepEqual(JSON.parse(text).years, [2004]);
  assert.deepEqual(JSON.parse(text).items.filter((i) => i.playable).map((i) => i.id), ['v1']);
});

test('pictures come back at the size asked for, and only from the trophy folder', async () => {
  assert.equal((await picture('p1', 1600)).status, 200);
  assert.equal(calls.at(-1).href, 'https://lh3.example.test/p1=s1600');
  await picture('p1', 9999);
  assert.equal(calls.at(-1).href, 'https://lh3.example.test/p1=s480');
  assert.equal((await picture('secret', 480)).status, 404);
});

test('saved locations are removed from pictures, and the rest is kept', async () => {
  const bytes = Buffer.from(await (await picture('p1', 1600)).arrayBuffer());
  assert.ok(!bytes.includes('GPS'));
  assert.ok(bytes.includes('ICC_PROFILE') && bytes.includes('pixels'));
});

test('videos are sent in pieces, as players ask for them', async () => {
  const play = (id, range) => media.GET(new Request(`https://site.test/api/media/${id}?play=1`, { headers: range ? { range } : {} }));
  const first = await play('v1', 'bytes=0-1');
  assert.equal(first.status, 206);
  assert.equal(first.headers.get('content-range'), 'bytes 0-1/9000000');
  const open = await play('v1', 'bytes=0-');
  assert.equal(open.headers.get('content-range'), 'bytes 0-3999999/9000000');
  assert.equal((await open.arrayBuffer()).byteLength, 4_000_000);
  assert.equal((await play('v1', 'bytes=8000000-')).headers.get('content-range'), 'bytes 8000000-8999999/9000000');
  assert.equal((await play('v1', 'bytes=-500')).headers.get('content-range'), 'bytes 8999500-8999999/9000000');
  assert.equal((await play('v1', 'bytes=9000000-')).status, 416);
  assert.equal((await play('v1')).status, 416);
  assert.equal((await play('v2', 'bytes=0-')).status, 404);
  assert.equal((await play('secret', 'bytes=0-')).status, 404);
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
