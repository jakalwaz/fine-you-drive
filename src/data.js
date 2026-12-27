// Unpacks the route file. Everything after this is in metres: x east, z south.
const metres = (list, from = 0) => { const out = []; for (let i = from; i < list.length; i += 2) out.push([list[i] / 10, list[i + 1] / 10]); return out; };
const rings = (groups) => groups.map((g) => g.map((r) => metres(r)));

export async function loadWorld(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`The map would not load (${res.status})`);
  const w = await res.json();
  return {
    ...w,
    roads: w.roads.map((r) => ({ w: r[0] / 10, lanes: r[1], one: r[2] === 1, rank: r[3], bridge: r[4] === 1, name: w.names[r[5]] ?? '', points: metres(r, 6) })),
    path: createPath(metres(w.path)),
    wide: w.wide.map((n) => Math.abs(n) / 10),
    oneWay: w.wide.map((n) => n < 0),
    signals: w.signals.map(([x, z, a], i) => ({ x: x / 10, z: z / 10, angle: a / 1000, shift: (i * 13) % 40 })),
    crossings: metres(w.crossings),
    buildings: w.buildings.map((b) => ({ tall: b[0], kind: b[1], ring: metres(b, 2) })),
    trees: metres(w.trees),
    parking: w.parking.map((p) => metres(p)),
    labels: w.labels.map(([x, z, name, holy]) => ({ x: x / 10, z: z / 10, name, holy: holy === 1 })),
    campusSigns: w.campusSigns.map(([x, z, name]) => ({ x: x / 10, z: z / 10, name })),
    water: rings(w.water), lawns: rings(w.lawns), woods: rings(w.woods), campus: rings(w.campus),
  };
}

/** A line you can ask "where is metre 340?" and "how far along am I?". */
export function createPath(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const length = cum.at(-1);
  const find = (d) => { let [a, b] = [0, cum.length - 2]; while (a < b) { const m = (a + b + 1) >> 1; if (cum[m] <= d) a = m; else b = m - 1; } return a; };
  return {
    points, length,
    at(d) {
      const i = find(Math.max(0, Math.min(length, d)));
      const [a, b] = [points[i], points[i + 1]];
      const len = cum[i + 1] - cum[i] || 1;
      const t = Math.max(0, Math.min(1, (d - cum[i]) / len));
      const [hx, hz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, hx, hz, yaw: Math.atan2(hx, -hz) };
    },
    /** near: the last known distance, so a road that comes back on itself cannot confuse it. */
    project(x, z, near = null, span = 90) {
      const [from, to] = near === null ? [0, points.length - 1] : [find(Math.max(0, near - span)), Math.min(points.length - 1, find(Math.min(length, near + span)) + 1)];
      let best = { off: Infinity, d: 0, side: 0 };
      for (let i = from; i < to; i++) {
        const [a, b] = [points[i], points[i + 1]];
        const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
        const [ox, oz] = [x - a[0] - dx * t, z - a[1] - dz * t];
        const off = Math.hypot(ox, oz);
        if (off < best.off) best = { off, d: cum[i] + t * Math.sqrt(l2), side: Math.sign(dx * oz - dz * ox) * off }; // side: positive is right of the line
      }
      return best;
    },
  };
}

/** Always the same numbers for the same seed, so the city looks the same every time. */
export function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const inside = ([x, z], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [[ax, az], [bx, bz]] = [ring[i], ring[j]]; if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit; } return hit; };
export const areaOf = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

/** Lines sorted into squares, so asking what is close by does not mean checking the whole city. */
export function createGrid(segments, size = 24) {
  const cells = new Map();
  for (const s of segments) {
    const [x0, x1] = [Math.floor((Math.min(s.a[0], s.b[0]) - (s.pad ?? 0)) / size), Math.floor((Math.max(s.a[0], s.b[0]) + (s.pad ?? 0)) / size)];
    const [z0, z1] = [Math.floor((Math.min(s.a[1], s.b[1]) - (s.pad ?? 0)) / size), Math.floor((Math.max(s.a[1], s.b[1]) + (s.pad ?? 0)) / size)];
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const key = x * 100003 + z; const cell = cells.get(key); if (cell) cell.push(s); else cells.set(key, [s]); }
  }
  const none = [];
  return (x, z) => cells.get(Math.floor(x / size) * 100003 + Math.floor(z / size)) ?? none;
}
export function nearestOn(s, x, z) {
  const [dx, dz] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
  const t = Math.max(0, Math.min(1, ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / (dx * dx + dz * dz || 1)));
  const [cx, cz] = [s.a[0] + dx * t, s.a[1] + dz * t];
  return { x: cx, z: cz, off: Math.hypot(x - cx, z - cz) };
}
