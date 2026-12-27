// Packs a corridor of the real London, Ontario around one real bus route into site/data/route-6.json.
// Game space: x is metres east, z is metres south, both from ORIGIN. Lengths are stored in decimetres.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { toXY } from '../../late-again/lib/geo.js';

const LATE = new URL('../../late-again/', import.meta.url);
const read = (url) => JSON.parse(readFileSync(url, 'utf8'));
const late = (path) => read(new URL(path, LATE));
const PATTERN = 'c0a13b66e6'; // 6 Parkwood Hospital via Richmond
const LAST = 15; // Richmond at King, downtown
const STEP = 4;
const NEAR = { building: 340, road: 430, area: 700, tree: 260, lamp: 230 };
const WIDTH = { primary: 13.6, secondary: 12.6, tertiary: 9, unclassified: 8.4, residential: 8, living_street: 6.5, service: 5.6, trunk: 14 };
const LANE = 3.35;

const gtfs = late('data/static.json');
const pattern = gtfs.patterns[PATTERN];
const shape = gtfs.shapes[pattern.shape];
const ORIGIN = toXY(...shape.points[Math.floor(shape.points.length / 4)]);
const place = (lat, lon) => { const [x, y] = toXY(lat, lon); return [x - ORIGIN[0], ORIGIN[1] - y]; };
const dm = (n) => Math.round(n * 10);
const flat = (points) => points.flatMap(([x, z]) => [dm(x), dm(z)]);

// ---- the route, every few metres ----
const line = shape.points.map(([lat, lon]) => place(lat, lon));
function walk(points, step) {
  const out = [points[0]];
  let left = step;
  for (let i = 1; i < points.length; i++) {
    let [a, b] = [points[i - 1], points[i]];
    let len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (len >= left) { a = [a[0] + ((b[0] - a[0]) * left) / len, a[1] + ((b[1] - a[1]) * left) / len]; out.push(a); len -= left; left = step; }
    left -= len;
  }
  return out;
}
const along = walk(line, STEP).slice(0, Math.ceil((pattern.dist[LAST] + 120) / STEP));
const reach = (x, z) => along.reduce((best, p, i) => (i % 5 ? best : Math.min(best, Math.hypot(p[0] - x, p[1] - z))), Infinity);
const touches = (points, far) => points.some(([x, z], i) => (points.length < 12 || i % 3 === 0) && reach(x, z) < far);

// ---- streets ----
const raw = (url, prefix) => readdirSync(url).filter((f) => f.startsWith(prefix)).flatMap((f) => read(new URL(f, url)).elements);
const osm = new URL('data/osm/', LATE);
const roadside = read(new URL('../raw/roadside.json', import.meta.url)).elements;
const byId = new Map([...raw(osm, 'streets'), ...raw(osm, 'paths').filter((e) => e.tags?.highway === 'service'), ...roadside.filter((e) => e.type === 'way' && e.tags?.highway === 'service')].map((e) => [e.id, e]));
const names = [];
const nameId = (n) => { if (!n) return -1; const i = names.indexOf(n); return i < 0 ? names.push(n) - 1 : i; };
const roads = [...byId.values()].flatMap((e) => {
  const t = e.tags;
  const kind = t.highway.replace('_link', '');
  if (!WIDTH[kind] || (t.tunnel && t.tunnel !== 'no') || t.service === 'parking_aisle' || t.service === 'drive-through') return [];
  const points = e.geometry.filter(Boolean).map((p) => place(p.lat, p.lon));
  if (!touches(points, NEAR.road)) return [];
  const lanes = Number(t.lanes) || (['primary', 'secondary'].includes(kind) ? 4 : kind === 'service' ? 1 : 2);
  const one = t.oneway === 'yes' ? 1 : t.oneway === '-1' ? 1 : 0;
  return [{ points: t.oneway === '-1' ? points.reverse() : points, w: t.lanes ? Math.max(WIDTH[kind] * 0.75, lanes * LANE + 0.8) : WIDTH[kind], lanes, one, kind, name: t.name, bridge: t.bridge && t.bridge !== 'no' ? 1 : 0, limit: parseInt(t.maxspeed, 10) || 0 }];
});

// ---- the lane a bus should be in ----
const segments = roads.flatMap((r) => r.points.slice(1).map((b, i) => ({ a: r.points[i], b, r })));
function lane(p, i) {
  const [q0, q1] = [along[Math.max(0, i - 2)], along[Math.min(along.length - 1, i + 2)]];
  const len = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1;
  const h = [(q1[0] - q0[0]) / len, (q1[1] - q0[1]) / len];
  let best = { score: 20 };
  for (const { a, b, r } of segments) {
    if (Math.abs(a[0] - p[0]) > 260 && Math.abs(b[0] - p[0]) > 260) continue;
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const l2 = dx * dx + dz * dz;
    if (!l2) continue;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2));
    const c = [a[0] + dx * t, a[1] + dz * t];
    const same = (dx * h[0] + dz * h[1]) / Math.sqrt(l2);
    if (r.one ? same < 0.8 : Math.abs(same) < 0.8) continue;
    const score = Math.hypot(c[0] - p[0], c[1] - p[1]) + (r.kind === 'service' ? 3 : 0);
    if (score < best.score) best = { score, c, r };
  }
  if (!best.r) return { at: p, r: null };
  const off = Math.max(0, best.r.w / 2 - 2.05);
  return { at: [best.c[0] - h[1] * off, best.c[1] + h[0] * off], r: best.r };
}
const lanes = along.map(lane);
const smooth = (list, n) => list.map((_, i) => { const part = list.slice(Math.max(0, i - n), i + n + 1); return [part.reduce((s, q) => s + q[0], 0) / part.length, part.reduce((s, q) => s + q[1], 0) / part.length]; });
const path = smooth(smooth(lanes.map((l) => l.at), 2), 2); // rounds the corners enough for a 12 metre bus
const lost = lanes.filter((l) => !l.r).length;

