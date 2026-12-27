// Western's two towers and the name signs along University Drive.
// The map only has their footprints, so the towers are modelled by hand. University College is 130 feet tall; the other height is a guess.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, solid, tint } from './props.js';

const [STONE, DARK, COPPER] = ['#b9b4b0', '#4a4a5c', '#5fa08c'];
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i));
function clockFace() {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const g = c.getContext('2d');
  g.fillStyle = '#fff1cf'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
  g.strokeStyle = '#2a2540'; g.lineCap = 'round';
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; g.lineWidth = 5; g.beginPath(); g.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); g.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54); g.stroke(); }
  for (const [turn, len, wide] of [[(9 + 5 / 60) / 12, 30, 7], [5 / 60, 44, 5]]) { const a = turn * Math.PI * 2 - Math.PI / 2; g.lineWidth = wide; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * len, 64 + Math.sin(a) * len); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function tower(name) {
  const [w, h] = name === 'university' ? [10, 39.6] : [8, 32];
  const slit = (y, tall) => [-1, 1].flatMap((s) => [-1, 0, 1].flatMap((k) => [box(0.9, tall, 0.1, k * 2.1, y, s * (w / 2 + 0.02), '#ffcf8a'), box(0.1, tall, 0.9, s * (w / 2 + 0.02), y, k * 2.1, '#ffcf8a')]));
  const corners = [-1, 1].flatMap((a) => [-1, 1].map((b) => [a * w / 2, b * w / 2]));
  const parts = [box(w, h, w, 0, h / 2, 0, STONE), ...corners.map(([x, z]) => box(1.6, h + 1, 1.6, x, (h + 1) / 2, z, '#a5a1a2')), box(w + 0.7, 0.6, w + 0.7, 0, h * 0.62, 0, '#cfcac4'), box(w + 0.8, 0.7, w + 0.8, 0, h, 0, '#cfcac4')];
  const points = corners.map(([x, z]) => tint(new THREE.ConeGeometry(1, 4, 4).rotateY(Math.PI / 4).translate(x, h + 3, z), name === 'university' ? STONE : COPPER));
  const teeth = ring(4, (i) => [-1, 1].flatMap((s) => [box(1, 1.3, 0.6, (i - 1.5) * 1.8, h + 0.9, s * w / 2, STONE), box(0.6, 1.3, 1, s * w / 2, h + 0.9, (i - 1.5) * 1.8, STONE)])).flat();
  const spire = name === 'middlesex' ? [box(5.4, 3, 5.4, 0, h + 1.5, 0, STONE), tint(new THREE.ConeGeometry(4, 12, 4).rotateY(Math.PI / 4).translate(0, h + 9, 0), COPPER)] : [box(0.18, 7, 0.18, 0, h + 3.5, 0, DARK)];
  return { w, h, stone: mergeGeometries([...parts, ...points, ...teeth, ...spire]), windows: mergeGeometries([...slit(h * 0.5, 4), ...slit(h * 0.3, 3.4), ...(name === 'university' ? slit(h * 0.84, 6) : [])]) };
}

export function buildCampus(scene, world) {
  const face = clockFace();
  for (const [name, x, z] of world.landmarks) {
    const t = tower(name);
    const g = new THREE.Group();
    const near = world.path.at(world.path.project(x, z).d);
    g.position.set(x, 0, z);
    g.rotation.y = -Math.atan2(near.x - x, -(near.z - z));
    const lit = solid(); lit.emissive = new THREE.Color('#5a4636'); lit.fog = false;
    g.add(new THREE.Mesh(t.stone, lit), new THREE.Mesh(t.windows, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
    if (name === 'middlesex') for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(new THREE.CircleGeometry(2.1, 28), new THREE.MeshBasicMaterial({ map: face, fog: false })); const a = (k * Math.PI) / 2; c.position.set(Math.sin(a) * (t.w / 2 + 0.15), t.h * 0.82, Math.cos(a) * (t.w / 2 + 0.15)); c.rotation.y = a; g.add(c); }
    scene.add(g);
  }
  const taken = [];
  for (const s of [...world.campusSigns].sort((a, b) => world.path.project(a.x, a.z).off - world.path.project(b.x, b.z).off)) {
    const at = world.path.project(s.x, s.z);
    const right = at.side > 0;
    let spot = null;
    for (const shift of [0, -16, 16, -30, 30]) {
      const p = world.path.at(at.d + shift);
      for (let out = right ? 5 : world.wide[Math.min(world.wide.length - 1, Math.round(at.d / 4))] + 1; out < 26 && !spot; out += 1) {
        const q = [p.x - p.hz * out * (right ? 1 : -1), p.z + p.hx * out * (right ? 1 : -1)];
        if (world.offRoad(...q) > 1.6 && !taken.some(([x, z]) => Math.hypot(x - q[0], z - q[1]) < 12)) spot = { q, yaw: p.yaw };
      }
      if (spot) break;
    }
    if (!spot) continue;
    taken.push(spot.q);
    const c = Object.assign(document.createElement('canvas'), { width: 512, height: 128 });
    const g = c.getContext('2d');
    g.fillStyle = '#4f2683'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#ffffff'; g.font = '700 54px Barlow, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(s.name, 256, 66, 480);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const post = new THREE.Group();
    const board = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshBasicMaterial({ map }));
    board.position.set(0, 1.55, 0.09);
    post.add(board, new THREE.Mesh(mergeGeometries([box(4.6, 1.3, 0.14, 0, 1.55, 0, '#d8dcec'), box(0.3, 0.9, 0.14, -1.8, 0.45, 0, '#8f96b4'), box(0.3, 0.9, 0.14, 1.8, 0.45, 0, '#8f96b4'), box(4.6, 0.14, 0.3, 0, 2.26, 0, '#eef2ff')]), solid()));
    post.position.set(spot.q[0], 0, spot.q[1]);
    post.rotation.y = -spot.yaw + (right ? -0.35 : 0.35); // facing back towards the approaching bus
    scene.add(post);
  }
}
