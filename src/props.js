// Everything beside the road: lamps, lights, trees, bus stops, parked cars, railings, falling snow.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inside, nearestOn, random } from './data.js';
import { mesh, paint } from './ground.js';
import { lightAt } from './shift.js';

export const tint = (geometry, colour) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const c = new THREE.Color(colour);
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c.toArray()).flat(), 3));
  g.deleteAttribute('uv');
  return g;
};
export const box = (w, h, d, x, y, z, colour) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour);
export const solid = () => new THREE.MeshLambertMaterial({ vertexColors: true });
const glowing = () => new THREE.MeshBasicMaterial({ vertexColors: true });

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
export const placeAt = (x, y, z, turn = 0, s = 1, tall = s) => M.compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(UP, turn), new THREE.Vector3(s, tall, s));
function crowd(scene, geometry, material, spots, cell = 260) {
  // Split by area so that whatever is behind the camera is skipped.
  for (const group of Map.groupBy(spots, (s) => `${Math.floor(s[0] / cell)},${Math.floor(s[1] / cell)}`).values()) {
    const m = new THREE.InstancedMesh(geometry, material, group.length);
    group.forEach(([x, z, turn = 0, size = 1, colour], i) => { m.setMatrixAt(i, placeAt(x, 0, z, turn, size)); if (colour) m.setColorAt(i, new THREE.Color(colour)); });
    m.computeBoundingSphere();
    scene.add(m);
  }
}
function pools(scene, spots, radius, colour, power) {
  const out = { pos: [], across: [], index: [] };
  for (const [x, z] of spots) { const k = out.pos.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { out.pos.push(x + a * radius, 0, z + b * radius); out.across.push(a, b, 0, 0); } out.index.push(k, k + 2, k + 1, k, k + 3, k + 2); }
  scene.add(mesh(out, paint(-5, `float d=length(v.xy); float f=max(0.,1.-d); c=vec4(${colour},f*f*${power});`, {}, THREE.AdditiveBlending)));
}