// ---- stops, timetable, and what really happened ----
const cum = path.reduce((out, p, i) => [...out, i ? out[i - 1] + Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0], []);
const nearest = ([x, z], from) => { let best = [Infinity, 0]; for (let i = from; i < path.length; i++) { const d = Math.hypot(path[i][0] - x, path[i][1] - z); if (d < best[0]) best = [d, i]; } return best[1]; };
let from = 0;
const stops = pattern.stops.slice(0, LAST + 1).map(([seq, id]) => {
  const s = gtfs.stops[id];
  const spot = place(s.lat, s.lon);
  const i = nearest(spot, from);
  from = i;
  return { seq, name: s.name.replace(/ (NB|SB|EB|WB)$/, '').replace(/ (NS|FS|MB)$/, '').replace(' - #', ' #').replace('Universtiy', 'University'), d: Math.round(cum[i] * 10) / 10 };
});
const db = new DatabaseSync(new URL('data/late.db', LATE).pathname.replace(/^\/(\w:)/, '$1'), { readOnly: true });
const trips = Object.keys(gtfs.trips).filter((id) => gtfs.trips[id].pattern === PATTERN);
const rows = db.prepare(`SELECT service_date AS day, trip_id AS trip, stop_seq AS seq, scheduled, delay FROM arrivals WHERE trip_id IN (${trips.map(() => '?').join(',')}) ORDER BY 1, 2, 3`).all(...trips);
const groups = Map.groupBy(rows, (r) => `${r.day} ${r.trip}`);
/** Gaps of a stop or two are filled in evenly between the arrivals on each side. */
const runs = [...groups.values()].flatMap((seen) => {
  const got = new Map(seen.map((r) => [r.seq, r]));
  const trip = gtfs.trips[seen[0].trip];
  const t0 = seen[0].scheduled - trip.times[pattern.stops.findIndex((s) => s[0] === seen[0].seq)];
  const known = stops.map((s, i) => ({ i, late: got.get(s.seq)?.delay })).filter((k) => k.late !== undefined);
  if (known.length < 13 || known.at(-1).i !== LAST) return [];
  const late = stops.map((_, i) => {
    const [a, b] = [known.findLast((k) => k.i <= i) ?? known[0], known.find((k) => k.i >= i)];
    return Math.round(a.i === b.i ? a.late : a.late + ((b.late - a.late) * (i - a.i)) / (b.i - a.i));
  });
  if (late.some((l, i) => i && Math.abs(l - late[i - 1]) > 240)) return []; // a jump that big in one stop is a parked bus or a bad reading
  return [{ start: t0 + trip.times[0], sched: trip.times.slice(0, LAST + 1).map((t) => t - trip.times[0]), late }];
}).sort((a, b) => a.start - b.start);

// ---- traffic lights: one entry for each junction ----
const lights = [];
for (const e of roadside.filter((n) => n.tags?.highway === 'traffic_signals')) {
  const [x, z] = place(e.lat, e.lon);
  if (reach(x, z) > 260) continue;
  const near = lights.find((l) => Math.hypot(l.x / l.n - x, l.z / l.n - z) < 45);
  if (near) { near.x += x; near.z += z; near.n++; } else lights.push({ x, z, n: 1 });
}
const parts = roadside.filter((e) => e.tags?.['building:part'] && e.geometry && parseFloat(e.tags.height)).map((e) => ({ tall: parseFloat(e.tags.height), low: parseFloat(e.tags.min_height) || 0, ring: e.geometry.map((p) => place(p.lat, p.lon)).slice(0, -1) })).filter((p) => touches(p.ring, 420));
const signals = lights.map((l) => {
  const [x, z] = [l.x / l.n, l.z / l.n];
  let best = { d: 40 };
  for (const { a, b, r } of segments) { if (r.kind === 'service') continue; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; const d = Math.min(Math.hypot(a[0] - x, a[1] - z), Math.hypot(b[0] - x, b[1] - z), Math.hypot(m[0] - x, m[1] - z)) - r.w * 0.8; if (d < best.d) best = { d, angle: Math.atan2(b[1] - a[1], b[0] - a[0]), w: r.w }; }
  return [dm(x), dm(z), Math.round((best.angle ?? 0) * 1000)];
});
const crossings = roadside.filter((n) => n.tags?.highway === 'crossing').map((n) => place(n.lat, n.lon)).filter(([x, z]) => reach(x, z) < 60);

