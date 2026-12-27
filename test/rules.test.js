import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPath, random } from '../src/data.js';
import { BUS, aim, bump, drive, nose, safeSpeed, startAt } from '../src/drive.js';
import { SHIFTS, atStop, lightAt, pressDoors, realAt, result, startShift, stepShift } from '../src/shift.js';

const raw = JSON.parse(readFileSync(new URL('../site/data/route-6.json', import.meta.url), 'utf8'));
const path = createPath(Array.from({ length: raw.path.length / 2 }, (_, i) => [raw.path[i * 2] / 10, raw.path[i * 2 + 1] / 10]));
const DT = 1 / 60;

test('the path answers where and how far', () => {
  const p = createPath([[0, 0], [10, 0], [10, 10]]);
  assert.equal(p.length, 20);
  assert.deepEqual([p.at(15).x, p.at(15).z], [10, 5]);
  const q = p.project(5, 2);
  assert.equal(q.d, 5);
  assert.equal(q.side, 2); // south of a line going east is its right side
});
test('stops are in order and every recorded run covers them', () => {
  assert.equal(raw.stops.length, 16);
  raw.stops.forEach((s, i) => assert.ok(!i || s.d > raw.stops[i - 1].d, s.name));
  assert.ok(raw.runs.length >= 10);
  for (const r of raw.runs) { assert.equal(r.late.length, 16); assert.equal(r.sched.length, 16); }
});
test('the steering help can follow the whole real route', () => {
  let bus = startAt(path, 25);
  let d = 25;
  let worst = 0;
  for (let i = 0; i < 60 * 900 && d < path.length - 30; i++) {
    const top = safeSpeed(path, d, bus.v);
    bus = drive(bus, { go: bus.v < top ? 1 : 0, brake: bus.v > top + 0.5 ? 0.6 : 0, steer: 0, help: aim(bus, path, d), held: false }, DT);
    const n = nose(bus);
    const at = path.project(n.x, n.z, d);
    d = at.d; worst = Math.max(worst, at.off);
  }
  assert.ok(d > path.length - 40, `only reached ${d}`);
  // A 12 metre bus swings wide at the two tight corners on campus. Anything more would mean it is lost.
  assert.ok(worst < 2.8, `left the lane by ${worst}`);
});
test('brakes stop the bus and walls hold it', () => {
  let b = { ...startAt(path, 25), v: 14 };
  let t = 0;
  while (b.v > 0) { b = drive(b, { go: 0, brake: 1, steer: 0, help: null, held: false }, DT); t += DT; if (t > 9) break; }
  assert.ok(t > 2.5 && t < 5, `${t}`);
  const wall = { a: [-20, -10], b: [20, -10] };
  const hit = bump({ x: 0, z: -2, yaw: 0, v: 5 }, () => [wall]);
  assert.equal(hit.hit, 5);
  assert.ok(hit.bus.z - BUS.circles.at(-1) >= -10 + BUS.radius - 0.01);
});
const world = { stops: raw.stops };
const still = (d) => ({ d, side: 0, v: 0, pull: 0, lean: 0, hit: 0, red: false });
test('a perfect shift has no faults and is on time', () => {
  for (const plan of SHIFTS) {
    let s = startShift(world, plan, raw.runs.find((q) => q.late[plan.from] > 60));
    while (!s.done) {
      const stop = s.stops[s.next];
      while (s.time < stop.due - 30) s = stepShift(s, still(stop.d - 60), 0.5);
      s = stepShift(s, still(stop.d), 0.1);
      assert.ok(atStop(s, still(stop.d)));
      s = pressDoors(s, still(stop.d));
      while (s.busy > 0) s = stepShift(s, still(stop.d), 0.25);
      s = pressDoors(s, still(stop.d));
      assert.ok(s.riders >= 0);
    }
    const r = result(s);
    assert.deepEqual([s.missed, s.jolts, s.early], [0, 0, 0]);
    assert.ok(r.better && r.score > 72, `${plan.id} ${r.score} ${r.you}`);
  }
});
test('driving past people counts, and a hard stop upsets them', () => {
  let s = startShift(world, SHIFTS[0], raw.runs[1]);
  s = stepShift(s, { ...still(s.stops[0].d + 30), v: 10 }, DT);
  assert.equal(s.missed, 1);
  assert.equal(s.next, 1);
  s = stepShift(s, { ...still(s.stops[0].d + 40), v: 8, pull: -4 }, DT);
  s = stepShift(s, { ...still(s.stops[0].d + 41), v: 8, pull: -4 }, DT);
  assert.equal(s.jolts, 1);
});
test('the real bus reaches each stop when the recording says', () => {
  const s = startShift(world, SHIFTS[2], raw.runs[3]);
  s.stops.slice(1).forEach((q) => assert.ok(Math.abs(realAt(s, q.due + q.real) - q.d) < 1, q.name));
});
test('lights never let both streets go', () => {
  for (let t = 0; t < 120; t += 0.1) { const l = lightAt(7, t); assert.ok(l.main === 'red' || l.cross === 'red'); }
  const r = random(4); assert.equal(random(4)(), r());
});
