// Every building is its real footprint. Windows, shopfronts and brick are painted by the shader.
import * as THREE from 'three';
import { areaOf, nearestOn, random } from './data.js';

const STONE = new Set([1]);
const BRICK = { 0: ['#b98f63', '#a8704f', '#c2a377', '#8d6257', '#9b8f8a'], 1: ['#a7a6ae', '#9b99a4', '#b4b0b2'], 2: ['#b9a28c', '#a98f80'], 3: ['#a88468', '#8f7a72', '#b59a7e'], 4: ['#b7a78f', '#a3917c'], 5: ['#a9795c', '#b08c6c'] };
const CHUNK = 220;
const HOUSE = { tall: 9, area: 320 };
const BULBS = ['#ff4d4d', '#5dff8a', '#5aa9ff', '#ffd45a', '#ff7bd5'];

const WALLS = {
  vertex: ['#include <common>', '#include <common>\nattribute vec4 wall; varying vec4 vWall;', '#include <begin_vertex>', '#include <begin_vertex>\nvWall=wall;'],
  pars: `#include <common>
varying vec4 vWall; float h1(float n){return fract(sin(n)*43758.5453);} float h2(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}`,
  // vWall = metres along the wall, metres up, building seed, style (0 roof, 1 house, 2 block, 3 shop)
  body: `#include <emissivemap_fragment>
if(vWall.w>.5){ float shop=step(2.5,vWall.w); float house=1.-step(1.5,vWall.w);
 vec2 fw=fwidth(vWall.xy); vec2 size=house>.5?vec2(3.1,2.9):vec2(2.7,3.2); vec2 g=vec2(vWall.x,vWall.y-.35)/size; vec2 id=floor(g); vec2 f=fract(g);
 float street=shop*step(vWall.y,3.6); float close=1.-smoothstep(.04,.16,max(fw.x,fw.y));
 float row=floor(vWall.y/.2); vec2 bk=vec2(fract(vWall.x/.56+mod(row,2.)*.5),fract(vWall.y/.2)); float mortar=max(step(.93,bk.x),step(.84,bk.y)); diffuseColor.rgb*=1.+close*((h2(vec2(row,floor(vWall.x/.56+mod(row,2.)*.5)))-.5)*.34-mortar*.16);
 if(house<.5){ float band=smoothstep(.86,.9,f.y)*step(4.,vWall.y); diffuseColor.rgb*=1.+band*.35; }
 vec3 lampLight=diffuseColor.rgb*(vWall.z>999.?vec3(.62,.5,.42):vec3(1.,.6,.3))*(.34*exp(-vWall.y*(vWall.z>999.?.07:.17)));
 if(street>.5){ vec2 q=vec2(fract(vWall.x/4.6),vWall.y); float s=h2(vec2(floor(vWall.x/4.6),vWall.z)); float w=step(.07,q.x)*step(q.x,.93)*step(.5,q.y)*step(q.y,2.7);
  vec3 tone=mix(vec3(1.,.66,.3),mix(vec3(1.,.8,.55),vec3(.62,.8,1.),step(.82,s)),step(.55,s)); float on=step(.22,s);
  float px=vWall.x/.42; float item=h2(vec2(floor(px),vWall.z)); float goods=step(q.y,.62+item*1.05)*step(.12,fract(px))*step(fract(px),.88)*step(.3,item);
  float bars=max(step(.485,q.x)*step(q.x,.515),step(2.08,q.y)*step(q.y,2.14)); float glow=(.32+.5*smoothstep(.4,2.6,q.y))*(1.-goods*.62)*(1.-bars*.85);
  float awn=step(2.78,q.y)*step(q.y,3.4)*step(.45,h1(vWall.z*3.1)); vec3 stripe=mix(mix(vec3(.75,.12,.16),vec3(.1,.4,.3),step(.7,h1(vWall.z))),vec3(.9),step(.5,fract(vWall.x/.9)));
  diffuseColor.rgb=mix(mix(diffuseColor.rgb*.8,vec3(.05,.06,.1),w),stripe,awn); totalEmissiveRadiance+=tone*w*on*glow+tone*on*.14*smoothstep(3.6,2.7,q.y)*(1.-w)+stripe*awn*.12*on; }
 else { vec2 lo=house>.5?vec2(.3,.3):vec2(.22,.24); vec2 hi=house>.5?vec2(.7,.78):vec2(.78,.76); vec2 e=fw/size+.001;
  vec2 m=smoothstep(lo-e,lo+e,f)*(1.-smoothstep(hi-e,hi+e,f)); float w=m.x*m.y*step(0.,g.y); float r=h2(id+vec2(vWall.z*17.,vWall.z*3.)); float on=step(house>.5?.45:.62,r);
  float far=smoothstep(.5,1.6,max(e.x,e.y)); w=mix(w,.25,far); vec3 tone=mix(vec3(1.,.68,.32),vec3(1.,.86,.6),h1(r*91.)); if(r>.96) tone=vec3(.5,.7,1.);
  vec2 u=(f-lo)/(hi-lo); float frame=close*max(max(step(u.x,.05),step(.95,u.x)),max(step(abs(u.x-.5),.028),step(abs(u.y-.52),.022))); float blind=step(u.y,1.-h1(r*51.)*.7); float sill=step(lo.x-.05,f.x)*step(f.x,hi.x+.05)*step(lo.y-.055,f.y)*step(f.y,lo.y);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.06,.08,.16),w*.85); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.86,1.),max(sill,w*frame*.5)*close); totalEmissiveRadiance+=tone*w*mix(on,.42,far)*(.4+.45*h1(r*37.))*mix(1.,.62+.38*blind,1.-far)*(1.-frame*.8); }
 totalEmissiveRadiance+=lampLight;
 diffuseColor.rgb*=.75+.25*smoothstep(0.,4.,vWall.y); }`,
};
function wallMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(WALLS.vertex[0], WALLS.vertex[1]).replace(WALLS.vertex[2], WALLS.vertex[3]);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', WALLS.pars).replace('#include <emissivemap_fragment>', WALLS.body);
  };
  return m;
}

