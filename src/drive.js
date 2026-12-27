// How the bus moves. No graphics here, so it can be tested on its own.
export const BUS = { length: 12.2, width: 2.55, base: 6.1, front: 8.85, rear: 3.35, circles: [-2.1, 0.6, 3.2, 5.6, 7.6], radius: 1.28 };
const [TOP, POWER, BRAKE, DRAG, LOCK, GRIP] = [16.7, 1.75, 3.9, 0.16, 0.72, 3.1];
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

export const startAt = (path, d) => { const p = path.at(d - BUS.base); const q = path.at(d); const yaw = Math.atan2(q.x - p.x, -(q.z - p.z)); return { x: q.x - Math.sin(yaw) * BUS.base, z: q.z + Math.cos(yaw) * BUS.base, yaw, v: 0, steer: 0, slide: 0, pull: 0, side: 0 }; };
/** Where the front wheels are. */
export const nose = (b) => ({ x: b.x + Math.sin(b.yaw) * BUS.base, z: b.z - Math.cos(b.yaw) * BUS.base });

/** The wheel angle that would bring the front wheels back onto the line a little further on. */
export function aim(b, path, d) {
  const ahead = 5 + Math.max(0, b.v) * 0.75;
  const n = nose(b);
  const t = path.at(d + ahead);
  const turn = Math.atan2(t.x - n.x, -(t.z - n.z)) - b.yaw;
  return clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -LOCK, LOCK);
}

/** input: { go 0..1, brake 0..1, steer -1..1, help: wheel angle or null, held: doors are open } */
export function drive(b, input, dt, rough = false) {
  const limit = LOCK / (1 + (Math.max(0, b.v) / 9) ** 2 * 1.4);
  const wanted = input.help === null ? input.steer * limit : clamp(input.help * (1 - Math.abs(input.steer)) + input.steer * limit, -LOCK, LOCK);
  const steer = b.steer + clamp(wanted - b.steer, -1.5 * dt, 1.5 * dt);
  const backing = b.v < 0.2 && input.brake > 0 && input.go === 0 && !input.held;
  const push = input.held ? 0 : input.go * POWER * (b.v < 0 ? 2 : 1 - (Math.max(0, b.v) / TOP) ** 2);
  const slow = backing ? 0 : (input.held ? BRAKE : input.brake * BRAKE) + DRAG + (rough ? Math.abs(b.v) * 0.35 : 0);
  let v = b.v + push * dt;
  v = backing ? Math.max(-2.2, v - 0.9 * dt) : Math.sign(v) * Math.max(0, Math.abs(v) - slow * dt);
  const want = (v / BUS.base) * Math.tan(steer);
  const grip = GRIP / Math.max(1, Math.abs(v)); // on snow a fast bus simply will not turn as hard as you ask
  const rate = clamp(want, -grip, grip);
  const slide = b.slide + (clamp((want - rate) * 2.4, -1.6, 1.6) - b.slide) * Math.min(1, dt * 3);
  const yaw = b.yaw + rate * dt;
  return { x: b.x + (Math.sin(yaw) * v - Math.cos(yaw) * slide) * dt, z: b.z + (-Math.cos(yaw) * v - Math.sin(yaw) * slide) * dt, yaw, v, steer, slide, pull: (v - b.v) / dt, side: rate * v };
}

/** Push the bus out of walls. Returns the bus and how hard it hit. */
export function bump(b, near) {
  let [x, z, hit] = [b.x, b.z, 0];
  for (const c of BUS.circles) {
    const [px, pz] = [x + Math.sin(b.yaw) * c, z - Math.cos(b.yaw) * c];
    for (const w of near(px, pz)) {
      const [dx, dz] = [w.b[0] - w.a[0], w.b[1] - w.a[1]];
      const t = clamp(((px - w.a[0]) * dx + (pz - w.a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const [ox, oz] = [px - w.a[0] - dx * t, pz - w.a[1] - dz * t];
      const off = Math.hypot(ox, oz);
      if (off >= BUS.radius || off === 0) continue;
      const out = BUS.radius - off;
      x += (ox / off) * out; z += (oz / off) * out;
      hit = Math.max(hit, Math.abs(b.v));
    }
  }
  return hit ? { bus: { ...b, x, z, v: b.v * 0.35 }, hit } : { bus: b, hit: 0 };
}

/** The fastest a careful driver would go here, looking ahead for bends. */
export function safeSpeed(path, d, v) {
  let top = 13;
  for (let k = 0; k <= 6 + v * v / 3; k += 4) {
    const turn = Math.abs(Math.atan2(Math.sin(path.at(d + k + 8).yaw - path.at(d + k - 4).yaw), Math.cos(path.at(d + k + 8).yaw - path.at(d + k - 4).yaw)));
    const bend = Math.max(2.8, Math.sqrt((1.5 * 12) / Math.max(0.02, turn)));
    top = Math.min(top, Math.sqrt(bend * bend + 2 * 1.3 * Math.max(0, k - 4)));
  }
  return top;
}
