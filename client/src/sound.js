// Locker sounds, made in the browser with the Web Audio API, so there are no sound files to load.
// Browsers only allow sound after the person clicks something, which is always the case here.

let ctx = null;
let noise = null;

function audio() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!ctx) ctx = new Ctx();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// One second of white noise, reused for every scrape, click and whoosh.
function noiseBuffer(ac) {
  if (noise) return noise;
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return noise;
}

function envelope(ac, at, peak, attack, decay) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(ac.destination);
  return g;
}

function noiseBurst(ac, at, { type = 'bandpass', freq = 2000, q = 1, peak = 0.3, attack = 0.002, decay = 0.05 }) {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  const filter = ac.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  src.connect(filter).connect(envelope(ac, at, peak, attack, decay));
  src.start(at, Math.random() * 0.5, attack + decay + 0.05);
}

function tone(ac, at, { freq, to, type = 'sine', peak = 0.2, attack = 0.003, decay = 0.2 }) {
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
  osc.connect(envelope(ac, at, peak, attack, decay));
  osc.start(at);
  osc.stop(at + attack + decay + 0.05);
}

// A metal click, like a tooth of the dial passing a catch.
function click(ac, at, loud = 1) {
  noiseBurst(ac, at, { type: 'highpass', freq: 3200, q: 0.7, peak: 0.22 * loud, decay: 0.025 });
  tone(ac, at, { freq: 2400, to: 1900, type: 'triangle', peak: 0.05 * loud, decay: 0.04 });
}

const later = (ms) => {
  const ac = audio();
  return ac ? { ac, at: ac.currentTime + ms / 1000 } : null;
};

// The dial turning: a run of clicks spread over `ms`.
export function playDial(ms, clicks = 6) {
  for (let i = 0; i < clicks; i += 1) {
    const s = later((ms * (i + 0.6)) / clicks);
    if (s) click(s.ac, s.at, 0.7 + Math.random() * 0.3);
  }
}

// The bolts sliding back inside the door: a heavy clunk with a short metal ring.
export function playBolts() {
  const s = later(0);
  if (!s) return;
  const { ac, at } = s;
  tone(ac, at, { freq: 110, to: 48, peak: 0.55, attack: 0.004, decay: 0.22 });
  noiseBurst(ac, at, { type: 'lowpass', freq: 500, q: 0.8, peak: 0.35, decay: 0.12 });
  tone(ac, at + 0.01, { freq: 880, type: 'triangle', peak: 0.04, decay: 0.35 });
  tone(ac, at + 0.01, { freq: 1320, type: 'sine', peak: 0.025, decay: 0.3 });
  click(ac, at + 0.07, 0.8);
}

// The hand taking hold of the bar handle, and the latch letting go.
export function playLatch() {
  const s = later(0);
  if (!s) return;
  noiseBurst(s.ac, s.at, { type: 'bandpass', freq: 1400, q: 2, peak: 0.25, decay: 0.05 });
  tone(s.ac, s.at, { freq: 320, to: 180, peak: 0.18, decay: 0.08 });
}