/** The tightest rectangle round a footprint, tried along each wall. */
function rectangle(ring) {
  let best = { size: Infinity };
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const [c, s] = [Math.cos(t), Math.sin(t)];
    const xs = ring.map(([x, z]) => x * c + z * s);
    const zs = ring.map(([x, z]) => z * c - x * s);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    if ((x1 - x0) * (z1 - z0) < best.size) best = { size: (x1 - x0) * (z1 - z0), c, s, x0, x1, z0, z1 };
  });
  const out = (x, z) => [x * best.c - z * best.s, x * best.s + z * best.c];
  const { x0, x1, z0, z1 } = best;
  // Long side first, so the ridge runs the long way.
  return { size: best.size, corners: x1 - x0 >= z1 - z0 ? [out(x0, z0), out(x1, z0), out(x1, z1), out(x0, z1)] : [out(x1, z0), out(x1, z1), out(x0, z1), out(x0, z0)] };
}

export function buildBuildings(scene, world, streetNear) {
  const chunks = new Map();
  const walls = [];
  const bulbs = { pos: [], col: [] };
  const colour = new THREE.Color();
  world.buildings.forEach((b, n) => {
    const r = random(n * 7919 + 11);
    const [mx, mz] = [b.ring.reduce((s, p) => s + p[0], 0) / b.ring.length, b.ring.reduce((s, p) => s + p[1], 0) / b.ring.length];
    const key = `${Math.floor(mx / CHUNK)},${Math.floor(mz / CHUNK)}`;
    const out = chunks.get(key) ?? { pos: [], nor: [], col: [], wall: [] };
    chunks.set(key, out);
    const shades = BRICK[b.kind] ?? BRICK[0];
    const tint = colour.set(shades[Math.floor(r() * shades.length)]).offsetHSL(0, 0, (r() - 0.5) * 0.08).toArray();
    const white = [0.8, 0.86, 1];
    const face = (pts, uv, col, style) => {
      const [a, c, d] = [pts[0], pts[1], pts[2]].map((p) => new THREE.Vector3(...p));
      const nor = c.sub(a).cross(d.sub(a)).normalize().toArray();
      for (let i = 1; i < pts.length - 1; i++) for (const k of [0, i, i + 1]) { out.pos.push(...pts[k]); out.nor.push(...nor); out.col.push(...col); out.wall.push(uv?.[k][0] ?? 0, uv?.[k][1] ?? 9, (n % 977) + (STONE.has(b.kind) ? 1000 : 0), style); }
    };
    const area = areaOf(b.ring);
    const rect = rectangle(b.ring);
    const house = b.tall < HOUSE.tall && area < HOUSE.area && area / rect.size > 0.72 && b.kind !== 3;
    const ring = house ? rect.corners : b.ring;
    const clockwise = ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0;
    const tall = house ? Math.max(3.2, b.tall * 0.72) : b.tall;
    let along = 0;
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const [m0, m1] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const front = !house && len > 4 && b.kind !== 1 && b.kind !== 5 && streetNear(m0, m1) < (b.kind === 3 ? 24 : 9);
      const quad = [[p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], tall, q[1]], [p[0], tall, p[1]]];
      const uv = [[along, 0], [along + len, 0], [along + len, tall], [along, tall]];
      face(clockwise ? quad.toReversed() : quad, clockwise ? uv.toReversed() : uv, tint, house ? 1 : front ? 3 : 2);
      walls.push({ a: p, b: q, pad: 3 });
      along += len;
    });
    if (house) roof(face, ring, tall, r, white, tint);
    else for (const f of THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), [])) { const t = f.map((i) => [ring[i][0], tall, ring[i][1]]); const up = (t[1][0] - t[0][0]) * (t[2][2] - t[0][2]) - (t[1][2] - t[0][2]) * (t[2][0] - t[0][0]) < 0; face(up ? t : t.toReversed(), null, white, 0); }
    if (house && r() < 0.42) lights(bulbs, ring, tall, r);
  });
  const material = wallMaterial();
  for (const c of chunks.values()) {
    const g = new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', c.pos, 3], ['normal', c.nor, 3], ['color', c.col, 3], ['wall', c.wall, 4]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    scene.add(new THREE.Mesh(g, material));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(bulbs.col, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 0.34, vertexColors: true })));
  return walls;
}

