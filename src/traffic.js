// Other cars. They follow the car in front, stop at red lights, and wait behind the bus.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUS, nose } from './drive.js';
import { box, carShape, placeAt, solid, tint } from './props.js';
import { paint } from './ground.js';
import { lightAt } from './shift.js';
import { random } from './data.js';

const PAINT = ['#b9c0d8', '#4c526b', '#a8423f', '#3a6188', '#e4e8f5', '#2f3547', '#73805e', '#c08a3c'];
const [NEAR, FAR, GAP] = [70, 230, 7];

export function buildTraffic(scene, world, crossings, count) {
  const body = new THREE.InstancedMesh(carShape(), solid(), count);
  const lamp = new THREE.InstancedMesh(mergeGeometries([[-0.62, '#fff2d0', -2.33], [0.62, '#fff2d0', -2.33], [-0.66, '#ff2a2a', 2.33], [0.66, '#ff2a2a', 2.33]].map(([x, c, z]) => box(0.34, 0.14, 0.05, x, 0.74, z, c))), new THREE.MeshBasicMaterial({ vertexColors: true }), count);
  const flat = tint(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), '#fff');
  const glow = flat.clone().scale(7, 1, 17).translate(0, 0, -9);
  glow.setAttribute('across', new THREE.Float32BufferAttribute([...glow.attributes.position.array].flatMap((_, i, a) => (i % 3 ? [] : [a[i] / 3.5, (-a[i + 2] - 0.5) / 17, 0, 0])), 4));
  const beamPaint = paint(-3, 'c=vec4(1.,.88,.66,(1.-smoothstep(.1,1.,abs(v.x)))*pow(max(0.,1.-v.y),1.6)*.42);', {}, THREE.AdditiveBlending);
  beamPaint.vertexShader = beamPaint.vertexShader.replace('modelMatrix*vec4', 'modelMatrix*instanceMatrix*vec4');
  const beam = new THREE.InstancedMesh(glow, beamPaint, count);
  beam.renderOrder = -3;
  for (const m of [body, lamp, beam]) { m.frustumCulled = false; scene.add(m); }
  const r = random(5);
  let cars = Array.from({ length: count }, (_, i) => { body.setColorAt(i, new THREE.Color(PAINT[i % PAINT.length])); return { id: i, lane: null, d: 0, v: 0, stop: 0, x: 0, z: 0, yaw: 0, off: 0 }; });
  const signals = world.signals.map((s) => ({ ...s, ...world.path.project(s.x, s.z) })).filter((s) => s.off < 26).sort((a, b) => a.d - b.d);
  const width = (d) => world.wide[Math.max(0, Math.min(world.wide.length - 1, Math.round(d / 4)))];
  const lateral = (lane, d) => { const half = width(d) / 2 - 2.05; const inner = half > 3.6; return lane === 'curb' ? 0 : lane === 'inner' ? (inner ? -3.35 : 0) : lane === 'oncoming' ? -2 * half + (inner ? 3.35 : 0) : -2 * half; };

  function spawn(car, bus, first) {
    const kinds = ['oncoming', 'far', 'oncoming', 'far', 'inner', 'curb', 'cross', 'cross'];
    const lane = kinds[car.id % kinds.length];
    if (lane === 'cross') {
      const near = crossings.filter((c) => Math.abs(c.d - bus.d) < FAR);
      if (!near.length) return { ...car, lane: null };
      const c = near[Math.floor(r() * near.length)];
      const way = r() < 0.5 ? 1 : -1;
      const start = first ? -60 + r() * 30 : -62;
      return cars.some((o) => o.lane === 'cross' && o.at === c && o.way === way && Math.abs(o.d - start) < 11) ? { ...car, lane: null } : { ...car, lane, at: c, way, d: start, v: 8 };
    }
    const ahead = lane === 'oncoming' || lane === 'far' || r() < 0.75;
    const d = bus.d + (ahead ? 1 : -1) * (first ? NEAR + r() * (FAR - NEAR) : ahead ? FAR - 20 + r() * 18 : NEAR + r() * 60);
    if (d < 5 || d > world.path.length - 5 || width(d) < 7 || world.oneWay[Math.round(d / 4)] || (lane === 'inner' && width(d) < 11.5)) return { ...car, lane: null };
    if (cars.some((o) => o.lane === lane && Math.abs(o.d - d) < 14)) return { ...car, lane: null };
    return { ...car, lane, d, v: 9 };
  }
  function step(car, bus, time, dt) {
    if (car.stop > 0) return { ...car, stop: car.stop - dt, v: 0 };
    const cross = car.lane === 'cross';
    const back = car.lane === 'oncoming' || car.lane === 'far';
    const dir = back ? -1 : 1;
    let gap = 99;
    for (const o of cars) {
      if (o === car || o.lane !== car.lane || (cross && (o.at !== car.at || o.way !== car.way))) continue;
      const g = (o.d - car.d) * dir;
      if (g > 0) gap = Math.min(gap, g - 5.4);
    }
    // Anything solid straight ahead, whatever lane it thinks it is in: the bus.
    for (const c of BUS.circles) {
      const [px, pz] = [bus.x + Math.sin(bus.yaw) * c - car.x, bus.z - Math.cos(bus.yaw) * c - car.z];
      const front = px * Math.sin(car.yaw) - pz * Math.cos(car.yaw);
      const wide = Math.abs(px * Math.cos(car.yaw) + pz * Math.sin(car.yaw));
      if (front > 0 && front < 40 && wide < 2.1) gap = Math.min(gap, front - 4.6);
    }
    if (cross) { const l = lightAt(car.at.shift, time).cross; const line = -12.5 - car.d; if (l !== 'green' && line > -1 && line < 45) gap = Math.min(gap, line); }
    else for (const s of signals) { const line = (s.d - car.d) * dir - 13; if (line > -1 && line < 60 && lightAt(s.shift, time).main !== 'green' && !(line < car.v * 0.8 && lightAt(s.shift, time).main === 'amber')) gap = Math.min(gap, line); }
    const bend = cross ? 0 : Math.abs(Math.sin(world.path.at(car.d + dir * 9).yaw - world.path.at(car.d - dir * 3).yaw));
    const top = bend > 0.3 ? 4 : 11.5;
    const safe = Math.max(0, Math.min(top, Math.sqrt(Math.max(0, 2 * 2.6 * (gap - 1.2)))));
    const v = car.v + Math.max(-7 * dt, Math.min(2 * dt, safe - car.v));
    return { ...car, v, d: car.d + v * dt * (cross ? 1 : dir) };
  }
  function place(car) {
    if (car.lane === 'cross') {
      const yaw = car.at.yaw + (car.way < 0 ? Math.PI : 0);
      const [hx, hz] = [Math.sin(yaw), -Math.cos(yaw)];
      return { ...car, yaw, x: car.at.x + hx * car.d - hz * 1.9, z: car.at.z + hz * car.d + hx * 1.9 };
    }
    const p = world.path.at(car.d);
    const off = car.off + (lateral(car.lane, car.d) - car.off) * 0.04;
    return { ...car, off, x: p.x - p.hz * off, z: p.z + p.hx * off, yaw: p.yaw + (car.lane === 'oncoming' || car.lane === 'far' ? Math.PI : 0) };
  }
  return {
    signals,
    reset(bus) { cars = cars.map((c) => ({ ...c, lane: null })); cars.forEach((c, i) => { cars[i] = spawn(c, bus, true); if (cars[i].lane && cars[i].lane !== 'cross') cars[i] = { ...cars[i], off: lateral(cars[i].lane, cars[i].d) }; if (cars[i].lane) cars[i] = place(cars[i]); }); },
    update(bus, time, dt) {
      cars = cars.map((c) => {
        const gone = !c.lane || (c.lane === 'cross' ? c.d > 62 || Math.abs(c.at.d - bus.d) > FAR + 40 : Math.abs(c.d - bus.d) > FAR + 25 || c.d < 4 || c.d > world.path.length - 4);
        if (gone) { const n = r() < dt * 1.6 ? spawn(c, bus, false) : { ...c, lane: null }; return n.lane ? place({ ...n, off: n.lane === 'cross' ? 0 : lateral(n.lane, n.d) }) : n; }
        return place(step(c, bus, time, dt));
      });
      cars.forEach((c, i) => { const size = !c.lane ? 0.0001 : c.lane === 'cross' ? Math.max(0.0001, Math.min(1, (62 - Math.abs(c.d)) / 6)) : 1; const m = placeAt(c.x, 0, c.z, -c.yaw, size); for (const q of [body, lamp, beam]) q.setMatrixAt(i, m); });
      for (const q of [body, lamp, beam]) q.instanceMatrix.needsUpdate = true;
    },
    /** Did the bus touch a car? Cars it touches stop where they are for a while. */
    touch(bus) {
      let hit = null;
      cars = cars.map((c) => {
        if (!c.lane) return c;
        for (const k of BUS.circles) for (const e of [-1.25, 1.25]) {
          const [dx, dz] = [bus.x + Math.sin(bus.yaw) * k - c.x - Math.sin(c.yaw) * e, bus.z - Math.cos(bus.yaw) * k - c.z + Math.cos(c.yaw) * e];
          const off = Math.hypot(dx, dz);
          if (off < BUS.radius + 0.88) { hit = { x: (dx / (off || 1)) * (BUS.radius + 0.88 - off), z: (dz / (off || 1)) * (BUS.radius + 0.88 - off), speed: Math.abs(bus.v) + (c.stop > 0 ? 0 : c.v) * 0.5, fresh: c.stop <= 0 }; return { ...c, stop: 3.5, v: 0 }; }
        }
        return c;
      });
      return hit;
    },
    /** Clear metres in front of the bus, for the automatic driver. */
    ahead(bus) {
      const n = nose(bus);
      let gap = 99;
      for (const c of cars) { if (!c.lane) continue; const [dx, dz] = [c.x - n.x, c.z - n.z]; const f = dx * Math.sin(bus.yaw) - dz * Math.cos(bus.yaw); const w = Math.abs(dx * Math.cos(bus.yaw) + dz * Math.sin(bus.yaw)); if (f > 0 && f < 50 && w < 2.5 + (Math.abs(Math.sin(c.yaw - bus.yaw)) > 0.6 ? 2 : 0)) gap = Math.min(gap, f - 2.75 - 2.4 - 1.5); }
      return gap;
    },
    cars: () => cars,
  };
}

/** Side streets that really carry on both ways through a set of lights. */
export function findCrossings(world, streetAt) {
  return world.signals.flatMap((s) => {
    const at = world.path.project(s.x, s.z);
    if (at.off > 26) return [];
    const along = world.path.at(at.d).yaw;
    for (const turn of [90, 80, 100, 70, 110].map((n) => (n * Math.PI) / 180)) {
      const yaw = along + turn;
      const ok = [-55, -40, -25, 25, 40, 55].every((k) => streetAt(s.x + Math.sin(yaw) * k, s.z - Math.cos(yaw) * k) < 0.5);
      if (ok) return [{ x: s.x, z: s.z, d: at.d, yaw, shift: s.shift }];
    }
    return [];
  });
}
