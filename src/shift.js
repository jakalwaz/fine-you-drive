// The rules of a shift: the timetable, the doors, the riders, and what the real bus did. No graphics.
import { random } from './data.js';

export const LIMITS = { near: 9, side: 2.6, still: 0.35, passed: 22, jolt: 3.1, lean: 2.75, early: -60, board: 0.85 };
export const SHIFTS = [
  { id: 'row', name: 'Richmond Row', from: 9, to: 15, about: 'Oxford to King. Bars, lights, five minutes.' },
  { id: 'campus', name: 'Campus', from: 0, to: 4, about: 'University Hospital to Huron, over the river.' },
  { id: 'all', name: 'The whole 6', from: 0, to: 15, about: 'Hospital to downtown. Thirteen minutes.' },
];
/** Traffic lights: seconds of green for the route, then amber, then the side street goes. */
export const CYCLE = { green: 24, amber: 3.4, clear: 1.4, cross: 13 };
const ROUND = CYCLE.green + CYCLE.amber + CYCLE.clear * 2 + CYCLE.cross;
export function lightAt(shift, time) {
  const t = (((time + shift) % ROUND) + ROUND) % ROUND;
  const [g, a] = [CYCLE.green, CYCLE.green + CYCLE.amber];
  return { main: t < g ? 'green' : t < a ? 'amber' : 'red', cross: t > a + CYCLE.clear && t < ROUND - CYCLE.clear - 2.5 ? 'green' : t >= ROUND - CYCLE.clear - 2.5 && t < ROUND - CYCLE.clear ? 'amber' : 'red' };
}

export function startShift(world, plan, run, seed = run.start) {
  const r = random(seed + plan.from);
  const all = world.stops.slice(plan.from, plan.to + 1);
  let aboard = plan.from ? 6 + Math.floor(r() * 9) : 0;
  const stops = all.map((s, i) => {
    const last = i === all.length - 1;
    const off = last || !aboard || r() < 0.3 ? 0 : Math.min(aboard, 1 + Math.floor(r() * 4));
    const on = last ? 0 : i === 0 ? 3 + Math.floor(r() * 4) : r() < 0.28 ? 0 : 1 + Math.floor(r() * r() * 8);
    aboard += on - off;
    const j = plan.from + i;
    return { ...s, on, off, last, due: run.sched[j] - run.sched[plan.from], real: run.late[j] };
  });
  // You take over from the real driver, exactly as late as they were.
  return { plan, run, stops, next: 0, time: Math.max(0, stops[0].real) - 6, doors: false, busy: 0, arrived: null, riders: plan.from ? stops.reduce((s, q) => s + q.off, 0) + 4 : 0, late: stops.map(() => null), missed: 0, jolts: 0, crashes: 0, reds: 0, early: 0, calm: 0, done: false, events: [] };
}

/** at: { d, side, v, pull, lean, hit, red } for this frame. Returns the next state with whatever just happened in events. */
export function stepShift(s, at, dt) {
  if (s.done) return { ...s, events: [] };
  const events = [];
  const now = { ...s, time: s.time + dt, calm: Math.max(0, s.calm - dt), events };
  const stop = now.stops[now.next];
  const there = atStop(now, at);
  if (there && now.arrived === null && at.v < LIMITS.still) now.arrived = now.time - stop.due;
  if (now.doors && there && now.busy > 0) {
    now.busy = Math.max(0, now.busy - dt);
    if (now.busy === 0) { now.riders += stop.last ? -now.riders : stop.on - stop.off; events.push({ kind: 'boarded', stop }); }
  }
  if (stop && at.d > stop.d + LIMITS.passed && !now.doors) {
    if (stop.on || stop.off || stop.last) { now.missed += 1; events.push({ kind: 'missed', stop }); } else events.push({ kind: 'passed', stop });
    now.late = now.late.with(now.next, stop.on || stop.off || stop.last ? null : now.time - stop.due);
    now.next += 1; now.arrived = null;
    if (stop.last) { now.done = true; events.push({ kind: 'done' }); } else events.push({ kind: 'next', stop: now.stops[now.next] });
  }
  if (now.riders > 0 && now.calm === 0 && Math.abs(at.v) > 0.8 && (at.pull < -LIMITS.jolt || Math.abs(at.lean) > LIMITS.lean)) { now.jolts += 1; now.calm = 2.5; events.push({ kind: 'jolt' }); }
  if (at.hit > 1) { now.crashes += 1; now.calm = 2.5; events.push({ kind: 'crash', hard: at.hit }); }
  if (at.red) { now.reds += 1; events.push({ kind: 'red' }); }
  return now;
}
export const atStop = (s, at) => { const stop = s.stops[s.next]; return Boolean(stop) && Math.abs(at.d - stop.d) < LIMITS.near && Math.abs(at.side) < LIMITS.side; };

