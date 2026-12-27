// The bus: a rounded body with its sides painted on canvas, so windows, riders and signs can change.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUS } from './drive.js';
import { mesh, paint } from './ground.js';
import { box, glows, solid, tint } from './props.js';

const [H, FLOOR, PX] = [3.05, 0.32, 150];
const [WHITE, GREEN, DARK] = ['#eef1fb', '#25b076', '#141829'];
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w * PX), height: Math.round(h * PX) });
const texture = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
/** Two canvases drawn together: what light falls on, and what glows by itself. */
function skin(w, h) {
  const [base, glow] = [canvas(w, h), canvas(w, h)];
  const [b, g] = [base.getContext('2d'), glow.getContext('2d')];
  for (const c of [b, g]) c.scale(PX, PX);
  const maps = [texture(base), texture(glow)];
  const material = new THREE.MeshLambertMaterial({ map: maps[0], emissiveMap: maps[1], emissive: '#ffffff' });
  return { b, g, w, h, material, done() { maps.forEach((m) => { m.needsUpdate = true; }); } };
}
const rect = (c, colour, x, y, w, h, r = 0) => { c.fillStyle = colour; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };

function inside(s, x, y, w, h, riders, seed) {
  rect(s.b, '#0c1022', x, y, w, h, 0.06);
  s.g.save();
  s.g.beginPath(); s.g.roundRect(x, y, w, h, 0.06); s.g.clip();
  const f = s.g.createLinearGradient(0, y, 0, y + h);
  f.addColorStop(0, '#fff0cf'); f.addColorStop(0.16, '#d9b685'); f.addColorStop(1, '#5a4a52');
  s.g.fillStyle = f; s.g.fillRect(x, y, w, h);
  rect(s.g, '#c9963a', x + w * 0.48, y, 0.035, h);
  for (let k = 0; k < Math.floor(w / 0.62); k++) {
    const px = x + 0.34 + k * 0.62;
    rect(s.g, '#2c4a7c', px - 0.22, y + h - 0.42, 0.44, 0.5, 0.08);
    if (((k * 7 + seed * 5) % 11) / 11 < riders) { s.g.fillStyle = ['#241d33', '#35243d', '#1c2a44'][(k + seed) % 3]; s.g.beginPath(); s.g.arc(px, y + h - 0.52, 0.13, 0, 7); s.g.fill(); rect(s.g, s.g.fillStyle, px - 0.21, y + h - 0.38, 0.42, 0.6, 0.12); }
  }
  s.g.restore();
}
function side(s, right, riders, sign) {
  const { b, g, w, h } = s;
  // x runs from the left of the picture. On the right-hand side of the bus the front is on the right.
  const X = (fromFront, wide) => (right ? w - fromFront - wide : fromFront);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  b.fillStyle = WHITE; b.fillRect(0, 0, w, h);
  b.fillStyle = GREEN;
  b.beginPath(); // a rising green sweep towards the back
  const at = (fromFront) => (right ? w - fromFront : fromFront);
  b.moveTo(at(3.2), h); b.bezierCurveTo(at(6), h - 0.2, at(6.6), 1.72, at(9.2), 1.62); b.lineTo(at(w), 1.62); b.lineTo(at(w), h); b.fill();
  b.fillStyle = '#146b46'; b.fillRect(X(9.6, 2.6), 0, 2.6, 0.62);
  rect(b, DARK, X(0.35, 9.2), 0.42, 9.2, 1.22, 0.1);
  const windows = right ? [[1.95, 1.55], [3.58, 1.55], [6.75, 1.3], [8.12, 1.36]] : [[0.42, 1.3], [1.82, 1.6], [3.5, 1.6], [5.18, 1.6], [6.86, 1.3], [8.24, 1.25]];
  windows.forEach(([d, wide], i) => inside(s, X(d, wide), 0.48, wide, 1.08, d < 1.7 ? 0 : riders, i + (right ? 0 : 6)));
  if (right) for (const d of [0.42, 5.28]) inside(s, X(d, 1.32), 0.48, 1.32, 2.12, 0, 3);
  for (const d of [2.75, 8.85]) { b.fillStyle = '#0a0d18'; b.beginPath(); b.arc(at(d), h + 0.02, 0.62, 0, 7); b.fill(); }
  rect(b, '#ffffff', X(4.35, 0.62), 1.82, 0.62, 0.5, 0.06); b.fillStyle = GREEN; b.font = '800 .44px Barlow'; b.textAlign = 'center'; b.textBaseline = 'middle'; b.fillText('6', X(4.35, 0.62) + 0.31, 2.09);
  if (right) { rect(b, '#05060b', X(2.1, 1.3), 0.12, 1.3, 0.25, 0.03); led(g, sign, X(2.1, 1.3) + 0.65, 0.25, 0.2, 1.2); }
  b.fillStyle = '#b9c1dc'; for (const d of [4.95, 9.62]) b.fillRect(X(d, 0.012), 0, 0.012, h);
  for (const d of [0.12, 4.9, 11.9]) rect(g, '#ff9a2e', X(d, 0.12), 2.2, 0.12, 0.06);
  s.done();
}
function led(g, text, x, y, size, wide) { g.fillStyle = '#ffb13d'; g.font = `900 ${size}px Doto, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y, wide); }
function front(s, sign) {
  const { b, g, w, h } = s;
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  b.fillStyle = WHITE; b.fillRect(0, 0, w, h);
  rect(b, '#05060b', 0.1, 0.06, w - 0.2, 0.46, 0.08);
  led(g, sign, w / 2, 0.3, 0.3, w - 0.36);
  rect(b, '#0a0f20', 0.08, 0.56, w - 0.16, 1.22, 0.1);
  const f = g.createLinearGradient(0, 0.56, 0, 1.78); f.addColorStop(0, '#8a6c49'); f.addColorStop(0.5, '#2b2430'); f.addColorStop(1, '#0c0e1a');
  g.fillStyle = f; g.beginPath(); g.roundRect(0.08, 0.56, w - 0.16, 1.22, 0.1); g.fill();
  rect(g, '#05060d', w / 2 - 0.02, 0.56, 0.04, 1.22);
  rect(b, GREEN, 0, 1.92, w, 0.2);
  for (const x of [0.12, w - 0.52]) { rect(b, '#cfd6ee', x, 2.2, 0.4, 0.24, 0.1); rect(g, '#fff4d8', x + 0.04, 2.23, 0.32, 0.18, 0.08); rect(g, '#ff9a2e', x === 0.12 ? 0.04 : w - 0.1, 2.22, 0.06, 0.2, 0.02); }
  rect(b, '#2a3150', 0.55, 2.42, w - 1.1, 0.22, 0.05); // the bike rack
  s.done();
}
function back(s, braking) {
  const { b, g, w, h } = s;
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  b.fillStyle = GREEN; b.fillRect(0, 0, w, h);
  rect(b, '#0a0f20', 0.25, 0.42, w - 0.5, 0.75, 0.08);
  rect(b, '#05060b', w / 2 - 0.4, 0.5, 0.8, 0.5, 0.04); led(g, '6', w / 2, 0.76, 0.52, 0.8);
  rect(b, '#146b46', 0.35, 1.45, w - 0.7, 0.85, 0.06);
  for (const x of [0.08, w - 0.26]) { rect(b, '#5c1420', x, 1.3, 0.18, 0.9, 0.05); rect(g, braking ? '#ff2a2a' : '#8a1018', x + 0.02, 1.32, 0.14, 0.86, 0.04); }
  if (braking) rect(g, '#ff2a2a', w / 2 - 0.4, 0.25, 0.8, 0.08);
  s.done();
}

export function buildBus(scene, ghost = false) {
  const group = new THREE.Group();
  const middle = (BUS.front - BUS.rear) / 2;
  const [w, tall] = [BUS.width, H - FLOOR];
  const r = 0.2;
  const outline = new THREE.Shape();
  outline.absarc(w / 2 - r, H - r, r, 0, Math.PI / 2); outline.absarc(-w / 2 + r, H - r, r, Math.PI / 2, Math.PI); outline.lineTo(-w / 2, FLOOR); outline.lineTo(w / 2, FLOOR);
  const shell = new THREE.ExtrudeGeometry(outline, { depth: BUS.length - 0.24, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.12, bevelOffset: -0.02, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -(BUS.length - 0.24) / 2 - middle);
  if (ghost) {
    const m = new THREE.MeshBasicMaterial({ color: '#ffb469', transparent: true, opacity: 0.2, depthWrite: false });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(shell, 35), new THREE.LineBasicMaterial({ color: '#ffc98a', transparent: true, opacity: 0.75 }));
    group.add(new THREE.Mesh(shell, m), edges);
    const sign = Object.assign(document.createElement('canvas'), { width: 512, height: 128 });
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture(sign), transparent: true, depthWrite: false }));
    const g = sign.getContext('2d'); g.font = '700 62px Barlow'; g.textAlign = 'center'; g.fillStyle = '#ffd9a8'; g.fillText('the real 6', 256, 82);
    label.position.set(0, 4.3, -middle); label.scale.set(5, 1.25, 1);
    group.add(label);
    scene.add(group);
    return { group };
  }
  const paintwork = new THREE.Mesh(tint(shell, WHITE), solid());
  group.add(paintwork);
  const skins = { right: skin(BUS.length - 0.2, tall - r), left: skin(BUS.length - 0.2, tall - r), front: skin(w - 0.24, tall - 0.12), back: skin(w - 0.24, tall - 0.12) };
  const face = (s, x, y, z, turn) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), s.material); m.position.set(x, y, z); m.rotation.y = turn; group.add(m); return m; };
  const y = FLOOR + (tall - r) / 2;
  face(skins.right, w / 2 + 0.012, y, -middle, Math.PI / 2);
  face(skins.left, -w / 2 - 0.012, y, -middle, -Math.PI / 2);
  face(skins.front, 0, FLOOR + tall / 2, -BUS.front - 0.012, Math.PI);
  face(skins.back, 0, FLOOR + tall / 2, BUS.rear + 0.012, 0);
  const roof = new THREE.Mesh(mergeGeometries([box(1.7, 0.24, 2.6, 0, H + 0.12, 0.2, '#cfd6ee'), box(1.5, 0.2, 1.7, 0, H + 0.1, -5, '#cfd6ee'), box(2.1, 0.05, 11.4, 0, H + 0.02, -middle, '#eef2ff')]), solid());
  group.add(roof);
  const mirror = (s) => [box(0.08, 0.5, 0.26, s * 1.55, 2.05, -BUS.front + 0.1, '#10142a'), box(0.34, 0.06, 0.06, s * 1.38, 2.32, -BUS.front + 0.12, '#10142a')];
  group.add(new THREE.Mesh(mergeGeometries([...mirror(1), ...mirror(-1), box(1.7, 0.08, 0.5, 0, 0.72, -BUS.front - 0.28, '#2a3150')]), solid()));
  const tyre = mergeGeometries([tint(new THREE.CylinderGeometry(0.48, 0.48, 0.3, 18).rotateZ(Math.PI / 2), '#0b0e18'), tint(new THREE.CylinderGeometry(0.26, 0.26, 0.32, 10).rotateZ(Math.PI / 2), '#9aa4c4'), box(0.33, 0.08, 0.4, 0, 0, 0, '#5a6384')]);
  const wheels = [[-1.13, 0], [1.13, 0], [-1.13, -BUS.base], [1.13, -BUS.base]].map(([x, z]) => { const p = new THREE.Group(); const m = new THREE.Mesh(tyre, solid()); p.position.set(x, 0.48, z); p.add(m); group.add(p); return { p, m, front: z < 0 }; });
  // Two leaves for each door. Closed they are dark glass; open they fold back and show the light inside.
  const leaf = new THREE.MeshLambertMaterial({ color: '#1b2140', emissive: '#4a3a30' });
  const leaves = [0.42, 5.28].flatMap((d) => [0, 1].map((k) => { const p = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.06, 0.62), leaf); m.position.z = k ? -0.32 : 0.32; p.position.set(w / 2 + 0.03, FLOOR + 1.16, -BUS.front + 0.1 + d + (k ? 1.32 : 0)); p.add(m); group.add(p); return { p, k }; }));
  const beam = mesh({ pos: [-7, 0, -44, 7, 0, -44, 1.3, 0, -BUS.front + 0.4, -1.3, 0, -BUS.front + 0.4], across: [-1, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, -1, 0, 0, 0], index: [0, 2, 1, 0, 3, 2] }, paint(-3, 'float s=1.-abs(v.x); c=vec4(1.,.88,.66,smoothstep(0.,.55,s)*pow(1.-v.y,1.4)*.5);', {}, THREE.AdditiveBlending));
  const spill = mesh({ pos: [-6, 0, 6, 6, 0, 6, 6, 0, -11, -6, 0, -11], across: [-1, -1, 0, 0, 1, -1, 0, 0, 1, 1, 0, 0, -1, 1, 0, 0], index: [0, 1, 2, 0, 2, 3] }, paint(-3, 'vec2 q=abs(v.xy)*vec2(6.,8.5); float d=length(max(q-vec2(1.2,5.8),0.)); c=vec4(1.,.72,.42,.34*exp(-d*.75));', {}, THREE.AdditiveBlending));
  const shade = mesh({ pos: [-1.9, 0, 4, 1.9, 0, 4, 1.9, 0, -9.5, -1.9, 0, -9.5], across: [-1, -1, 0, 0, 1, -1, 0, 0, 1, 1, 0, 0, -1, 1, 0, 0], index: [0, 1, 2, 0, 2, 3] }, paint(-2, 'float d=max(abs(v.x),abs(v.y)); c=vec4(.01,.015,.05,.8*(1.-smoothstep(.62,1.,d)));'));
  group.add(beam, spill, shade);
  const lamps = glows(group, [[-1.02, 0.86, -BUS.front - 0.1], [1.02, 0.86, -BUS.front - 0.1]], '#fff0cf', 1.7);
  const tails = glows(group, [[-1.1, 1.4, BUS.rear + 0.1], [1.1, 1.4, BUS.rear + 0.1]], '#ff2a2a', 1.6);
  const follow = new THREE.PointLight('#ffc98f', 90, 22, 1.8); // the street lamps' light, so the bus never goes flat
  follow.position.set(-4, 6.5, 6);
  group.add(follow);
  const cab = buildCab();
  group.add(cab.group);
  scene.add(group);

  let [shown, roll, open, sway, braking] = ['', 0, 0, 0, null];
  const body = group.children.filter((c) => ![beam, spill, shade, follow, cab.group].includes(c) && !wheels.some((q) => q.p === c));
  const rest = body.map((c) => c.position.y);
  return {
    group,
    pose(b, dt, { doors = false, riders = 0, sign = '6 PARKWOOD', brake = false, seat = false } = {}) {
      group.position.set(b.x, 0, b.z);
      group.rotation.y = -b.yaw;
      roll -= (b.v * dt) / 0.48;
      for (const q of wheels) { q.m.rotation.x = roll; q.p.rotation.y = q.front ? -b.steer : 0; }
      open += ((doors ? 1 : 0) - open) * Math.min(1, dt * 5);
      for (const { p, k } of leaves) p.rotation.y = (k ? -1 : 1) * open * 1.5;
      sway += ((b.side ?? 0) * 0.012 - sway) * Math.min(1, dt * 4);
      body.forEach((c, i) => { c.position.y = rest[i] - open * 0.05; c.visible = !seat; });
      cab.group.visible = seat;
      group.rotation.z = seat ? 0 : sway;
      cab.wheel.rotation.z = -b.steer * 5;
      const next = `${sign}|${Math.round(Math.min(1, riders / 26) * 8)}`;
      if (next !== shown) { shown = next; const share = Math.min(0.95, riders / 26); side(skins.right, true, share, sign); side(skins.left, false, share, sign); front(skins.front, sign); }
      if (braking !== brake) { braking = brake; back(skins.back, brake); tails.material.opacity = brake ? 1 : 0.4; }
      lamps.visible = !seat;
    },
    headTurn: cab,
  };
}

/** The driver's seat, only seen from inside. */
function buildCab() {
  const group = new THREE.Group();
  const z = -BUS.front;
  const trim = '#1d2340';
  group.add(new THREE.Mesh(mergeGeometries([
    box(2.5, 0.5, 0.6, 0, 1.12, z + 0.32, trim), box(1.1, 0.24, 0.5, -0.62, 1.5, z + 0.5, '#262d50'),
    box(0.12, 1.7, 0.14, -1.24, 2.1, z + 0.08, trim), box(0.12, 1.7, 0.14, 1.24, 2.1, z + 0.08, trim), box(2.5, 0.22, 0.2, 0, 2.94, z + 0.08, trim), box(0.05, 1.6, 0.05, 0.12, 2.1, z + 0.04, trim),
    box(0.07, 0.07, 6, -1.26, 1.4, z + 3, trim), box(0.05, 1.5, 0.1, -1.26, 2.1, z + 1.5, trim), box(0.05, 1.5, 0.1, 1.26, 2.1, z + 1.7, trim), box(0.24, 0.4, 0.06, -1.62, 1.95, z - 0.1, '#0c1022'), box(0.2, 0.36, 0.02, -1.62, 1.95, z - 0.06, '#6f80c4'), box(0.24, 0.4, 0.06, 1.62, 1.95, z - 0.1, '#0c1022'), box(0.2, 0.36, 0.02, 1.62, 1.95, z - 0.06, '#6f80c4'),
  ]), solid()));
  const lights = [-0.95, -0.8, -0.65, -0.5].map((x, i) => box(0.022, 0.018, 0.02, x, 1.64, z + 0.72, ['#ffb13d', '#49e08e', '#ff5a4a', '#6ab8ff'][i]));
  group.add(new THREE.Mesh(mergeGeometries(lights), new THREE.MeshBasicMaterial({ vertexColors: true })));
  const holder = new THREE.Group();
  holder.position.set(-0.62, 1.66, z + 0.86);
  holder.rotation.x = -0.95;
  const wheel = new THREE.Mesh(mergeGeometries([tint(new THREE.TorusGeometry(0.27, 0.022, 8, 28), '#0a0d1a'), box(0.5, 0.045, 0.03, 0, 0, 0, '#161b33'), box(0.045, 0.26, 0.03, 0, -0.13, 0, '#161b33')]), solid());
  holder.add(wheel);
  group.add(holder);
  group.visible = false;
  return { group, wheel };
}