// ---- buildings, trees and ground from the map tiles ----
const base = late('public/map/base.json');
const unpack = (list, ox, oy) => { let [x, y] = [0, 0]; const out = []; for (let i = 0; i < list.length; i += 2) { x += list[i]; y += list[i + 1]; out.push([ox + x / 2 + base.origin[0] - ORIGIN[0], ORIGIN[1] - (oy + y / 2 + base.origin[1])]); } return out; };
const buildings = [];
const trees = [];
const parking = [];
const labels = [];
for (const key of base.tiles) {
  const [ox, oy] = key.split('_').map((n) => n * base.tile);
  const mid = [ox + 500 + base.origin[0] - ORIGIN[0], ORIGIN[1] - oy - 500 - base.origin[1]];
  if (reach(...mid) > 1150) continue;
  const tile = late(`public/map/${key}.json`);
  for (const [tall, kind, ring] of tile.buildings) { const points = unpack(ring, ox, oy); if (touches(points, NEAR.building)) buildings.push([Math.round(tall * 10) / 10, kind, ...flat(points)]); }
  let [tx, ty] = [0, 0];
  for (let i = 0; i < tile.trees.length; i += 2) { tx += tile.trees[i]; ty += tile.trees[i + 1]; const [x, z] = [ox + tx / 2 + base.origin[0] - ORIGIN[0], ORIGIN[1] - (oy + ty / 2 + base.origin[1])]; if (reach(x, z) < NEAR.tree) trees.push(dm(x), dm(z)); }
  for (const lot of tile.parking) { const points = unpack(lot, ox, oy); if (touches(points, 300)) parking.push(flat(points)); }
}
const ground = (list) => list.map((rings) => rings.map((r) => unpack(r, 0, 0))).filter((rings) => touches(rings[0], NEAR.area)).map((rings) => rings.map(flat));
const isName = (e) => e.tags?.name && (e.tags.amenity || e.tags.shop || e.tags.tourism);
for (const e of roadside.filter(isName)) {
  const p = e.type === 'node' ? place(e.lat, e.lon) : e.geometry ? place(e.geometry[0].lat, e.geometry[0].lon) : null;
  if (p && reach(...p) < 55) labels.push([dm(p[0]), dm(p[1]), e.tags.name, e.tags.amenity === 'place_of_worship' ? 1 : 0]);
}

for (const p of parts) buildings.push([Math.round(p.tall * 10) / 10, 1, ...flat(p.ring)]);
// Campus buildings get a name sign at the roadside, on their own side of the street.
const seenNames = new Set();
const campusSigns = raw(osm, 'buildings').filter((e) => e.tags?.name && e.bounds && /^(university|dormitory|hospital)$/.test(e.tags.building ?? '')).flatMap((e) => {
  const [x, z] = place((e.bounds.minlat + e.bounds.maxlat) / 2, (e.bounds.minlon + e.bounds.maxlon) / 2);
  const name = e.tags.name.replace(' (Residence)', '');
  if (seenNames.has(name) || reach(x, z) > 130) return [];
  seenNames.add(name);
  return [[dm(x), dm(z), name]];
});
const landmarks = [['middlesex', 43.00938, -81.27038], ['university', 43.00862, -81.27326]].map(([name, lat, lon]) => [name, ...place(lat, lon).map(Math.round)]);
const world = {
  route: { number: '6', name: 'Parkwood Hospital via Richmond', step: STEP }, names,
  roads: roads.map((r) => [dm(r.w), r.lanes, r.one, ['service', 'residential', 'living_street'].includes(r.kind) ? (r.kind === 'service' ? 0 : 1) : 2, r.bridge, nameId(r.name), ...flat(r.points)]),
  path: flat(path), wide: lanes.map((l) => (l.r?.one ? -1 : 1) * dm(l.r?.w ?? 8)), stops, runs, signals, crossings: flat(crossings), buildings, trees, parking, labels, campusSigns, landmarks,
  water: ground(base.water), lawns: ground(base.lawns), woods: ground(base.woods), campus: ground(base.campus),
};
const text = JSON.stringify(world);
writeFileSync(new URL('../site/data/route-6.json', import.meta.url), text);
process.stdout.write(`${(text.length / 1e6).toFixed(2)} MB, ${roads.length} roads, ${buildings.length} buildings, ${trees.length / 2} trees, ${signals.length} junctions, ${crossings.length} crossings, ${labels.length} names, ${campusSigns.length} campus signs, ${runs.length} real runs, ${parts.length} building parts, ${lost} of ${along.length} route points off any street\n`);
for (const r of runs) process.stdout.write(`${new Date(r.start * 1000).toLocaleString('en-CA', { timeZone: 'America/Toronto' })} ${r.late.map((l) => Math.round(l / 6) / 10).join(' ')}\n`);
process.stdout.write(stops.map((s) => `${s.name} ${s.d}`).join('; ') + '\n');
