// Snow, river, streets. All flat, so instead of tiny height gaps they are painted in order, like paper.
import * as THREE from 'three';

export const SKY = { fog: '#39406b', top: '#141a3a', glow: '#8b6a86' };
const NOISE = `float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}`;

/** A flat painted layer: body sets vec4 c from world position p and the ribbon's own numbers. */
export function paint(order, body, uniforms = {}, blending = THREE.CustomBlending) {
  return Object.assign(new THREE.ShaderMaterial({
    blending, depthTest: false, // custom, because plain blending would move the ground to the see-through pass, on top of the city
     depthWrite: false, fog: true, side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms },
    vertexShader: `attribute vec4 across; varying vec4 v; varying vec2 p; varying float vFogDepth; void main(){ v=across; vec4 w=modelMatrix*vec4(position,1.); p=w.xz; vec4 m=viewMatrix*w; vFogDepth=-m.z; gl_Position=projectionMatrix*m; }`,
    fragmentShader: `varying vec4 v; varying vec2 p; varying float vFogDepth; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; ${uniforms.uTime ? 'uniform float uTime;' : ''} ${uniforms.uOn ? 'uniform float uOn;' : ''} ${NOISE}
      void main(){ vec4 c=vec4(0.); ${body}
      c.rgb=pow(c.rgb,vec3(2.2)); gl_FragColor=vec4(mix(c.rgb,fogColor,smoothstep(fogNear,fogFar,vFogDepth)),c.a);
      #include <colorspace_fragment>
      }`,
  }), { order });
}

/** across = [distance from the centre line, distance along, half width, 1 away from junctions] */
export function ribbon(out, points, half, own, clear) {
  let along = 0;
  const base = out.pos.length / 3;
  points.forEach((p, i) => {
    const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let [nx, nz] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    if (i && i < points.length - 1) { // stretch the corner so the street keeps its width
      const l = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1;
      const cos = Math.max(0.55, Math.abs((-(p[1] - a[1]) / l) * nx + ((p[0] - a[0]) / l) * nz));
      [nx, nz] = [nx / cos, nz / cos];
    }
    if (i) along += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]);
    for (const side of [-1, 1]) { out.pos.push(p[0] + nx * half * side, 0, p[1] + nz * half * side); out.across.push(half * side, along, own, clear ? clear(along) : 1); }
    if (i) { const k = base + i * 2; out.index.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
}
function disc(out, [x, z], r) {
  const base = out.pos.length / 3;
  out.pos.push(x, 0, z); out.across.push(0, 0, r, 0);
  for (let i = 0; i <= 14; i++) { const t = (i / 14) * Math.PI * 2; out.pos.push(x + Math.cos(t) * r, 0, z + Math.sin(t) * r); out.across.push(r * 0.8, 0, r, 0); if (i) out.index.push(base, base + i, base + i + 1); }
}
function shapes(groups) {
  const out = { pos: [], across: [], index: [] };
  for (const rings of groups) {
    const v = rings.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z)));
    const faces = THREE.ShapeUtils.triangulateShape(v[0], []); // ponytail: holes are ignored; islands in the river get painted by the lawn layer
    const base = out.pos.length / 3;
    for (const p of v[0]) { out.pos.push(p.x, 0, p.y); out.across.push(0, 0, 0, 0); }
    for (const f of faces) out.index.push(base + f[0], base + f[1], base + f[2]);
  }
  return out;
}
export function mesh(out, material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('across', new THREE.Float32BufferAttribute(out.across, 4));
  g.setIndex(out.index);
  const m = new THREE.Mesh(g, material);
  m.renderOrder = material.order;
  m.frustumCulled = false;
  return m;
}

/** Adds points where markings should stop, so they end cleanly before each junction. */
function densify(points, step = 9) {
  return points.flatMap((p, i) => {
    if (!i) return [p];
    const a = points[i - 1];
    const n = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / step));
    return Array.from({ length: n }, (_, k) => [a[0] + ((p[0] - a[0]) * (k + 1)) / n, a[1] + ((p[1] - a[1]) * (k + 1)) / n]);
  });
}