function roof(face, [a, b, c, d], tall, r, white, tint) {
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const [e, f] = [mid(d, a), mid(b, c)];
  const top = tall + Math.min(3.6, Math.hypot(a[0] - d[0], a[1] - d[1]) * (0.3 + r() * 0.12));
  const up = (pts) => { const [p, q, s] = pts; const y = (q[2] - p[2]) * (s[0] - p[0]) - (q[0] - p[0]) * (s[2] - p[2]); return y > 0 ? pts : pts.toReversed(); };
  const at = ([x, z], y) => [x, y, z];
  face(up([at(a, tall), at(b, tall), at(f, top), at(e, top)]), null, white, 0);
  face(up([at(c, tall), at(d, tall), at(e, top), at(f, top)]), null, white, 0);
  face([at(d, tall), at(a, tall), at(e, top)], null, tint, 0);
  face([at(b, tall), at(c, tall), at(f, top)], null, tint, 0);
}
function lights(out, [a, b, c, d], tall, r) {
  const one = r() < 0.4 ? BULBS[Math.floor(r() * BULBS.length)] : null;
  for (const [p, q] of [[a, b], [c, d]]) {
    const n = Math.floor(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.8);
    for (let i = 0; i <= n; i++) { const t = i / Math.max(1, n); out.pos.push(p[0] + (q[0] - p[0]) * t, tall - 0.08, p[1] + (q[1] - p[1]) * t); out.col.push(...new THREE.Color(one ?? BULBS[i % BULBS.length]).toArray()); }
  }
}

/** Real names on real buildings, lit, facing the street they are on. */
export function buildSigns(scene, world, wallsNear) {
  const [cols, rows, w, tall] = [4, 44, 512, 46];
  const canvas = Object.assign(document.createElement('canvas'), { width: cols * w, height: 2048 });
  const g = canvas.getContext('2d');
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  const out = { pos: [], uv: [], index: [] };
  const placed = [];
  const tones = ['#ffd9a0', '#ffffff', '#ffb0a0', '#a8e0ff', '#c8ffc8'];
  world.labels.slice(0, cols * rows).forEach((l, i) => {
    const wall = wallsNear(l.x, l.z).map((s) => ({ s, ...nearestOn(s, l.x, l.z) })).sort((a, b) => a.off - b.off)[0];
    if (!wall || wall.off > 22 || l.holy) return;
    const street = world.path.project(wall.x, wall.z);
    if (street.off > 48) return;
    if (placed.some(([x, z]) => Math.hypot(x - wall.x, z - wall.z) < 7.5)) return;
    placed.push([wall.x, wall.z]);
    const spot = world.path.at(street.d);
    let [nx, nz] = [wall.s.b[1] - wall.s.a[1], wall.s.a[0] - wall.s.b[0]];
    const len = Math.hypot(nx, nz) || 1;
    const turn = Math.sign(nx * (spot.x - wall.x) + nz * (spot.z - wall.z)) || 1;
    [nx, nz] = [(nx / len) * turn, (nz / len) * turn];
    const [cx, cy] = [(i % cols) * w, Math.floor(i / cols) * tall];
    g.fillStyle = '#1b1f3a'; g.fillRect(cx, cy, w, tall);
    g.fillStyle = tones[i % tones.length]; g.font = '800 30px Barlow, sans-serif'; g.fillText(l.name, cx + w / 2, cy + tall / 2 + 1, w - 24);
    const wide = Math.min(7.5, Math.max(3, g.measureText(l.name).width * 0.018));
    const share = Math.min(1, (g.measureText(l.name).width + 30) / w);
    const k = out.pos.length / 3;
    for (const [sx, sy] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { out.pos.push(wall.x + nx * 0.25 - nz * -sx * (wide / 2), 3.55 + sy * 0.95, wall.z + nz * 0.25 + nx * -sx * (wide / 2)); out.uv.push((cx + w / 2 + (sx * w * share) / 2) / canvas.width, 1 - (cy + (sy ? 0 : tall)) / canvas.height); }
    out.index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  geo.setIndex(out.index);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })));
}