/** The door button. */
export function pressDoors(s, at) {
  if (s.done || Math.abs(at.v) > LIMITS.still) return s.done ? s : { ...s, events: [{ kind: 'moving' }] };
  if (!s.doors) {
    const here = atStop(s, at);
    const stop = s.stops[s.next];
    const busy = here ? 1 + (stop.last ? Math.min(6, s.riders * 0.4) : (stop.on + stop.off) * LIMITS.board) : 0;
    return { ...s, doors: true, busy, events: [{ kind: 'open', stop: here ? stop : null }] };
  }
  if (!atStop(s, at)) return { ...s, doors: false, busy: 0, events: [{ kind: 'close' }] };
  if (s.busy > 0) return { ...s, events: [{ kind: 'wait' }] };
  const stop = s.stops[s.next];
  const leave = s.time - stop.due;
  const events = [{ kind: 'close', stop }];
  const early = !stop.last && s.next > 0 && leave < LIMITS.early;
  if (early) events.push({ kind: 'early' });
  events.push(stop.last ? { kind: 'done' } : { kind: 'next', stop: s.stops[s.next + 1] });
  // Arriving early and waiting for the timetable counts as on time, like it does for a real driver.
  return { ...s, doors: false, late: s.late.with(s.next, Math.max(s.arrived ?? leave, Math.min(0, leave))), early: s.early + (early ? 1 : 0), next: s.next + 1, arrived: null, done: stop.last, events };
}

/** How far along the real bus was at this moment. */
export function realAt(s, time) {
  const t = s.stops.map((q) => q.due + q.real);
  if (time <= t[0]) return s.stops[0].d - Math.min(60, (t[0] - time) * 6);
  for (let i = 1; i < t.length; i++) {
    if (time > t[i]) continue;
    const wait = Math.min(9, Math.max(0, (t[i] - t[i - 1]) * 0.3));
    const k = Math.max(0, (time - t[i - 1] - wait) / Math.max(1, t[i] - t[i - 1] - wait));
    return s.stops[i - 1].d + (s.stops[i].d - s.stops[i - 1].d) * k;
  }
  return s.stops.at(-1).d + Math.min(400, (time - t.at(-1)) * 7);
}
const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
export function result(s) {
  const mine = s.late.map((l, i) => ({ l, i })).filter((q) => q.i > 0 && q.l !== null);
  const off = (l) => (l < 0 ? Math.max(0, -l - 60) : l);
  const you = mean(mine.map((q) => off(q.l)));
  const real = mean(mine.map((q) => off(s.stops[q.i].real)));
  const base = you < 30 ? 100 : 72 + Math.max(-45, Math.min(28, (real - you) / 3));
  const score = Math.max(0, Math.round(base - s.missed * 12 - s.reds * 8 - s.crashes * 5 - s.jolts * 2 - s.early * 4));
  return { you, real, score, last: s.late.at(-1), realLast: s.stops.at(-1).real, better: mine.length > 0 && you < real };
}
export const clock = (sec) => { const n = Math.abs(Math.round(sec)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