// The heavy door swinging on its hinges: a low creak and the air it moves.
export function playCreak(ms = 1400) {
  const s = later(0);
  if (!s) return;
  const { ac, at } = s;
  const dur = ms / 1000;

  const osc = ac.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(70, at);
  osc.frequency.linearRampToValueAtTime(95, at + dur * 0.35);
  osc.frequency.linearRampToValueAtTime(62, at + dur);
  const wobble = ac.createOscillator();
  wobble.frequency.value = 9;
  const wobbleDepth = ac.createGain();
  wobbleDepth.gain.value = 7;
  wobble.connect(wobbleDepth).connect(osc.frequency);
  const body = ac.createBiquadFilter();
  body.type = 'bandpass';
  body.frequency.setValueAtTime(900, at);
  body.frequency.linearRampToValueAtTime(650, at + dur);
  body.Q.value = 6;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(0.12, at + 0.12);
  g.gain.setValueAtTime(0.12, at + dur * 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(body).connect(g).connect(ac.destination);
  osc.start(at);
  wobble.start(at);
  osc.stop(at + dur + 0.05);
  wobble.stop(at + dur + 0.05);

  const air = ac.createBufferSource();
  air.buffer = noiseBuffer(ac);
  air.loop = true;
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(300, at);
  lp.frequency.linearRampToValueAtTime(900, at + dur * 0.4);
  lp.frequency.linearRampToValueAtTime(250, at + dur);
  const ag = ac.createGain();
  ag.gain.setValueAtTime(0.0001, at);
  ag.gain.exponentialRampToValueAtTime(0.08, at + dur * 0.35);
  ag.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  air.connect(lp).connect(ag).connect(ac.destination);
  air.start(at);
  air.stop(at + dur + 0.05);
}

// The door swinging shut and the latch catching.
export function playClose(ms = 1000) {
  const s = later(0);
  if (!s) return;
  const { ac, at } = s;
  const air = ac.createBufferSource();
  air.buffer = noiseBuffer(ac);
  air.loop = true;
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(250, at);
  lp.frequency.linearRampToValueAtTime(800, at + ms / 1000);
  const ag = ac.createGain();
  ag.gain.setValueAtTime(0.0001, at);
  ag.gain.exponentialRampToValueAtTime(0.06, at + (ms / 1000) * 0.8);
  ag.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000);
  air.connect(lp).connect(ag).connect(ac.destination);
  air.start(at);
  air.stop(at + ms / 1000 + 0.05);

  const shut = at + ms / 1000;
  tone(ac, shut, { freq: 95, to: 40, peak: 0.6, attack: 0.003, decay: 0.25 });
  noiseBurst(ac, shut, { type: 'lowpass', freq: 600, peak: 0.4, decay: 0.1 });
  click(ac, shut + 0.09, 1);
}

// Keypad tones: the two-tone sound phone keypads make (DTMF), with the soft click of a rubber key.
const DTMF_ROWS = { 1: 697, 2: 697, 3: 697, 4: 770, 5: 770, 6: 770, 7: 852, 8: 852, 9: 852, '*': 941, 0: 941, '#': 941 };
const DTMF_COLS = { 1: 1209, 4: 1209, 7: 1209, '*': 1209, 2: 1336, 5: 1336, 8: 1336, 0: 1336, 3: 1477, 6: 1477, 9: 1477, '#': 1477 };

export function playKey(key) {
  const s = later(0);
  if (!s) return;
  const { ac, at } = s;
  noiseBurst(ac, at, { type: 'bandpass', freq: 1800, q: 1.2, peak: 0.12, decay: 0.018 });
  [DTMF_ROWS[key], DTMF_COLS[key]].forEach((f) => {
    const osc = ac.createOscillator();
    osc.frequency.value = f;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.07, at + 0.006);
    g.gain.setValueAtTime(0.07, at + 0.085);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.11);
    osc.connect(g).connect(ac.destination);
    osc.start(at);
    osc.stop(at + 0.13);
  });
}

// The keypad accepting the code: a bright rising two-note chirp and a relay click.
export function playAccepted() {
  const s = later(0);
  if (!s) return;
  const { ac, at } = s;
  tone(ac, at, { freq: 1046.5, type: 'square', peak: 0.035, attack: 0.004, decay: 0.07 });
  tone(ac, at, { freq: 1046.5, type: 'sine', peak: 0.08, attack: 0.004, decay: 0.08 });
  tone(ac, at + 0.09, { freq: 1568, type: 'square', peak: 0.035, attack: 0.004, decay: 0.12 });
  tone(ac, at + 0.09, { freq: 1568, type: 'sine', peak: 0.09, attack: 0.004, decay: 0.14 });
  click(ac, at + 0.2, 0.6);
}
