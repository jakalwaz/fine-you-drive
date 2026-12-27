// Everything on the glass: the sign, the line of stops, riders' texts, the menu and the ticket.
import { SHIFTS, clock, result } from './shift.js';

const $ = (id) => document.getElementById(id);
const when = (run) => new Date(run.start * 1000).toLocaleString('en-CA', { timeZone: 'America/Toronto', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const punctual = (sec) => (sec < 30 ? 'on time' : `${(sec / 60).toFixed(1)} min late`);
const TEXTS = {
  jolt: ['my coffee is on the floor now', 'WHY did we stop like that', 'i was standing. was.', 'the lady beside me grabbed my arm lol', 'my groceries are rolling to the back'],
  crash: ['did we just hit something', 'we hit something', 'that was a whole car', 'i am walking next time'],
  red: ['that was red', 'bestie the light', 'ok so lights are optional today'],
  missed: ['HELLO that was my stop', 'he drove right past us', 'the 6 just ghosted 4 people', 'cool cool see you in 25 minutes'],
  early: ['i can see the bus leaving without me', 'since when is it EARLY'],
  late: ['bus is late again', 'told my prof the bus is late. again.', 'the app says 2 min. it has said 2 min for 6 min'],
  good: ['wait the 6 is on time??', 'smooth ride today ngl', 'screenshotting this, the bus is on time'],
};

export function createHud(world) {
  let [timer, last] = [0, {}];
  const set = (id, text) => { if (last[id] !== text) { last[id] = text; $(id).textContent = text; } };
  let line = null;
  return {
    menu({ chosen, run, best }, pick) {
      $('shifts').replaceChildren(...SHIFTS.map((p) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'shift'; b.setAttribute('aria-pressed', String(p.id === chosen));
        const [name, about] = [document.createElement('strong'), document.createElement('span')];
        name.textContent = p.name; about.textContent = best[p.id] ? `${p.about} Your best: ${best[p.id]}.` : p.about;
        b.append(name, about); b.onclick = () => pick({ chosen: p.id });
        return b;
      }));
      $('run').replaceChildren(...world.runs.map((r, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = `${when(r)}, ${punctual(r.late.reduce((a, b) => a + Math.max(0, b), 0) / r.late.length)}`; o.selected = i === run; return o; }));
      $('run').onchange = (e) => pick({ run: Number(e.target.value) });
    },
    show(name) { document.body.dataset.screen = name; },
    begin(s) {
      const [a, b] = [s.stops[0].d, s.stops.at(-1).d];
      line = (d) => `${Math.max(0, Math.min(100, ((d - a) / (b - a)) * 100))}%`;
      $('stops').replaceChildren(...s.stops.map((q) => { const i = document.createElement('i'); i.style.left = line(q.d); return i; }));
      $('texts').replaceChildren();
      last = {};
    },
    frame(s, at, real) {
      const stop = s.stops[s.next];
      if (!stop) return;
      const away = Math.round(stop.d - at.d);
      set('next', stop.name);
      set('away', s.doors ? (s.busy > 0 ? 'boarding' : 'doors open') : away > 8 ? `${away < 100 ? away : Math.round(away / 10) * 10} m` : away > -9 ? 'here' : 'passed');
      const late = s.time - stop.due;
      set('clock', s.time < 0 ? `leaves in ${clock(s.time)}` : late > 0 ? `${clock(late)} late` : `${clock(late)} to spare`);
      $('clock').dataset.late = late > 60 ? 'yes' : 'no';
      set('who', stop.on || stop.off ? [stop.on && `${stop.on} waiting`, stop.off && `${stop.off} getting off`, stop.last && 'last stop'].filter(Boolean).join(', ') : stop.last ? 'last stop' : 'nobody here, you can drive by');
      set('speed', String(Math.round(Math.abs(at.v) * 3.6)));
      set('riders', String(s.riders));
      $('me').style.left = line(at.d); $('them').style.left = line(real);
      const near = stop.on || stop.off || stop.last;
      const here = Math.abs(at.d - stop.d) < 9;
      set('hint', s.doors ? (s.busy > 0 ? 'Riders are getting on' : s.time < stop.due - 60 ? `You are early. Leave in ${clock(stop.due - 60 - s.time)}` : 'Close the doors and go') : here && near && Math.abs(at.v) < 0.35 ? (Math.abs(at.side) < 2.6 ? 'Open the doors' : 'Pull in closer to the curb') : here && near ? 'Stop inside the green box' : '');
      $('door').dataset.ready = String(Math.abs(at.v) < 0.35 && ((here && near && !s.doors) || (s.doors && s.busy === 0)));
      [...$('stops').children].forEach((el, i) => { el.className = i < s.next ? (s.late[i] === null ? 'missed' : 'done') : i === s.next ? 'now' : ''; });
    },
    text(kind) {
      const pool = TEXTS[kind];
      if (!pool) return;
      const p = document.createElement('p');
      p.textContent = pool[(timer++ * 7 + pool.length) % pool.length];
      $('texts').append(p);
      while ($('texts').children.length > 3) $('texts').firstChild.remove();
      setTimeout(() => p.remove(), 5200);
    },
    toast(words) { $('toast').textContent = words; $('toast').classList.remove('on'); void $('toast').offsetWidth; $('toast').classList.add('on'); },
    async finish(s, photo) {
      const r = result(s);
      const c = await ticket(s, r, photo);
      const words = `${r.better ? 'You beat the real 6.' : 'The real 6 beat you.'} You averaged ${punctual(r.you)}. The real bus averaged ${punctual(r.real)}. Score ${r.score} out of 100.`;
      $('ticket').replaceChildren(c);
      c.setAttribute('role', 'img'); c.setAttribute('aria-label', words);
      $('save').onclick = () => { const a = document.createElement('a'); a.download = 'fine-you-drive.png'; a.href = c.toDataURL('image/png'); a.click(); };
      return r;
    },
  };
}

/** The result is one picture, so what you see is what you can post. */
async function ticket(s, r, photo) {
  const [W, H] = [900, 1240];
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = c.getContext('2d');
  const [paper, ink, red] = ['#f4b6c8', '#25205a', '#c4183c'];
  g.fillStyle = paper; g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.09; g.fillStyle = ink; g.font = '800 44px Barlow';
  g.save(); g.rotate(-0.35); for (let y = 0; y < 48; y++) g.fillText('LATE AGAIN '.repeat(8), -500 + (y % 2) * 120, y * 50); g.restore();
  g.globalAlpha = 1;
  if (photo) { const k = Math.max(W / photo.width, 430 / photo.height); g.save(); g.beginPath(); g.rect(0, 0, W, 430); g.clip(); g.drawImage(photo, (W - photo.width * k) / 2, (430 - photo.height * k) * (photo.height > photo.width ? 0.3 : 0.5), photo.width * k, photo.height * k); g.restore(); }
  g.fillStyle = ink; g.textBaseline = 'alphabetic';
  const say = (t, x, y, size, weight = 700, align = 'left', wide) => { g.font = `${weight} ${size}px Barlow`; g.textAlign = align; g.fillText(t, x, y, wide); };
  say(r.better ? 'You beat the real 6' : 'The real 6 beat you', 50, 526, 82, 800, 'left', 800);
  say(`${s.plan.name}, against the bus of ${when(s.run)}`, 50, 574, 30, 500, 'left', 800);
  const [x0, x1, y0] = [80, W - 80, 760];
  const worst = Math.max(120, ...s.late.map((l) => Math.abs(l ?? 0)), ...s.stops.map((q) => Math.abs(q.real)));
  const px = (i) => x0 + ((x1 - x0) * i) / (s.stops.length - 1);
  const py = (l) => y0 - Math.max(-0.55, Math.min(1, l / worst)) * 120;
  g.strokeStyle = ink; g.lineWidth = 2; g.setLineDash([3, 7]); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y0); g.stroke(); g.setLineDash([]);
  say('on time', x1, y0 + 30, 22, 500, 'right');
  const draw = (list, colour, wide) => { g.strokeStyle = colour; g.lineWidth = wide; g.lineJoin = 'round'; g.beginPath(); let open = false; list.forEach((l, i) => { if (l === null) return; if (open) g.lineTo(px(i), py(l)); else g.moveTo(px(i), py(l)); open = true; }); g.stroke(); };
  draw(s.stops.map((q) => q.real), 'rgba(37,32,90,.45)', 6);
  draw(s.late, red, 9);
  s.late.forEach((l, i) => { g.fillStyle = l === null ? paper : red; g.strokeStyle = red; g.lineWidth = 4; g.beginPath(); g.arc(px(i), l === null ? y0 : py(l), 9, 0, 7); g.fill(); g.stroke(); });
  g.fillStyle = red; say(`You, ${punctual(r.you)}`, x0, 868, 36, 800);
  g.fillStyle = 'rgba(37,32,90,.75)'; say(`Real driver, ${punctual(r.real)}`, x1, 868, 36, 700, 'right');
  g.fillStyle = ink;
  const facts = [['Stops missed', s.missed], ['Red lights', s.reds], ['Things hit', s.crashes], ['Riders thrown about', s.jolts]];
  facts.forEach(([name, n], i) => { const y = 942 + i * 50; say(name, 80, y, 32, 500); say(String(n), 480, y, 36, 800, 'right'); });
  say(String(r.score), 820, 1062, 190, 800, 'right'); say('out of 100', 820, 1100, 28, 500, 'right');
  g.fillStyle = ink; g.fillRect(0, 1138, W, 102); g.fillStyle = '#ffb13d'; g.font = '900 54px Doto'; g.textAlign = 'center'; g.fillText('FINE, YOU DRIVE', W / 2, 1206);
  return c;
}
