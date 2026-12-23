{
const main = document.getElementById('main');
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const listText = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const plate = (w) => `<span class="plate ${w}">${w}</span>`;
const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const wins = (trips, side) => trips.filter((t) => t.winner === side).length;

let trips = [], map = null, photos = { connected: false, items: [] };
let store = null, savedCourses = {}, editing = false, notice = '';
let filter = 'All', newestFirst = true, shown = [], at = 0;

// Courses saved on the site replace the starting list for that year.
const coursesFor = (t) => savedCourses[t.year] ?? t.courses;

// ---- Facts worked out from the record ----

// The North's lead after each trip (negative would mean the South is ahead).
function runningLead() {
  let lead = 0;
  return trips.map((t) => (lead += t.winner === 'North' ? 1 : t.winner === 'South' ? -1 : 0));
}

function streaks() {
  const runs = [];
  for (const t of trips) {
    const last = runs.at(-1);
    if (last && last.side === t.winner) last.years.push(t.year);
    else runs.push({ side: t.winner, years: [t.year] });
  }
  return runs.filter((r) => r.side !== 'Halved');
}

function leadStory(leads) {
  if (leads.some((l) => l < 0)) return `The ${leads.at(-1) >= 0 ? 'North' : 'South'} lead the all-time score`;
  const level = trips.filter((t, i) => leads[i] === 0).map((t) => t.year);
  return level.length ? `The South drew level in ${listText(level)}, but have never led` : 'The South have never drawn level';
}

const grouped = (key) => {
  const m = new Map();
  for (const t of trips) if (t[key]) m.set(t[key], [...(m.get(t[key]) || []), t]);
  return [...m].sort((a, b) => b[1].length - a[1].length || a[1][0].year - b[1][0].year);
};

function coursesPlayed() {
  const m = new Map();
  for (const t of trips) for (const c of coursesFor(t)) {
    const key = c.name.toLowerCase();
    if (!m.has(key)) m.set(key, [c.name, []]);
    if (!m.get(key)[1].includes(t)) m.get(key)[1].push(t);
  }
  return [...m.values()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}

// ---- Pieces of page ----

function mapSvg() {
  if (!map) return '';
  // Pins that would overlap are nudged apart and tied back to their spot by a line.
  const pins = trips.filter((t) => map.spots[t.year]).map((t) => {
    const [x, y] = map.spots[t.year];
    return { t, x, y, px: x, py: y - 12 };
  });
  for (let n = 0; n < 300; n++) {
    for (const a of pins) for (const b of pins) {
      if (a === b) continue;
      const dx = a.px - b.px || (a.t.year > b.t.year ? 0.5 : -0.5), dy = a.py - b.py || 0.3;
      const ox = 31 - Math.abs(dx), oy = 21 - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;
      if (ox < oy) { a.px += Math.sign(dx) * ox / 4; b.px -= Math.sign(dx) * ox / 4; }
      else { a.py += Math.sign(dy) * oy / 4; b.py -= Math.sign(dy) * oy / 4; }
    }
    for (const p of pins) {
      p.px = Math.min(map.w - 16, Math.max(16, p.px));
      p.py = Math.min(map.h - 12, Math.max(12, p.py));
    }
  }
  const { box } = map;
  return `<svg class="map" viewBox="0 0 ${map.w} ${map.h}" role="group" aria-label="Map of every destination, coloured by the winning side">
    ${map.land.map((d) => `<path class="land" d="${d}"/>`).join('')}
    <rect class="box" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="6"/>
    ${map.cyprus.map((d) => `<path class="land" d="${d}"/>`).join('')}
    <text x="${box.x + box.w / 2}" y="${box.y + box.h - 5}">Cyprus</text>
    ${pins.map((p) => `<line class="stalk" x1="${p.x}" y1="${p.y}" x2="${p.px}" y2="${p.py}"/><circle class="dot" cx="${p.x}" cy="${p.y}" r="2"/>`).join('')}
    ${pins.map(({ t, px, py }) => `<a class="${t.winner}" href="#y${t.year}" aria-label="${t.year}, ${esc(t.destination)}, won by the ${t.winner}"><title>${t.year} ${esc(t.destination)}: ${t.winner}</title>
      <rect class="pin ${t.winner}" x="${px - 14}" y="${py - 9.5}" width="28" height="19" rx="4"/><text x="${px}" y="${py + 4.5}">${String(t.year).slice(2)}</text></a>`).join('')}
  </svg>`;
}

function leadChart(leads) {
  const top = Math.max(...leads.map(Math.abs), 1);
  return `<div class="lead-chart">${trips.map((t, i) => `<a href="#y${t.year}" title="${t.year} ${esc(t.destination)}: ${t.winner} won">
      ${Math.abs(leads[i]) || '0'}<i class="${t.winner}" style="height:${leads[i] ? Math.abs(leads[i]) / top * 84 : 2}%"></i></a>`).join('')}</div>
    <div class="axis" aria-hidden="true">${trips.map((t) => `<span>${String(t.year).slice(2)}</span>`).join('')}</div>`;
}

const boardRows = () => {
  const rows = trips.filter((t) => filter === 'All' || t.winner === filter);
  if (newestFirst) rows.reverse();
  return rows.map((t) => {
    const place = t.country && t.country !== t.destination ? t.country : '';
    return `<li><a href="#y${t.year}"><span class="y">${t.year}</span>
      <span class="d">${esc(t.destination)}<small>${esc(place)}<span class="by">${place ? ', ' : ''}organised by ${esc(t.organiser)}</span></small></span>
      <span class="o"><span class="soft">Organised by</span> ${esc(t.organiser)}</span>${plate(t.winner)}</a></li>`;
  }).join('');
};

function describe(p) {
  const trip = trips.find((t) => t.year === p.year);
  return p.caption || `${p.video ? 'Video' : 'Photo'}${trip ? ` from ${trip.destination} ${trip.year}` : ''}`;
}

function photoGrid(items) {
  return `<div class="photos">${items.map((p) => `<button type="button" data-photo="${esc(p.id)}" aria-label="Open ${esc(describe(p))}">
    ${p.hasPicture ? `<img loading="lazy" src="api/media/${encodeURIComponent(p.id)}?size=480" alt="${esc(describe(p))}">` : ''}
    ${p.video ? '<span class="tag">Video</span>' : ''}</button>`).join('')}</div>`;
}

function noPhotos(where) {
  if (photos.error) return `<div class="empty"><h3>Photos can't be reached right now</h3><p>Google Drive isn't answering. Try again in a few minutes.</p></div>`;
  if (!photos.connected) return `<div class="empty"><h3>The shared photo folder isn't connected yet</h3><p>Once it is, everything the group adds to it will appear here by itself.</p><a class="button" href="#contribute">How it will work</a></div>`;
  return `<div class="empty"><h3>No photos from ${esc(where)} yet</h3><p>Got some? Add them to the shared folder and they'll show up here within a few minutes.</p><a class="button" href="#contribute">Add yours</a></div>`;
}

function coursePanel(t) {
  const list = coursesFor(t);
  const rows = list.map((c, i) => `<li><span>${esc(c.name)}${c.rounds > 1 ? ` <span class="soft">${c.rounds} rounds</span>` : ''}</span>
    ${editing ? `<button type="button" data-remove="${i}" aria-label="Remove ${esc(c.name)}">Remove</button>` : ''}</li>`).join('');
  const form = `<form id="course-form">
      <label for="course-name">Course</label><input id="course-name" maxlength="80" required autocomplete="off">
      <label for="course-rounds">Rounds played there</label><select id="course-rounds">${[1, 2, 3, 4].map((n) => `<option>${n}</option>`).join('')}</select>
      ${store?.needsCode ? '<label for="group-code">Group code</label><input id="group-code" autocomplete="off">' : ''}
      <div class="chips"><button class="solid">Add course</button><button type="button" data-edit>Done</button></div></form>`;
  return `<h2>Courses</h2>${list.length ? `<ul class="courses">${rows}</ul>` : '<p class="soft" style="margin-top:20px">Not recorded yet</p>'}
    ${t.courseNote ? `<p class="soft" style="margin-top:12px">${esc(t.courseNote)}</p>` : ''}
    ${store ? (editing ? form : `<button type="button" data-edit style="margin-top:20px">${list.length ? 'Add or change courses' : 'Add courses'}</button>`) : ''}
    <p role="status" style="margin-top:12px">${esc(notice)}</p>`;
}

// ---- Pages ----

function home() {
  const leads = runningLead();
  const last = trips.at(-1);
  const arrow = (d) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="4"/></svg>`;
  return `<section class="band green hero"><div class="intro">
      <h1>Millennium Trophy</h1>
      <p class="lead">North vs South, contested annually since ${trips[0].year}</p></div>
    <img class="trophy" src="trophy.webp" width="640" height="1662" alt="The Millennium Trophy: a bronze golfer at the top of the swing, on a dark red wooden base with an engraved gold plate">
    <div class="score"><div class="sign">
        <div class="North">${arrow('M10 19V3M3 10l7-7 7 7')}The North <b>${wins(trips, 'North')}</b></div>
        <div class="South">${arrow('M10 1v16M3 10l7 7 7-7')}The South <b>${wins(trips, 'South')}</b></div>
      </div>
      <p>Holders: the ${last.winner}, who won the ${last.year} trip to ${esc(last.destination)}${last.country && last.country !== last.destination ? `, ${esc(last.country)}` : ''}. Organised by ${esc(last.organiser)}.</p>
    </div>${mapSvg()}</section>
    <section class="band tint"><h2>${leadStory(leads)}</h2>
      <p class="lead">The North's lead after each trip. Bars are coloured by who won that year.</p>
      ${leadChart(leads)}
      <p class="key"><span style="--c:var(--north)">North won</span><span style="--c:var(--south)">South won</span></p></section>
    <section class="band"><div class="bar"><h2>Honours board</h2>
      <div class="chips">${['All', 'North', 'South'].map((f) => `<button type="button" data-filter="${f}" aria-pressed="${f === filter}">${f}</button>`).join('')}
      <button type="button" data-order>${newestFirst ? 'Show oldest first' : 'Show newest first'}</button></div></div>
      <ol class="board">${boardRows()}</ol></section>`;
}

function year(t) {
  const i = trips.indexOf(t);
  const field = (name, v) => {
    const value = Array.isArray(v) ? v.length && `<ul>${v.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : v && esc(v);
    return `<dt>${name}</dt><dd${value ? '' : ' class="none"'}>${value || 'Not recorded yet'}</dd>`;
  };
  const mine = photos.items.filter((p) => p.year === t.year);
  const link = (o, text) => (o ? `<a class="button" href="#y${o.year}">${text(`${o.year} ${esc(o.destination)}`)}</a>` : '<span></span>');
  return `<section class="band green yearhead"><div class="num">${t.year}</div>
      <div><h1>${esc(t.destination)}</h1><span class="plate ${t.winner}">${t.winner === 'Halved' ? 'Match halved' : `Won by the ${t.winner}`}</span></div></section>
    <section class="band two"><div><h2>The trip</h2><dl>
        ${field('Organiser', t.organiser)}${field('Country', t.country)}${field('Dates', t.dates)}${field('Format', t.format)}${field('Score', t.score)}${field('North team', t.north)}${field('South team', t.south)}</dl></div>
      <div><div id="courses">${coursePanel(t)}</div>
        ${t.notes ? `<h3 style="margin-top:28px">Stories</h3><p>${esc(t.notes)}</p>` : ''}</div></section>
    <section class="band tint"><h2>Photos and videos</h2>${mine.length ? photoGrid(mine) : noPhotos(t.year)}
      <div class="pager">${link(trips[i - 1], (s) => `&larr; ${s}`)}${link(trips[i + 1], (s) => `${s} &rarr;`)}</div></section>`;
}

function records() {
  const leads = runningLead();
  const runs = streaks();
  const longest = Math.max(...runs.map((r) => r.years.length));
  const best = runs.filter((r) => r.years.length === longest);
  const by = (side) => best.filter((r) => r.side === side).length;
  const peak = Math.max(...leads);
  const countries = grouped('country');
  const hosts = grouped('organiser').filter(([, t]) => t.length > 1);
  const played = coursesPlayed();
  const strip = (rows) => `<div class="rows">${rows.map(([name, list]) => `<div><strong>${esc(name)}</strong><div class="track">${list.map((t) => `<a class="${t.winner}" href="#y${t.year}" title="${esc(t.destination)}: ${t.winner} won">${t.year}</a>`).join('')}</div></div>`).join('')}</div>`;
  return `<section class="band green"><h1>Records</h1>
      <div class="facts">
        <div><b>${longest} in a row</b><p>The longest winning run. The North have done it ${times(by('North'))}, the South ${times(by('South'))}. Nobody has managed ${longest + 1}.</p></div>
        <div><b>${peak} clear</b><p>The North's biggest lead, reached in ${listText(trips.filter((t, i) => leads[i] === peak).map((t) => t.year))}.</p></div>
        <div><b>${countries.length} countries</b><p>From ${esc(trips[0].destination)} in ${trips[0].year} to ${esc(trips.at(-1).destination)} in ${trips.at(-1).year}.</p></div>
      </div></section>
    <section class="band two"><div><h2>Where we've played</h2>${strip(countries)}
        ${trips.some((t) => !t.country) ? `<p class="soft" style="margin-top:16px">Not counted until the country is confirmed: ${trips.filter((t) => !t.country).map((t) => `${esc(t.destination)} ${t.year}`).join(', ')}.</p>` : ''}</div>
      <div><h2>Organised more than once</h2>${strip(hosts)}
        <p class="soft" style="margin-top:16px">Years are coloured by the side that won. Names are counted exactly as they appear on the honours board.</p></div></section>
    <section class="band tint"><h2>${plural(played.length, 'course')} so far</h2>
      <p class="lead">Courses are recorded for ${plural(trips.filter((t) => coursesFor(t).length).length, 'trip')} of ${trips.length}${trips.some((t) => t.courseNote) ? ', some only in part' : ''}.</p>
      <div class="wide">${strip(played)}</div></section>`;
}

function photoPage() {
  const groups = trips.map((t) => [t.year, t.destination, photos.items.filter((p) => p.year === t.year)]).reverse();
  groups.push(['', 'Not sorted by year yet', photos.items.filter((p) => !trips.some((t) => t.year === p.year))]);
  const full = groups.filter((g) => g[2].length);
  return `<section class="band"><h1>Photos and videos</h1>
    ${full.length ? `<p class="lead">${plural(photos.items.length, 'item')} so far, from every trip.</p><div style="margin-top:32px">${full.map(([y, d, items]) => `<div class="photo-year"><h2>${y ? `<a href="#y${y}">${y} ${esc(d)}</a>` : d}</h2>${photoGrid(items)}</div>`).join('')}</div>` : noPhotos('any trip')}</section>`;
}

function contribute() {
  const gaps = [['Courses played', 'courses'], ['Dates', 'dates'], ['Final score', 'score'], ['Format', 'format'], ['North team', 'north'], ['South team', 'south']];
  const have = (k) => trips.filter((t) => (k === 'courses' ? coursesFor(t) : t[k])?.length).length;
  return `<section class="band green"><h1>Add yours</h1><p class="lead">Photos, videos, old prints and half-remembered scores all help.</p></section>
    <section class="band two"><div><h2>Photos and videos</h2>
      <ol class="steps"><li>Open the shared Google Drive folder${photos.folder ? ` (<a href="${esc(photos.folder)}">open it now</a>)` : ''}.</li>
        <li>Go into the folder for the year, such as &ldquo;2004 Cork&rdquo;.</li>
        <li>Upload from your phone or computer. You need a Google account and an invitation to the folder.</li>
        <li>To add a caption, fill in the file's description in Drive.</li></ol>
      <p style="margin-top:16px">New files appear in that year's gallery within a few minutes. The folder itself is private to the group. For old prints, a phone photo taken in daylight without flash is fine.</p>
      <h2 style="margin-top:40px">Courses</h2><p style="margin-top:16px">Open the page for a year from the honours board and choose &ldquo;Add courses&rdquo;.</p></div>
      <div><h2>What's still missing</h2><dl>${gaps.map(([name, k]) => `<dt>${name}</dt><dd>${have(k) === trips.length ? 'Complete' : `${have(k)} of ${trips.length} trips recorded`}</dd>`).join('')}</dl></div></section>`;
}

// ---- Moving around ----

const currentTrip = () => trips.find((t) => `#y${t.year}` === location.hash);
const pages = { home, records, photos: photoPage, contribute };
function render(focus) {
  const name = location.hash.slice(1);
  if (name === 'main') return;
  const trip = trips.find((t) => `y${t.year}` === name);
  const page = Object.hasOwn(pages, name) ? name : 'home';
  main.innerHTML = trip ? year(trip) : pages[page]();
  document.title = trip ? `${trip.year} ${trip.destination} | Millennium Trophy` : 'Millennium Trophy';
  for (const a of document.querySelectorAll('nav a')) {
    if (!trip && a.hash === `#${page}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (focus) { scrollTo({ top: 0, behavior: 'instant' }); main.focus({ preventScroll: true }); }
}
addEventListener('hashchange', () => { editing = false; notice = ''; render(true); });

main.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.photo) return openViewer(b.dataset.photo);
  if ('edit' in b.dataset) { editing = !editing; notice = ''; return drawCourses(editing); }
  if (b.dataset.remove) {
    const t = currentTrip();
    return saveCourses(t, coursesFor(t).filter((c, i) => i !== Number(b.dataset.remove)), 'Removed.');
  }
  if (!b.dataset.filter && !('order' in b.dataset)) return;
  if (b.dataset.filter) filter = b.dataset.filter;
  if ('order' in b.dataset) newestFirst = !newestFirst;
  main.querySelector('.board').innerHTML = boardRows();
  for (const f of main.querySelectorAll('[data-filter]')) f.setAttribute('aria-pressed', f.dataset.filter === filter);
  main.querySelector('[data-order]').textContent = newestFirst ? 'Show oldest first' : 'Show newest first';
});

// ---- Adding courses ----

const keep = { // remembered on this device; storage can be switched off
  get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* fine without */ } },
};
const draftKey = () => `course-draft-${location.hash}`;

function drawCourses(focus) {
  const panel = document.getElementById('courses');
  if (!panel) return;
  panel.innerHTML = coursePanel(currentTrip());
  const name = document.getElementById('course-name'), code = document.getElementById('group-code');
  if (name) name.value = keep.get(draftKey());
  if (code) code.value = keep.get('group-code');
  if (focus) (name || panel.querySelector('[data-edit]'))?.focus();
}

async function saveCourses(t, list, done) {
  const code = document.getElementById('group-code')?.value.trim();
  if (code !== undefined) keep.set('group-code', code);
  for (const b of document.querySelectorAll('#courses button')) b.disabled = true;
  try {
    await store.save(t.year, list, code);
    savedCourses = { ...savedCourses, [t.year]: list };
    keep.set(draftKey(), '');
    notice = done;
  } catch (err) {
    notice = err.message === 'code' ? 'That group code is not right.' : 'That did not save. Please try again.';
  }
  if (currentTrip() !== t) return;
  const rounds = document.getElementById('course-rounds')?.value;
  drawCourses(true);
  // After a failed save, leave the form as it was filled in.
  if (rounds && notice !== done) document.getElementById('course-rounds').value = rounds;
}

main.addEventListener('input', (e) => { if (e.target.id === 'course-name') keep.set(draftKey(), e.target.value); });
main.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = document.getElementById('course-name').value.trim();
  if (!name) return;
  const t = currentTrip(), rounds = Number(document.getElementById('course-rounds').value);
  saveCourses(t, [...coursesFor(t), { name, rounds }], `${name} added.`);
});

// The live site keeps courses behind /api/courses. The preview supplies its own store.
const siteStore = {
  needsCode: true,
  async load() {
    const r = await fetch('api/courses');
    if (!r.ok) throw new Error('unavailable');
    return r.json();
  },
  async save(year, courses, code) {
    const r = await fetch('api/courses', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-group-code': encodeURIComponent(code) },
      body: JSON.stringify({ year, courses }),
    });
    if (r.status === 403) throw new Error('code');
    if (!r.ok) throw new Error('save');
  },
};
async function connectCourses() {
  try {
    const s = window.courseStore ? await window.courseStore : siteStore;
    if (!s) return;
    savedCourses = await s.load();
    store = s;
    if (currentTrip()) drawCourses(false);
    else if (/^#(records|contribute)$/.test(location.hash)) render();
  } catch { /* courses can still be read, just not added */ }
}

// ---- Photo viewer ----

const viewer = document.getElementById('viewer');
const media = document.getElementById('viewer-media');
function show(i) {
  at = (i + shown.length) % shown.length;
  const p = shown[at], src = `api/media/${encodeURIComponent(p.id)}`;
  const el = document.createElement(p.playable ? 'video' : 'img');
  const caption = [p.year, p.caption].filter(Boolean).join(': ');
  const say = (extra) => { document.getElementById('viewer-caption').textContent = [caption, extra].filter(Boolean).join('. '); };
  if (p.playable) {
    el.controls = true;
    el.playsInline = true;
    el.preload = 'metadata';
    if (p.hasPicture) el.poster = `${src}?size=1600`;
    el.addEventListener('error', () => { if (el.isConnected) say('This video will not play in this browser. Try another one, such as Safari.'); });
    el.src = `${src}?play=1`;
  } else {
    el.alt = describe(p);
    el.src = `${src}?size=1600`;
  }
  media.replaceChildren(el);
  say(p.video && !p.playable ? 'This video is too large to play here' : '');
}
function openViewer(id) {
  shown = [...main.querySelectorAll('[data-photo]')].map((b) => photos.items.find((p) => p.id === b.dataset.photo));
  show(shown.findIndex((p) => p.id === id));
  viewer.showModal();
}
document.getElementById('viewer-prev').addEventListener('click', () => show(at - 1));
document.getElementById('viewer-next').addEventListener('click', () => show(at + 1));
document.getElementById('viewer-close').addEventListener('click', () => viewer.close());
viewer.addEventListener('close', () => { media.querySelector('video')?.pause(); media.replaceChildren(); });
viewer.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'VIDEO') return;
  if (e.key === 'ArrowLeft') show(at - 1);
  if (e.key === 'ArrowRight') show(at + 1);
});

// ---- Start ----

const getJson = async (url) => {
  const r = await fetch(url);
  if (!r.ok && r.status !== 502) throw new Error(`${url}: ${r.status}`);
  return r.json();
};
(async () => {
  try {
    ({ trips } = await getJson('data/trips.json'));
  } catch {
    main.innerHTML = '<p class="band">The record could not be loaded. Please refresh the page.</p>';
    return;
  }
  map = await getJson('data/map.json').catch(() => null);
  render();
  connectCourses();
  try {
    photos = await getJson('api/photos');
    photos.items.sort((a, b) => String(a.taken).localeCompare(String(b.taken)));
    // Only pages that show photos need drawing again.
    if (/^#(y20|photos|contribute)/.test(location.hash)) render();
  } catch { /* no photo service here, so the pages say it isn't connected */ }
})();
}