export function buildProps(scene, world, near) {
  const r = random(66);
  const { street, wall } = near;
  const clear = (x, z, gap) => street(x, z) > gap && wall(x, z) > 2.6;
  const lamps = [];
  const parked = [];
  const trees = world.trees.map(([x, z]) => [x, z, r() * 6, 0.8 + r() * 0.5]);
  const firs = [];
  const rails = [];
  for (const road of world.roads) {
    let left = 12;
    let side = 1;
    road.points.slice(1).forEach((b, i) => {
      const a = road.points[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!len) return;
      const [hx, hz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const at = (d, off) => [a[0] + hx * d - hz * off, a[1] + hz * d + hx * off];
      if (road.bridge) for (let d = 1; d < len; d += 2) for (const s of [-1, 1]) rails.push([...at(d, s * (road.w / 2 + (road.rank ? 3.4 : 0.9))), -Math.atan2(hz, hx)]);
      for (let d = 0; d < len; d += 9) {
        left -= 9;
        if (left <= 0 && road.rank && !road.bridge) { left = road.rank === 2 ? 34 : 48; side = -side; const p = at(d, side * (road.w / 2 + 1.3)); if (street(...p) > 0.9 && wall(...p) > 0.8) lamps.push([...p, Math.atan2(-hz, hx) + (side > 0 ? 0 : Math.PI), 1]); }
        const away = r();
        if (road.rank === 1 && away < 0.42) { const p = at(d, (r() < 0.5 ? 1 : -1) * (road.w / 2 - 0.9)); if (r() < 0.5) parked.push([...p, -Math.atan2(hz, hx) + Math.PI / 2, 1, ['#8d95ad', '#5a6078', '#a3413f', '#3d5a80', '#c9cede', '#3c4152', '#6c7a5c'][Math.floor(r() * 7)]]); }
        if (road.rank && away > 0.62) { const p = at(d, (r() < 0.5 ? 1 : -1) * (road.w / 2 + 5.4 + r() * 8)); if (clear(...p, 3.6)) (r() < 0.25 ? firs : trees).push([...p, r() * 6, 0.75 + r() * 0.65]); }
      }
    });
  }
  // Woods are filled in with made-up trees: the map says where the woods are, not where each tree stands.
  for (const [ring] of world.woods) {
    const [xs, zs] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const tries = Math.min(420, ((x1 - x0) * (z1 - z0)) / 85);
    for (let i = 0; i < tries; i++) { const p = [x0 + r() * (x1 - x0), z0 + r() * (z1 - z0)]; if (inside(p, ring) && clear(...p, 4) && world.path.project(...p).off < 260) (r() < 0.35 ? firs : trees).push([...p, r() * 6, 0.9 + r() * 0.8]); }
  }
  const pole = mergeGeometries([box(0.16, 7.6, 0.16, 0, 3.8, 0, '#3a4263'), box(0.1, 0.1, 1.9, 0, 7.5, -0.9, '#3a4263'), box(0.34, 0.14, 0.9, 0, 7.46, -1.9, '#3a4263')]);
  crowd(scene, pole, solid(), lamps);
  crowd(scene, box(0.28, 0.06, 0.8, 0, 7.36, -1.9, '#ffe2b0'), glowing(), lamps);
  const under = lamps.map(([x, z, t]) => [x - Math.sin(t) * 1.9, z - Math.cos(t) * 1.9]);
  pools(scene, under, 15, 'vec3(1.,.62,.28)', 0.55);
  glows(scene, under.map(([x, z]) => [x, 7.3, z]), '#ffb469', 3.4);

  const snowy = '#dfe6fb';
  const bare = [box(0.34, 3.4, 0.34, 0, 1.7, 0, '#4c4458')];
  for (let i = 0; i < 16; i++) { const up = 0.35 + r() * 0.75; const len = 2 + r() * 2.2; const g = new THREE.BoxGeometry(0.11, len, 0.11).translate(0, len / 2, 0).rotateZ(up).rotateY((i / 16) * 6.28 + r()).translate(0, 2.3 + r() * 2.4, 0); bare.push(tint(g, i % 3 ? '#574f66' : '#aab2d0')); }
  crowd(scene, mergeGeometries(bare), solid(), trees);
  const cone = (rad, h, y, c) => tint(new THREE.ConeGeometry(rad, h, 7).translate(0, y, 0), c);
  crowd(scene, mergeGeometries([box(0.3, 1.2, 0.3, 0, 0.6, 0, '#4a3f4c'), cone(2, 3.2, 2.5, '#2d4a55'), cone(1.55, 2.8, 4, '#38596a'), cone(1.05, 2.4, 5.4, '#6f8fa8'), cone(0.6, 1.5, 6.6, snowy)]), solid(), firs);
  crowd(scene, carShape('#ffffff', true), solid(), parked);
  crowd(scene, mergeGeometries([box(2, 0.14, 0.12, 0, 1.1, 0, '#8f9ac2'), box(0.12, 1.1, 0.12, 0, 0.55, 0, '#6d78a3'), box(2, 0.08, 0.08, 0, 0.6, 0, '#6d78a3')]), solid(), rails);
  return { lamps: lamps.length, trees: trees.length + firs.length };
}

export function glows(scene, spots, colour, size) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(spots.flat(), 3));
  const m = new THREE.PointsMaterial({ map: halo(), color: colour, size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  scene.add(p);
  return p;
}
let haloMap = null;
export function halo() {
  if (haloMap) return haloMap;
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const g = c.getContext('2d');
  const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, 'rgba(255,255,255,.9)'); f.addColorStop(0.18, 'rgba(255,255,255,.4)'); f.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  haloMap = new THREE.CanvasTexture(c);
  return haloMap;
}