export function buildGround(scene, world, time) {
  const group = new THREE.Group();
  const flat = new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2);
  flat.setAttribute('across', new THREE.Float32BufferAttribute(new Array(16).fill(0), 4));
  const snow = new THREE.Mesh(flat, paint(-20, 'float n=noise(p*.05)*.5+noise(p*.35)*.3+noise(p*2.3)*.2; c=vec4(mix(vec3(.20,.235,.44),vec3(.34,.385,.62),n),1.);'));
  snow.renderOrder = -20;
  snow.frustumCulled = false;
  group.add(snow);
  group.add(mesh(shapes(world.woods), paint(-19, 'float n=noise(p*.2); c=vec4(mix(vec3(.12,.15,.30),vec3(.2,.24,.43),n),1.);')));
  group.add(mesh(shapes([...world.lawns, ...world.parking.map((r) => [r])]), paint(-18, 'float n=noise(p*.12)*.7+noise(p*1.6)*.3; c=vec4(mix(vec3(.23,.27,.48),vec3(.38,.43,.67),n),.8);')));
  group.add(mesh(shapes(world.water), paint(-17, 'float n=noise(p*.11+vec2(0.,uTime*.12))*.6+noise(p*.7+vec2(uTime*.2,0.))*.4; float ice=smoothstep(.55,.62,noise(p*.045)); c=vec4(mix(mix(vec3(.02,.035,.11),vec3(.2,.24,.46),n*n*1.25),vec3(.33,.38,.6),ice),1.);', { uTime: time })));

  // Which ends meet: a point shared by several streets is a junction, and markings stay clear of it.
  const key = ([x, z]) => `${Math.round(x * 5)},${Math.round(z * 5)}`;
  const joins = new Map();
  for (const r of world.roads) if (r.rank) r.points.forEach((p, i) => { const k = key(p); const j = joins.get(k) ?? { n: 0, w: 0 }; joins.set(k, { n: j.n + (i && i < r.points.length - 1 ? 2 : 1), w: Math.max(j.w, r.w) }); });
  const [edge, core, marks] = [0, 1, 2].map(() => ({ pos: [], across: [], index: [] }));
  for (const r of world.roads) {
    ribbon(edge, r.points, r.w / 2 + (r.rank ? 4.2 : 1.2), r.w / 2);
    ribbon(core, r.points, r.w / 2 + 0.5, r.w / 2);
    disc(core, r.points[0], r.w / 2);
    disc(core, r.points.at(-1), r.w / 2);
    if (!r.rank) continue;
    let d = 0;
    const stops = r.points.flatMap((p, i) => { if (i) d += Math.hypot(p[0] - r.points[i - 1][0], p[1] - r.points[i - 1][1]); const j = joins.get(key(p)); return j.n > 2 ? [{ d, r: j.w / 2 + 3 }] : []; });
    const fine = densify(r.points, 3);
    ribbon(marks, fine, r.w / 2, (r.one ? -1 : 1) * r.lanes, (at) => (stops.some((s) => Math.abs(at - s.d) < s.r) ? 0 : 1));
  }
  group.add(mesh(edge, paint(-12, `float d=abs(v.x)-v.z; float n=noise(p*.9)*.6+noise(p*3.)*.4;
    vec3 bank=mix(vec3(.36,.41,.64),vec3(.52,.57,.8),n); vec3 walk=mix(vec3(.21,.24,.4),vec3(.29,.33,.52),n);
    float w=smoothstep(1.2,1.6,d+n*.4)*(1.-smoothstep(3.4,3.8,d)); c=vec4(mix(bank,walk,w),1.-smoothstep(3.6,4.2,d+n*.3));`)));
  group.add(mesh(core, paint(-10, `float d=v.z-abs(v.x); float n=noise(p*.7)*.55+noise(p*3.1)*.45; float slush=1.-smoothstep(.1,1.9,d+n*1.1);
    vec3 wet=mix(vec3(.045,.055,.115),vec3(.10,.115,.2),n); c=vec4(mix(wet,vec3(.33,.37,.56),slush*.75),smoothstep(-.4,.15,d));`)));
  // v.z holds the number of lanes here, negative on one-way streets.
  group.add(mesh(marks, paint(-9, `float lanes=abs(v.z); float half_=1.; float x=v.x; float worn=smoothstep(.25,.6,noise(p*1.3)*.5+noise(p*.21)*.5);
    float a=0.; vec3 col=vec3(.75,.78,.9);
    if(v.z>0.){ float y=max(smoothstep(.09,.05,abs(x-.14)),smoothstep(.09,.05,abs(x+.14))); if(y>0.){col=vec3(.85,.62,.2); a=y;} }
    float lw=3.35; float off=mod(v.z>0.?abs(x):x+lanes*lw*.5,lw); float k=(v.z>0.?abs(x):x+lanes*lw*.5)/lw; float dash=step(.55,fract(v.y/9.));
    if(lanes>2.5||(v.z<0.&&lanes>1.5)){ float m=smoothstep(.09,.05,min(off,lw-off)); float n=floor(k+.5); float maxn=v.z>0.?lanes*.5:lanes; if(n>.5&&n<maxn-.5) a=max(a,m*dash); }
    c=vec4(col,a*v.w*worn*.75);`)));
  const zebra = { pos: [], across: [], index: [] };
  for (const [x, z] of world.crossings) {
    const near = world.roads.filter((r) => r.rank).flatMap((r) => r.points.slice(1).map((b, i) => ({ a: r.points[i], b, r }))).find((s) => { const [dx, dz] = [s.b[0] - s.a[0], s.b[1] - s.a[1]]; const l = Math.hypot(dx, dz) || 1; const t = ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / l; return t > -0.5 && t < l + 0.5 && Math.abs((x - s.a[0]) * dz - (z - s.a[1]) * dx) / l < 0.8; });
    if (!near) continue;
    const l = Math.hypot(near.b[0] - near.a[0], near.b[1] - near.a[1]);
    const [nx, nz] = [(-(near.b[1] - near.a[1]) / l) * near.r.w * 0.46, ((near.b[0] - near.a[0]) / l) * near.r.w * 0.46];
    ribbon(zebra, [[x - nx, z - nz], [x + nx, z + nz]], 1.5, 1.5);
  }
  group.add(mesh(zebra, paint(-8, 'float a=step(.5,fract(v.y/1.1)); c=vec4(vec3(.8,.83,.95),a*.5*smoothstep(.2,.6,noise(p*1.1)));')));
  scene.add(group);
}
