// Every sound is made here, live. There are no sound files.
export function createSound() {
  let ctx = null;
  let out = null;
  let engine = null;
  let muted = false;
  const tone = (freq, at, len, gain = 0.12, type = 'sine') => {
    if (!ctx) return;
    const [o, g] = [ctx.createOscillator(), ctx.createGain()];
    o.type = type; o.frequency.value = freq;
    const t = ctx.currentTime + at;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(out); o.start(t); o.stop(t + len);
  };
  const noise = (len, freq, gain, q = 0.8) => {
    if (!ctx) return;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 1.6;
    const s = ctx.createBufferSource(); s.buffer = buffer;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain;
    s.connect(f).connect(g).connect(out); s.start();
  };
  function start() {
    if (ctx) { ctx.resume(); return; }
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    if (!Audio) return;
    ctx = new Audio();
    out = ctx.createGain(); out.gain.value = muted ? 0 : 0.8; out.connect(ctx.destination);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = ctx.createGain(); g.gain.value = 0; f.connect(g).connect(out);
    const parts = [[1, 'sawtooth', 0.5], [0.5, 'triangle', 0.9], [2.02, 'square', 0.12]].map(([k, type, v]) => { const o = ctx.createOscillator(); o.type = type; const q = ctx.createGain(); q.gain.value = v; o.connect(q).connect(f); o.start(); return { o, k }; });
    engine = { f, g, parts };
  }
  return {
    start,
    engine(v, go, on) {
      if (!engine) return;
      const t = ctx.currentTime;
      const gear = v < 4 ? v / 4 : v < 9 ? (v - 4) / 6 + 0.25 : (v - 9) / 10 + 0.3;
      const hz = 38 + gear * 34 + go * 9;
      engine.parts.forEach(({ o, k }) => o.frequency.setTargetAtTime(hz * k, t, 0.12));
      engine.f.frequency.setTargetAtTime(170 + go * 260 + v * 14, t, 0.1);
      engine.g.gain.setTargetAtTime(on ? 0.1 + go * 0.07 : 0, t, 0.15);
    },
    doors(open) { noise(0.55, open ? 2600 : 1900, 0.32); if (!open) { tone(880, 0, 0.16, 0.05); tone(880, 0.22, 0.16, 0.05); } },
    ding() { tone(1175, 0, 0.7, 0.13); tone(880, 0.02, 0.5, 0.05); },
    fare(i = 0) { tone(1760, i * 0.1, 0.09, 0.04, 'square'); },
    brakes() { noise(0.7, 3400, 0.16); },
    bad() { tone(196, 0, 0.35, 0.12, 'triangle'); tone(147, 0.14, 0.5, 0.12, 'triangle'); },
    crash(hard) { noise(0.5, 260, Math.min(1.2, 0.4 + hard * 0.08), 0.5); noise(0.25, 1800, 0.25); },
    horn(on = true) { if (on) { tone(311, 0, 0.6, 0.14, 'sawtooth'); tone(370, 0, 0.6, 0.12, 'sawtooth'); } },
    finish(good) { (good ? [523, 659, 784, 1047] : [392, 349, 311]).forEach((f, i) => tone(f, i * 0.14, 0.5, 0.1, 'triangle')); },
    say(text) { if (muted || !ctx || !('speechSynthesis' in window)) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 1.02; u.volume = 0.7; speechSynthesis.speak(u); },
    mute(on) { muted = on; if (out) out.gain.setTargetAtTime(on ? 0 : 0.8, ctx.currentTime, 0.05); if (on && 'speechSynthesis' in window) speechSynthesis.cancel(); },
    pause(on) { if (ctx) { if (on) ctx.suspend(); else ctx.resume(); } },
  };
}