/** Forward is -z. White parts take the car's own colour. */
export function carShape(paintwork = '#ffffff', snow = false) {
  const side = new THREE.Shape([[-2.2, 0.35], [2.2, 0.35], [2.25, 0.85], [1.75, 1], [1, 1.02], [0.45, 1.48], [-1.2, 1.5], [-1.85, 1.02], [-2.25, 0.95]].map(([a, b]) => new THREE.Vector2(a, b)));
  const body = new THREE.ExtrudeGeometry(side, { depth: 1.66, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 1, steps: 1 }).translate(0, 0, -0.83).rotateY(Math.PI / 2);
  const glass = new THREE.Shape([[0.86, 1.04], [0.4, 1.42], [-1.12, 1.43], [-1.62, 1.04]].map(([a, b]) => new THREE.Vector2(a, b)));
  const panes = new THREE.ExtrudeGeometry(glass, { depth: 1.86, bevelEnabled: false }).translate(0, 0, -0.93).rotateY(Math.PI / 2);
  const wheel = (x, z) => tint(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10).rotateZ(Math.PI / 2).translate(x, 0.34, z), '#10131f');
  const screen = tint(new THREE.PlaneGeometry(1.5, 0.62).rotateX(-0.88).translate(0, 1.27, -0.76), '#141a2c');
  const back = tint(new THREE.PlaneGeometry(1.45, 0.72).rotateY(Math.PI).rotateX(0.95).translate(0, 1.29, 1.6), '#141a2c');
  const parts = [tint(body, paintwork), tint(panes, '#141a2c'), screen, back, wheel(-0.82, -1.35), wheel(0.82, -1.35), wheel(-0.82, 1.35), wheel(0.82, 1.35)];
  return mergeGeometries(snow ? [...parts, box(1.5, 0.12, 1.5, 0, 1.6, 0.4, '#e8edff'), box(1.5, 0.1, 0.9, 0, 1.1, -1.5, '#e8edff')] : parts);
}

/** Working traffic lights. update(time) turns them. */
export function buildSignals(scene, world) {
  const frame = mergeGeometries([box(0.2, 6.2, 0.2, 0, 3.1, 0, '#3a4263'), box(3.6, 0.14, 0.14, -1.8, 6, 0, '#3a4263'), box(0.42, 1.25, 0.34, -3.5, 5.6, 0, '#d9a62e'), box(0.42, 1.25, 0.34, 0, 4.2, 0.1, '#d9a62e')]);
  const spots = world.signals.flatMap((s) => [0, 1, 2, 3].map((k) => {
    const yaw = Math.PI / 2 + s.angle + (k * Math.PI) / 2;
    const [hx, hz] = [Math.sin(yaw), -Math.cos(yaw)];
    let out = 10; // far side of the junction, on the right, pushed out until it is off the road
    let p = [s.x, s.z];
    for (; out < 17; out += 1) { p = [s.x + hx * out - hz * (out * 0.72), s.z + hz * out + hx * (out * 0.72)]; if (world.offRoad(...p) > 0.6) break; }
    return { p, yaw, s, main: k % 2 === 0 };
  }));
  // k = 0 follows the road nearest the junction, which may be the side street, so ask the route which one it is.
  const facing = spots.map((q) => { const at = world.path.project(q.s.x, q.s.z); const yaw = world.path.at(at.d).yaw; return { ...q, main: at.off < 30 ? Math.abs(Math.cos(yaw - q.yaw)) > 0.7 : q.main }; });
  crowd(scene, frame, solid(), facing.map(({ p, yaw }) => [...p, -yaw]));
  const bulbs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.15, 12), new THREE.MeshBasicMaterial(), facing.length * 6);
  bulbs.frustumCulled = false;
  scene.add(bulbs);
  const blur = glows(scene, facing.flatMap(({ p, yaw }) => [[-3.5, 5.6], [0, 4.2]].map(([x, y]) => [p[0] + Math.cos(yaw) * x - Math.sin(yaw) * 0.25, y, p[1] + Math.sin(yaw) * x + Math.cos(yaw) * 0.25])), '#ffffff', 2.6);
  blur.material.vertexColors = true;
  blur.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(facing.length * 6), 3));
  facing.forEach(({ p, yaw }, i) => [[-3.5, 5.6, 0.19], [0, 4.2, 0.29]].forEach(([x, y, z], j) => [0.38, 0, -0.38].forEach((up, k) => bulbs.setMatrixAt(i * 6 + j * 3 + k, placeAt(p[0] + Math.cos(yaw) * x - Math.sin(yaw) * z, y + up, p[1] + Math.sin(yaw) * x + Math.cos(yaw) * z, -yaw)))));
  const [ON, OFF] = [{ red: new THREE.Color('#ff3b30'), amber: new THREE.Color('#ffb020'), green: new THREE.Color('#2dffa0') }, new THREE.Color('#1c1c24')];
  let shown = '';
  return (time) => {
    const now = facing.map((f) => lightAt(f.s.shift, time)[f.main ? 'main' : 'cross']);
    if (now.join() === shown) return;
    shown = now.join();
    now.forEach((c, i) => { for (const j of [0, 1]) { ['red', 'amber', 'green'].forEach((n, k) => bulbs.setColorAt(i * 6 + j * 3 + k, n === c ? ON[n] : OFF)); blur.geometry.attributes.color.setXYZ(i * 2 + j, ON[c].r, ON[c].g, ON[c].b); } });
    bulbs.instanceColor.needsUpdate = true;
    blur.geometry.attributes.color.needsUpdate = true;
  };
}

