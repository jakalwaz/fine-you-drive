import * as THREE from 'three';
import { createGrid, loadWorld } from './data.js';
import { BUS, aim, bump, drive, nose, safeSpeed, startAt } from './drive.js';
import { SKY, buildGround } from './ground.js';
import { buildBuildings, buildSigns } from './buildings.js';
import { buildProps, buildSignals, buildSky, buildSnow, buildStops, distanceTo } from './props.js';
import { buildBus } from './busmodel.js';
import { buildTraffic, findCrossings } from './traffic.js';
import { SHIFTS, lightAt, pressDoors, realAt, startShift, stepShift } from './shift.js';
import { buildCampus } from './campus.js';
import { createSound } from './sound.js';
import { createHud } from './hud.js';

const $ = (id) => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const KEYS = { ArrowUp: 'go', KeyW: 'go', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ShiftLeft: 'hard', ShiftRight: 'hard' };
const store = { get: (k, or) => { try { return JSON.parse(localStorage.getItem(`fyd-${k}`)) ?? or; } catch { return or; } }, set: (k, v) => { try { localStorage.setItem(`fyd-${k}`, JSON.stringify(v)); } catch { /* private window: the game still works, it just forgets */ } } };

async function boot() {
  await Promise.all(['800 30px Barlow', '700 30px Barlow', '500 30px Barlow', '900 30px Doto'].map((f) => document.fonts.load(f)));
  const world = await loadWorld('data/route-6.json');
  const time = { value: 0 };
  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
  let sharp = Math.min(devicePixelRatio, touch ? 1.5 : 2);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(SKY.fog, 60, 470);
  scene.background = new THREE.Color(SKY.fog);
  scene.add(new THREE.HemisphereLight('#8ea0ee', '#5b5580', 2.1));
  const moon = new THREE.DirectionalLight('#b9c8ff', 1.5); moon.position.set(-0.5, 0.8, 0.35); scene.add(moon);
  const camera = new THREE.PerspectiveCamera(58, 1, 0.25, 900);

  // ---- the city ----
  const streets = world.roads.filter((r) => r.rank).flatMap((r) => r.points.slice(1).map((b, i) => ({ a: r.points[i], b, half: r.w / 2, pad: r.w / 2 + 16 })));
  const lanes = world.roads.flatMap((r) => r.points.slice(1).map((b, i) => ({ a: r.points[i], b, half: r.w / 2, pad: r.w / 2 + 16 })));
  const street = distanceTo(createGrid(streets));
  const anyRoad = distanceTo(createGrid(lanes));
  const full = { ...world, offRoad: anyRoad };
  buildSky(scene, SKY);
  buildGround(scene, full, time);
  const walls = buildBuildings(scene, full, street);
  const wallGrid = createGrid(walls.map((w) => ({ ...w, pad: 22 })));
  const wall = distanceTo(wallGrid);
  // Bumping only needs walls that are not under the road, such as the arches over some campus streets.
  const hard = createGrid(walls.filter((w) => world.path.project((w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2).off > 2.6));
  buildSigns(scene, full, wallGrid);
  buildCampus(scene, full);
  buildProps(scene, full, { street: anyRoad, wall });
  const turnLights = buildSignals(scene, full);
  const stops = buildStops(scene, full);
  const snow = buildSnow(scene, touch ? 1600 : 4200);
  const bus = buildBus(scene);
  const ghost = buildBus(scene, true);
  const traffic = buildTraffic(scene, full, findCrossings(full, street), touch ? 22 : 40);
  const sound = createSound();
  const hud = createHud(world);

  // ---- the game ----
  let pick = { chosen: store.get('shift', 'row'), run: Math.min(world.runs.length - 1, store.get('run', world.runs.length - 1)) };
  const options = store.get('options', { help: true, muted: false, view: 'chase' });
  let settings = { help: true, muted: false, view: 'chase', ...options };
  let [state, shift, auto, ended] = ['menu', null, true, null];
  let b = startAt(world.path, 2900);
  let at = { d: 2900, side: 0 };
  let [held, pads, waitBrake, praise, clockTime] = [new Set(), new Set(), 0, 0, 0];
  const eye = { pos: new THREE.Vector3(), look: new THREE.Vector3(), set: false };
  const plan = () => SHIFTS.find((p) => p.id === pick.chosen) ?? SHIFTS[0];

  function menu() { hud.menu({ ...pick, best: store.get('best', {}) }, (change) => { pick = { ...pick, ...change }; store.set('shift', pick.chosen); store.set('run', pick.run); menu(); $('shifts').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); }); }
  function put(d) { b = startAt(world.path, d); at = { d, side: 0 }; eye.set = false; }
  function begin(playing = true) {
    shift = startShift(world, plan(), world.runs[pick.run]);
    auto = !playing || new URLSearchParams(location.search).has('auto');
    put(shift.stops[0].d);
    stops.fill(shift.stops);
    traffic.reset({ ...b, d: at.d });
    ended = null;
    hud.begin(shift);
    if (playing) { state = 'drive'; hud.show('drive'); sound.start(); sound.say(`Route 6. ${plan().name}.`); }
  }
  /** Back into the lane, for when the bus is wedged somewhere. The clock keeps running. */
  function rescue() { const d = Math.max(BUS.base + 1, at.d - 4); put(d); stuck = 0; hud.toast('Back on the road'); }
  function toMenu() { state = 'menu'; hud.show('menu'); menu(); begin(false); sound.pause(true); $('start').focus({ preventScroll: true }); }
  function pause(on) { if (state !== (on ? 'drive' : 'pause')) return; state = on ? 'pause' : 'drive'; hud.show(state); held.clear(); pads.clear(); sound.pause(on); if (on) $('resume').focus(); }
  function change(next) { settings = { ...settings, ...next }; store.set('options', settings); sound.mute(settings.muted); $('mute').setAttribute('aria-pressed', String(settings.muted)); $('help').setAttribute('aria-pressed', String(settings.help)); }
  const views = ['chase', 'seat', 'high'];
  const nextView = () => { change({ view: views[(views.indexOf(settings.view) + 1) % views.length] }); eye.set = false; };
  function doors() { if (state === 'drive') apply(pressDoors(shift, { ...at, v: b.v })); }

  function apply(next) {
    shift = next;
    const live = state === 'drive';
    for (const e of next.events) {
      if (e.kind === 'done') { if (live) finish(); else begin(false); return; }
      if (!live) continue;
      if (e.kind === 'open') { sound.doors(true); if (!e.stop) hud.toast('Doors open, but this is not a stop'); }
      if (e.kind === 'close') sound.doors(false);
      if (e.kind === 'moving') hud.toast('Stop the bus first');
      if (e.kind === 'wait') hud.toast('Someone is still getting on');
      if (e.kind === 'boarded') { for (let i = 0; i < Math.min(4, e.stop.on); i++) sound.fare(i); }
      if (e.kind === 'next') { sound.say(`Next stop, ${e.stop.name.replace(' at ', ' and ')}`); if (e.stop.off) setTimeout(() => sound.ding(), 5000); }
      if (['missed', 'jolt', 'crash', 'red', 'early'].includes(e.kind)) hud.text(e.kind);
      if (e.kind === 'missed') { sound.bad(); hud.toast(`You missed ${e.stop.name}`); }
      if (e.kind === 'red') { sound.bad(); hud.toast('That light was red'); }
      if (e.kind === 'early') hud.toast('You left early. People missed the bus');
      if (e.kind === 'crash') sound.crash(e.hard);
      if (e.kind === 'close' && e.stop && shift.time - praise > 45) { const l = shift.late.findLast((x) => x !== null); if (l !== undefined && (l > 90 || l < 25)) { praise = shift.time; hud.text(l > 90 ? 'late' : 'good'); } }
    }
  }
  async function finish() {
    state = 'done';
    place(0.016, true);
    renderer.render(scene, camera);
    const photo = await createImageBitmap(renderer.domElement);
    const r = await hud.finish(shift, photo);
    const best = store.get('best', {});
    if (!auto && r.score > (best[shift.plan.id] ?? -1)) store.set('best', { ...best, [shift.plan.id]: r.score });
    ended = r;
    sound.finish(r.better); sound.engine(0, 0, false);
    hud.show('done');
    $('again').focus({ preventScroll: true });
  }

  /** The driver you see behind the menu. It is also how the whole route gets tested. */
  function robot() {
    const stop = shift.stops[shift.next];
    const where = { ...at, v: b.v };
    if (shift.doors) { if (shift.busy === 0 && (shift.time > stop.due - 15 || state === 'menu')) apply(pressDoors(shift, where)); return { go: 0, brake: 1 }; }
    const wanted = stop && (stop.on || stop.off || stop.last);
    const gap = wanted ? stop.d - at.d : 99;
    if (wanted && Math.abs(gap) < 1.6 && Math.abs(b.v) < 0.1) { apply(pressDoors(shift, where)); return { go: 0, brake: 1 }; }
    let top = safeSpeed(world.path, at.d, b.v);
    const until = (d) => { top = Math.min(top, Math.sqrt(Math.max(0, 2 * 1.35 * d))); };
    if (wanted && gap > -3) until(gap - 0.5);
    for (const s of traffic.signals) { const line = s.d - at.d - 13.5; if (line > -2 && line < 90) { const l = lightAt(s.shift, clockTime).main; if (l === 'red' || (l === 'amber' && line > b.v * 1.6)) until(line); } }
    until(traffic.ahead(b) - 1);
    return { go: b.v < top - 0.3 ? 1 : 0, brake: b.v > top + 0.25 ? Math.min(0.72, 0.25 + (b.v - top) * 0.5) : top < 0.4 ? 0.5 : 0 };
  }
  // A key is only ever on or off, so the brake pedal goes down by itself: normal braking is gentle, Shift stamps on it.
  let pedal = 0;
  function controls(dt) {
    const on = (k) => (held.has(k) || pads.has(k) ? 1 : 0);
    const pad = navigator.getGamepads?.().find(Boolean);
    const stick = pad && Math.abs(pad.axes[0]) > 0.12 ? pad.axes[0] : 0;
    pedal = on('brake') ? (held.has('hard') ? 1 : Math.min(0.72, pedal + dt * 1.1)) : 0;
    return { go: Math.max(on('go'), pad?.buttons[7]?.value ?? 0), brake: Math.max(pedal, pad?.buttons[6]?.value ?? 0), steer: Math.max(-1, Math.min(1, on('right') - on('left') + stick)) };
  }

  function step(dt) {
    clockTime += dt;
    const robotInput = auto ? robot() : null;
    if (state !== 'drive' && state !== 'menu') return;
    const input = robotInput ? { ...robotInput, steer: 0 } : controls(dt);
    if (!auto && shift.doors && input.go) { hud.toast('Close the doors first'); }
    const guide = (auto || settings.help) && b.v > -0.1 && Math.abs(at.side) < 9 ? aim(b, world.path, at.d) : null;
    const n0 = nose(b);
    const rough = !auto && anyRoad(n0.x, n0.z) > 0.6;
    const moved = drive(b, { ...input, help: guide, held: shift.doors }, dt, rough);
    const { bus: clearOf, hit: wallHit } = auto ? { bus: moved, hit: 0 } : bump(moved, hard);
    const car = auto ? null : traffic.touch(clearOf);
    b = car ? { ...clearOf, x: clearOf.x + car.x, z: clearOf.z + car.z, v: clearOf.v * (car.fresh ? 0.3 : 0.9) } : clearOf;
    if (input.brake > 0.5 && b.v > 6 && clockTime - waitBrake > 4) { waitBrake = clockTime; if (state === 'drive') sound.brakes(); }
    const n = nose(b);
    const near = world.path.project(n.x, n.z, at.d);
    const old = at.d;
    at = { d: near.d, side: near.side, v: b.v, pull: b.pull, lean: b.side };
    const red = traffic.signals.some((s) => old + 2.7 < s.d - 9 && at.d + 2.7 >= s.d - 9 && lightAt(s.shift, clockTime).main === 'red');
    apply(stepShift(shift, { ...at, hit: Math.max(wallHit, car?.fresh ? car.speed : 0), red }, dt));
    traffic.update({ ...b, d: at.d }, clockTime, dt);
    stuck = !auto && Math.abs(b.v) < 0.6 && Math.abs(at.side) > 2.8 ? stuck + dt : 0;
    if (stuck > 5) { stuck = -12; hud.toast(touch ? 'Stuck? Pause, then Back on the road' : 'Stuck? Press R'); }
    if (state === 'drive') sound.engine(Math.abs(b.v), input.go, true);
    drawn = { brake: input.brake > 0 && b.v > -0.05 };
  }
  let drawn = { brake: false };
  let stuck = 0;

  function place(dt, snap = false) {
    const seat = settings.view === 'seat' && state !== 'menu' && state !== 'done';
    bus.pose(b, dt, { doors: shift.doors, riders: shift.riders, brake: drawn.brake || shift.doors, seat });
    const gd = realAt(shift, shift.time);
    const gp = startAt(world.path, Math.max(BUS.base + 1, Math.min(world.path.length - 1, gd)));
    ghost.group.position.set(gp.x, 0, gp.z); ghost.group.rotation.y = -gp.yaw;
    ghost.group.visible = state !== 'menu' && Math.hypot(gp.x - b.x, gp.z - b.z) > 6;
    turnLights(clockTime);
    stops.update(clockTime, shift, b);
    const [fx, fz] = [Math.sin(b.yaw), -Math.cos(b.yaw)];
    const [want, look] = [new THREE.Vector3(), new THREE.Vector3()];
    const tallScreen = camera.aspect < 0.8;
    if (seat) { want.set(b.x + fx * 7.05 + fz * 0.62, 2.2, b.z + fz * 7.05 - fx * 0.62); look.set(want.x + fx * 20 - fz * Math.tan(b.steer) * 6, 1.75, want.z + fz * 20 + fx * Math.tan(b.steer) * 6); }
    else if (state === 'menu' || state === 'done') {
      const t = calm ? 0.6 : clockTime * 0.045;
      const [cx, cz] = [b.x + fx * 2.7, b.z + fz * 2.7];
      const angle = b.yaw - 0.42 + Math.sin(t) * 0.16; // ahead of the bus on the road side, so it drives towards you
      const far = tallScreen ? 19 : 15.5;
      want.set(cx + Math.sin(angle) * far, 2.5 + Math.sin(t * 0.7) * 0.5, cz - Math.cos(angle) * far);
      look.set(cx, tallScreen ? -1.6 : 2.5, cz);
      if (!tallScreen) { const v = new THREE.Vector3().subVectors(look, want).normalize(); look.x += v.z * 5.5; look.z -= v.x * 5.5; }
    } else {
      const high = settings.view === 'high';
      const [back, up] = high ? [15, 24] : tallScreen ? [13.5, 7.6] : [10.5, 5.6];
      want.set(b.x - fx * back, up, b.z - fz * back);
      look.set(b.x + fx * (high ? 13 : 17), high ? 0 : 1.7, b.z + fz * (high ? 13 : 17));
    }
    const k = seat || !eye.set || snap ? 1 : 1 - Math.exp(-dt * (state === 'menu' ? 1.8 : 4.2));
    eye.pos.lerp(want, k); eye.look.lerp(look, seat ? 1 : Math.min(1, k * 1.6)); eye.set = true;
    camera.position.copy(eye.pos); camera.lookAt(eye.look);
    const fov = (tallScreen ? 72 : 57) + (seat ? 8 : 0) + Math.min(5, Math.abs(b.v) * 0.3);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
    time.value = clockTime;
    snow(calm ? clockTime * 0.4 : clockTime, camera.position, renderer.domElement.height / 700);
    if (state === 'drive') hud.frame(shift, { ...at, v: b.v }, gd);
  }

  function resize() { renderer.setPixelRatio(sharp); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); eye.set = false; }
  addEventListener('resize', resize);
  resize();

  // ---- input ----
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (state === 'drive') {
      if (KEYS[e.code]) { held.add(KEYS[e.code]); e.preventDefault(); return; }
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) doors(); return; }
    }
    if (e.repeat) return;
    if (e.code === 'KeyC' && state === 'drive') nextView();
    if (e.code === 'KeyR' && state === 'drive') rescue();
    if (e.code === 'KeyM') change({ muted: !settings.muted });
    if (e.code === 'KeyH' && state === 'drive') { sound.horn(); }
    if (e.code === 'Escape' || e.code === 'KeyP') pause(state === 'drive');
  });
  addEventListener('keyup', (e) => held.delete(KEYS[e.code]));
  addEventListener('blur', () => pause(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
  for (const el of document.querySelectorAll('[data-pad]')) {
    const off = () => { pads.delete(el.dataset.pad); el.classList.remove('down'); };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); pads.add(el.dataset.pad); el.classList.add('down'); });
    for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(kind, off);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  $('start').onclick = () => begin(true);
  $('again').onclick = () => begin(true);
  $('door').onclick = (e) => { doors(); e.currentTarget.blur(); };
  $('camera').onclick = (e) => { nextView(); e.currentTarget.blur(); };
  $('mute').onclick = (e) => { change({ muted: !settings.muted }); e.currentTarget.blur(); };
  $('hold').onclick = () => pause(true);
  $('resume').onclick = () => pause(false);
  $('rescue').onclick = () => { pause(false); rescue(); };
  $('help').onclick = () => change({ help: !settings.help });
  for (const id of ['quit', 'leave']) $(id).onclick = toMenu;
  change({});
  document.body.classList.toggle('touch', touch);

  // ---- the loop: physics in fixed small steps, drawing whenever the screen is ready ----
  let [before, left, slowFrames, counted] = [performance.now(), 0, 0, 0];
  function frame(now) {
    const dt = Math.min(0.1, (now - before) / 1000);
    before = now;
    const running = state === 'drive' || (state === 'menu' && !calm);
    if (running) { left += dt; while (left >= 1 / 60) { step(1 / 60); left -= 1 / 60; if (state !== 'drive' && state !== 'menu') break; } }
    if (state !== 'pause' && state !== 'done') { place(dt); renderer.render(scene, camera); }
    // A slow machine gets a softer picture instead of a slower bus.
    counted += 1; if (dt > 1 / 40) slowFrames += 1;
    if (counted === 90) { if (slowFrames > 45 && sharp > 0.8) { sharp = Math.max(0.75, sharp * 0.8); resize(); } counted = 0; slowFrames = 0; }
    requestAnimationFrame(frame);
  }
  begin(false); menu(); hud.show('menu');
  requestAnimationFrame(frame);
  if (new URLSearchParams(location.search).has('auto')) {
    window.game = { step: (sec) => { for (let i = 0; i < sec * 60 && (state === 'drive' || state === 'menu'); i++) step(1 / 60); place(1 / 60, true); renderer.render(scene, camera); }, get: () => ({ state, shift, b, at, ended, info: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles } }), put: (d) => put(d), view: (v) => { change({ view: v }); eye.set = false; }, manual: () => { auto = false; }, traffic, camera, world: full };
  }
}

boot().catch((error) => {
  document.body.dataset.screen = 'broken';
  $('why').textContent = /webgl/i.test(String(error)) ? 'This browser would not start 3D graphics. Try another browser, or turn on hardware acceleration in its settings.' : `${error.message}. Reload the page to try again.`;
});