const COATS = ['#4f2a84', '#4f2a84', '#d3563f', '#2f6f8f', '#e0b040', '#3a4060', '#86a06a', '#c9cede', '#a14a72'];
/** Stops, and the people waiting at them. */
export function buildStops(scene, world) {
  const spot = (stop) => { const p = world.path.at(stop.d); return (ahead, right) => [p.x + p.hx * ahead - p.hz * right, p.z + p.hz * ahead + p.hx * right]; };
  const frames = world.stops.map((s) => { const at = spot(s); return { at, yaw: world.path.at(s.d).yaw, s }; });
  crowd(scene, mergeGeometries([box(0.1, 3, 0.1, 0, 1.5, 0, '#aab4d8'), box(0.62, 0.9, 0.06, 0.34, 2.6, 0, '#1f8f5f'), box(0.42, 0.42, 0.08, 0.34, 2.72, 0, '#ffffff')]), solid(), frames.map((f) => [...f.at(2.2, 3), -f.yaw]));
  crowd(scene, mergeGeometries([box(1.5, 0.12, 4, 0, 2.5, 0, '#dfe6fb'), box(0.06, 2.3, 4, 0.7, 1.25, 0, '#7f8fc4'), box(0.08, 2.5, 0.08, -0.65, 1.25, 1.9, '#3a4263'), box(0.08, 2.5, 0.08, -0.65, 1.25, -1.9, '#3a4263'), box(0.4, 0.08, 2.6, 0.4, 0.5, 0, '#8a6a4c')]), solid(), frames.map((f) => [...f.at(-3.4, 5.2), -f.yaw]));
  pools(scene, frames.map((f) => f.at(-3, 4.6)), 7, 'vec3(.75,.9,1.)', 0.5);
  const mark = { pos: [], across: [], index: [] };
  const target = mesh({ pos: [-1.6, 0, 8, 1.6, 0, 8, 1.6, 0, -9.5, -1.6, 0, -9.5], across: [-1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, -1, 1, 0, 0], index: [0, 1, 2, 0, 2, 3] }, paint(-4, 'float e=max(abs(v.x),abs(v.y*2.-1.)); float b=smoothstep(.86,.95,e); c=vec4(.35,1.,.72,(b*.75+.12+.12*sin(uTime*4.-v.y*9.))*uOn);', { uTime: { value: 0 }, uOn: { value: 1 } }, THREE.AdditiveBlending));
  scene.add(target);
  const coat = new THREE.InstancedMesh(mergeGeometries([tint(new THREE.CapsuleGeometry(0.25, 0.62, 3, 8).translate(0, 1.05, 0), '#ffffff'), box(0.15, 0.62, 0.17, -0.11, 0.31, 0, '#2a3050'), box(0.15, 0.62, 0.17, 0.11, 0.31, 0, '#2a3050')]), solid(), 160);
  const head = new THREE.InstancedMesh(mergeGeometries([tint(new THREE.SphereGeometry(0.16, 8, 6).translate(0, 1.72, 0), '#ffffff')]), solid(), 160);
  const hat = new THREE.InstancedMesh(mergeGeometries([tint(new THREE.SphereGeometry(0.175, 8, 4, 0, 6.3, 0, 1.5).translate(0, 1.76, 0), '#ffffff')]), solid(), 160);
  for (const m of [coat, head, hat]) { m.frustumCulled = false; m.count = 0; scene.add(m); }
  let people = [];
  return {
    target,
    /** Put each stop's riders on the pavement. */
    fill(stops) {
      const r = random(Math.round(stops[0].d) + stops.length);
      people = stops.flatMap((s, i) => { const at = spot(s); return Array.from({ length: s.on }, (_, k) => ({ stop: i, k, home: at(-0.5 - k * 0.95 + r() * 0.4, 3.1 + r() * 1.6), door: at(1.4, 1.2), turn: r() * 6, tall: 0.9 + r() * 0.18, walk: 0 })); });
      const skins = ['#f1c9a5', '#c68c63', '#8a5a3c', '#e0b08a', '#5e3f2d'];
      for (const m of [coat, head, hat]) m.count = people.length;
      people.forEach((_, i) => { coat.setColorAt(i, new THREE.Color(COATS[Math.floor(r() * COATS.length)])); head.setColorAt(i, new THREE.Color(skins[Math.floor(r() * 5)])); hat.setColorAt(i, new THREE.Color(COATS[Math.floor(r() * COATS.length)])); });
      for (const m of [coat, head, hat]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    },
    /** at: the stop being served, share: how much of the boarding is done, bus: where to look */
    update(time, shift, bus) {
      const stop = shift?.stops[shift.next];
      const here = shift?.doors && shift.arrived !== null;
      const total = stop ? stop.on : 0;
      const share = here && stop ? 1 - shift.busy / Math.max(0.1, 1 + (stop.on + stop.off) * 0.85) : 0;
      people.forEach((p, i) => {
        const gone = p.stop < (shift?.next ?? 0) && shift.late[p.stop] !== null;
        const goal = here && p.stop === shift.next ? Math.max(0, Math.min(1, share * (total + 1) - p.k)) : gone ? 1 : 0;
        p.walk = goal; // a drawing detail, so it is updated in place
        const [x, z] = [p.home[0] + (p.door[0] - p.home[0]) * goal, p.home[1] + (p.door[1] - p.home[1]) * goal];
        const hop = goal > 0 && goal < 1 ? Math.abs(Math.sin(goal * 14)) * 0.08 : Math.sin(time * 2 + p.turn) * 0.015;
        const matrix = placeAt(x, hop, z, Math.atan2(-(bus.x - x), -(bus.z - z)), goal >= 1 ? 0.0001 : p.tall);
        for (const m of [coat, head, hat]) m.setMatrixAt(i, matrix);
      });
      for (const m of [coat, head, hat]) m.instanceMatrix.needsUpdate = true;
      target.visible = Boolean(stop) && !shift.done;
      if (!stop) return;
      const p = world.path.at(stop.d);
      target.position.set(p.x, 0, p.z);
      target.rotation.y = -p.yaw;
      target.material.uniforms.uTime.value = time;
      target.material.uniforms.uOn.value = shift.doors ? 0.25 : 1;
    },
  };
}

export function buildSnow(scene, count) {
  const g = new THREE.BufferGeometry();
  const r = random(9);
  g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, () => r()), 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, eye: { value: new THREE.Vector3() }, px: { value: 1 } },
    vertexShader: 'uniform float t; uniform vec3 eye; uniform float px; varying float a; void main(){ vec3 s=vec3(70.,34.,70.); vec3 q=position*s; q.y-=t*(2.2+position.x*1.6); q.x+=t*1.5+sin(t*.9+position.z*40.)*.7; q.z+=sin(t*.7+position.x*30.)*.7; q=mod(q-eye,s)-s*.5+eye; vec4 v=viewMatrix*vec4(q,1.); a=smoothstep(.8,4.,-v.z)*(1.-smoothstep(22.,35.,-v.z)); gl_PointSize=min(9.,px*(16.+position.y*22.)/-v.z); gl_Position=projectionMatrix*v; }',
    fragmentShader: 'varying float a; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(.86,.9,1.,smoothstep(.5,.15,d)*a*.75); }',
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = 5;
  scene.add(p);
  return (time, eye, px) => { m.uniforms.t.value = time; m.uniforms.eye.value.copy(eye); m.uniforms.px.value = px; };
}
export function buildSky(scene, SKY) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { low: { value: new THREE.Color(SKY.fog) }, top: { value: new THREE.Color(SKY.top) }, glow: { value: new THREE.Color(SKY.glow) } },
    vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); }',
    fragmentShader: `varying vec3 p; uniform vec3 low,top,glow; void main(){ float h=max(0.,p.y); vec3 c=mix(low,top,smoothstep(0.,.55,h)); c=mix(c,glow,(1.-smoothstep(0.02,.3,h))*.4*smoothstep(-.4,1.,p.z)*smoothstep(0.,.06,h)); gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), m);
  s.frustumCulled = false;
  s.renderOrder = -30;
  scene.add(s);
}
export const distanceTo = (grid, extra = 0) => (x, z) => grid(x, z).reduce((best, s) => Math.min(best, nearestOn(s, x, z).off - (s.half ?? 0) - extra), 99);
