'use strict';

// The number goes up whenever a chapter changes so much that progress saved by an older build
// would no longer fit it.
const STORE_KEY = 'schneekugel.v2';
const CHAPTER_COUNT = 6;
const ORDINALS = ['Erstes', 'Zweites', 'Drittes', 'Viertes', 'Fünftes', 'Sechstes'];
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const view = document.getElementById('view');
const tabs = document.getElementById('tabs');
const barTitle = document.getElementById('barTitle');

/* ---------- state ---------- */

const defaults = () => ({
  introSeen: false,
  solved: {},
  verses: [],
  view: 'intro',
  ch1: { step: 'find', day: 19 },
  ch2: { found: [] },
  ch3: { open: false, out: 0, nights: 0 },
  ch4: { heading: 205, km: 12 },
  ch6: { digits: [0, 0] },
  card: null,
  muted: false,
});

function loadState() {
  try {
    return { ...defaults(), ...JSON.parse(localStorage.getItem(STORE_KEY) || '{}') };
  } catch {
    return defaults();
  }
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be unavailable; the game still works for the current visit.
  }
}

if (location.hash === '#reset') {
  localStorage.removeItem(STORE_KEY);
  history.replaceState(null, '', location.pathname);
}

let state = loadState();
let cleanup = null;
let freshChapter = null;

// Chapters open on their day. "#vorschau" opens them early on the game master's own device.
let preview = false;
try {
  if (location.hash === '#vorschau') sessionStorage.setItem(`${STORE_KEY}.preview`, '1');
  preview = sessionStorage.getItem(`${STORE_KEY}.preview`) === '1';
} catch {
  // Without session storage the preview simply stays off.
}
const LIVE_FROM = {
  2: new Date(2026, 11, 20, 8, 46),
  3: new Date(2026, 11, 21, 8, 46),
  4: new Date(2026, 11, 22, 6, 0),
  5: new Date(2026, 11, 22, 12, 0),
  6: new Date(2026, 11, 23, 8, 46),
};
const isLive = (n) =>
  Boolean(CHAPTERS[n]) && (preview || !LIVE_FROM[n] || Date.now() >= LIVE_FROM[n].getTime());

/* ---------- helpers ---------- */

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Sets a line of help. A how-to line is `late`: it fades in only if nothing has happened for a while.
function setHint(el, text, late = false) {
  const isLate = late && Boolean(text);
  if (el.textContent === text && el.classList.contains('is-late') === isLate) return;
  el.textContent = text;
  el.classList.remove('is-late');
  if (isLate) {
    // Reading the width restarts the animation, and with it the wait.
    void el.offsetWidth;
    el.classList.add('is-late');
  }
}

const december = (day) => new Date(2026, 11, day);

function weeksOld() {
  const birth = new Date(2026, 9, 7, 8, 46);
  const weeks = Math.floor((Date.now() - birth.getTime()) / (7 * 864e5));
  return { 10: 'zehn', 11: 'elf', 12: 'zwölf' }[weeks] || String(weeks);
}

// One <p> per stanza, one block per line, so a line that has to wrap stays recognisable as one line.
const stanzaHtml = (lines, attrs = '') =>
  `<p class="verse"${attrs}>${lines.map((line) => `<span>${esc(line)}</span>`).join('')}</p>`;
const verseHtml = (stanzas) => stanzas.map((lines) => stanzaHtml(lines)).join('');

// Reveals are stored scrambled with their own solution, so they cannot be read off the source.
function keystream(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) & 255;
  };
}

function unseal(chapter, key) {
  const sealed = (window.SEALED || {})[chapter];
  if (!sealed || !key) return null;
  const bytes = Uint8Array.from(atob(sealed), (c) => c.charCodeAt(0));
  const next = keystream(`k0846:${chapter}:${key}`);
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= next();
  const text = new TextDecoder().decode(bytes);
  if (!text.startsWith('NOEL:')) return null;
  try {
    return JSON.parse(text.slice(5));
  } catch {
    return null;
  }
}

const lettersOnly = (s) =>
  s
    .toUpperCase()
    .replace(/Ä/g, 'AE')
    .replace(/Ö/g, 'OE')
    .replace(/Ü/g, 'UE')
    .replace(/[^A-Z]/g, '');

function fingerprint(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0;
  return h;
}

// A written answer counts when the sealed word appears anywhere in it, so "auf den ..." is fine.
// `near` holds fingerprints of word parts that show she is close; those get a nudge, not a no.
// `prefix` is the part of the sealed answer that she sets some other way.
function readAnswer(chapter, text, near = [], prefix = '') {
  const s = lettersOnly(text).slice(0, 48);
  let close = false;
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 4; j <= s.length; j++) {
      const part = s.slice(i, j);
      if (unseal(chapter, prefix + part)) return { key: prefix + part };
      if (near.includes(fingerprint(part))) close = true;
    }
  }
  return { close };
}

/* ---------- ambient snow behind the page ---------- */

function startSnow() {
  const canvas = document.getElementById('snow');
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = 0;
  let h = 0;

  const flake = (anywhere) => ({
    x: Math.random() * w,
    y: anywhere ? Math.random() * h : -6,
    r: 0.8 + Math.random() * 1.9,
    speed: 9 + Math.random() * 20,
    sway: 6 + Math.random() * 14,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.15 + Math.random() * 0.35,
  });

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resize();
  const flakes = Array.from({ length: 34 }, () => flake(true));
  let last = performance.now();

  function draw(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#f3f8f7';
    for (const f of flakes) {
      f.y += f.speed * dt;
      if (f.y > h + 6) Object.assign(f, flake(false));
      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.arc(f.x + Math.sin(now / 1600 + f.phase) * f.sway, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!REDUCED_MOTION) requestAnimationFrame(draw);
  }

  window.addEventListener('resize', resize);
  requestAnimationFrame(draw);
}

/* ---------- the snow globe ---------- */

function globeShell(inner, { ground = true, label = '' } = {}) {
  return `
    <div class="globe">
      <div class="globe__photo"></div>
      <div class="globe__sphere"${label ? ` role="button" tabindex="0" aria-label="${label}"` : ''}>
        ${inner}
        ${ground ? '<canvas class="globe__snow"></canvas>' : ''}
        <div class="globe__shine"></div>
      </div>
      <div class="globe__base"><span>08:46</span></div>
    </div>`;
}

// Erases whatever a square canvas shows outside the glass. On an iPhone a canvas is not reliably
// clipped by the round element around it, so every canvas in the globe cuts itself.
function cutToGlass(ctx) {
  const size = ctx.canvas.width;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();
  // Where the glass sinks into the wooden base; the same ellipse as the clip-path of the sphere.
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.43, size * 0.8, size * 0.497, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Snow inside the globe, in unit-circle coordinates (y points down).
// Most flakes rest on the mound until the globe is shaken.
function startGlobeSnow(canvas) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = canvas.clientWidth;
  canvas.width = canvas.height = Math.round(size * dpr);
  const half = (size * dpr) / 2;
  ctx.setTransform(half, 0, 0, half, half, half);

  // Where the photographed snow begins; flakes that reach it come to rest.
  const ground = (x) => 0.5 - 0.05 * Math.cos((x * Math.PI) / 2);
  const topOf = (x) => -Math.sqrt(Math.max(0, 0.9 - x * x));
  const WALL = 0.93;

  const flakes = Array.from({ length: 150 }, () => {
    const x = (Math.random() * 2 - 1) * 0.9;
    const drifter = Math.random() < 0.18;
    return {
      x,
      y: drifter ? topOf(x) + Math.random() * 1.2 : ground(x),
      vx: 0,
      vy: 0,
      r: 0.008 + Math.random() * 0.011,
      phase: Math.random() * Math.PI * 2,
      rest: !drifter,
      drifter,
      wait: Math.random() * 6,
    };
  });

  // A shake throws a flake in any direction; one lying on the snow can only go up.
  function launch(f, amount) {
    const angle = Math.random() * Math.PI * 2;
    const speed = (0.7 + Math.random() * 1.5) * amount;
    f.vx = Math.cos(angle) * speed;
    f.vy = Math.sin(angle) * speed;
    if (f.rest) f.vy = -Math.abs(f.vy) - 0.5 * amount;
    f.rest = false;
  }

  let energy = 0;
  let last = performance.now();
  let raf = 0;

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    energy *= Math.exp(-dt * 0.6);
    const stir = Math.min(1, energy);
    const t = now / 1000;

    ctx.clearRect(-1, -1, 2, 2);
    ctx.fillStyle = '#f3f8f7';
    ctx.globalAlpha = 0.9;

    for (const f of flakes) {
      if (f.rest) {
        if (f.drifter && energy < 0.1) {
          f.wait -= dt;
          if (f.wait <= 0) {
            f.x = (Math.random() * 2 - 1) * 0.8;
            f.y = topOf(f.x);
            f.vx = f.vy = 0;
            f.rest = false;
            f.wait = 2 + Math.random() * 8;
          }
        }
        continue;
      }

      // Shaken water pushes every flake its own way, so they cross the whole glass instead of
      // running round its rim. As the water calms down, they sink.
      const px = Math.sin(f.y * 5.1 + t * 1.7 + f.phase) + Math.sin((f.x + f.y) * 3.3 - t * 1.1 + f.phase * 2);
      const py = Math.cos(f.x * 4.7 - t * 1.3 + f.phase) + Math.sin((f.x - f.y) * 3.7 + t * 0.9 + f.phase * 3);
      const ax = px * stir * 1.6 + Math.sin(now / 1300 + f.phase) * 0.06;
      const ay = py * stir * 1.6 + 0.5 * (1 - stir * 0.7);
      const drag = Math.exp(-dt * 1.9);
      f.vx = (f.vx + ax * dt) * drag;
      f.vy = (f.vy + ay * dt) * drag;
      f.x += f.vx * dt;
      f.y += f.vy * dt;

      // The glass throws a flake back into the middle.
      const distance = Math.hypot(f.x, f.y);
      if (distance > WALL) {
        const nx = f.x / distance;
        const ny = f.y / distance;
        const outward = f.vx * nx + f.vy * ny;
        f.x = nx * WALL;
        f.y = ny * WALL;
        if (outward > 0) {
          f.vx -= outward * nx * 1.6;
          f.vy -= outward * ny * 1.6;
        }
      }

      const floor = ground(f.x);
      if (f.y >= floor) {
        f.y = floor;
        if (stir < 0.35) f.rest = true;
        else f.vy = -Math.abs(f.vy) * 0.4 - Math.random() * stir * 0.6;
        continue;
      }

      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!REDUCED_MOTION) raf = requestAnimationFrame(frame);
  }

  raf = requestAnimationFrame(frame);
  return {
    whirl(amount = 1) {
      energy = Math.min(1.3, energy + amount);
      for (const f of flakes) if (Math.random() < amount) launch(f, Math.min(1, amount));
    },
    stop() {
      cancelAnimationFrame(raf);
    },
  };
}

/* ---------- motion: shaking, tilting and turning the phone ---------- */

// iOS hands out motion data only on HTTPS pages and only once a tap has asked for it, so the first
// tap of every visit asks. The answer holds for motion and compass alike.
const MOTION_OK = window.isSecureContext && typeof DeviceMotionEvent !== 'undefined';
const MOTION_ASKS = MOTION_OK && typeof DeviceMotionEvent.requestPermission === 'function';
let motionAnswer = MOTION_OK && !MOTION_ASKS ? 'granted' : null;
let motionAsking = false;
let motionLive = false;
const motionWaiters = new Set();

// Runs `fn` once the phone really delivers motion data: at once if it already does.
function whenMotion(fn) {
  if (motionLive) fn();
  else motionWaiters.add(fn);
}

function probeMotion() {
  const probe = (e) => {
    const g = e.accelerationIncludingGravity;
    if (e.beta == null && !(g && g.x != null)) return;
    window.removeEventListener('devicemotion', probe);
    window.removeEventListener('deviceorientation', probe);
    motionLive = true;
    for (const fn of [...motionWaiters]) fn();
    motionWaiters.clear();
  };
  window.addEventListener('devicemotion', probe);
  window.addEventListener('deviceorientation', probe);
}

async function askForMotion() {
  if (motionAnswer || motionAsking) return;
  motionAsking = true;
  try {
    motionAnswer = await DeviceMotionEvent.requestPermission();
  } catch {
    // The browser did not take this for a tap: the next one asks again.
  }
  motionAsking = false;
  if (!motionAnswer) return;
  document.removeEventListener('click', askForMotion, true);
  if (motionAnswer === 'granted') probeMotion();
}

if (motionAnswer === 'granted') {
  probeMotion();
} else if (MOTION_ASKS && location.hash !== '#papa') {
  document.addEventListener('click', askForMotion, true);
}

function shakeForce(e) {
  const a = e.acceleration;
  if (a && a.x != null) return Math.hypot(a.x, a.y, a.z);
  const g = e.accelerationIncludingGravity;
  return g && g.x != null ? Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81) : 0;
}

// Calls `handler` once per shake: the phone has to come to rest before the next one counts.
// Returns the function that stops listening.
function onShake(handler) {
  let armed = true;
  let calmSince = 0;
  const listen = (e) => {
    const force = shakeForce(e);
    if (armed && force > 12) {
      armed = false;
      calmSince = 0;
      handler();
    } else if (!armed && force < 4) {
      calmSince = calmSince || e.timeStamp;
      if (e.timeStamp - calmSince > 300) armed = true;
    } else if (!armed) {
      calmSince = 0;
    }
  };
  window.addEventListener('devicemotion', listen);
  return () => window.removeEventListener('devicemotion', listen);
}

// A tap read from pointer events: the same input path dragging uses, with room for a finger's jitter.
const TAP_SLOP = 10;

function onTap(el, handler) {
  let start = null;
  el.addEventListener('pointerdown', (e) => {
    start = [e.clientX, e.clientY];
  });
  el.addEventListener('pointerup', (e) => {
    if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) <= TAP_SLOP) handler(e);
    start = null;
  });
  el.addEventListener('pointercancel', () => {
    start = null;
  });
}

// iOS Safari keeps watching for newly shown controls after a drag and then treats the next tap
// as a hover, without a click. A touchstart listener makes every tap start a fresh observation.
document.addEventListener('touchstart', () => {}, { passive: true });

/* ---------- music: the music box in the globe ---------- */

// "Leise rieselt der Schnee", as a music box would play it. No sound file: the notes are rendered
// once in the browser and then looped.
const TUNE = {
  // Seconds per eighth note.
  eighth: 0.42,
  // One verse in 6/8, an octave above the sung tune: [note, length in eighths], null is a rest.
  melody: [
    ['B5', 2], ['B5', 1], ['A5', 1], ['B5', 1], ['A5', 1], ['G5', 5], [null, 1],
    ['G5', 2], ['E5', 1], ['G5', 1], ['F#5', 1], ['E5', 1], ['D5', 5], [null, 1],
    ['A5', 1], ['G#5', 1], ['A5', 1], ['C6', 1], ['B5', 1], ['A5', 1], ['G5', 5], [null, 1],
    ['A5', 1.5], ['E5', 0.5], ['E5', 1], ['F#5', 1], ['E5', 1], ['F#5', 1], ['G5', 5], [null, 1],
  ],
  // The chord under each half bar, and the three tines that play it.
  chords: ['G', 'D', 'G', 'G', 'C', 'C', 'G', 'G', 'D', 'D', 'G', 'G', 'Am', 'D', 'G', 'G'],
  tines: { G: ['G3', 'B3', 'D4'], D: ['A3', 'C4', 'F#4'], C: ['G3', 'C4', 'E4'], Am: ['A3', 'C4', 'E4'] },
  // Eighths of silence before the loop starts over.
  rest: 6,
  // How loud the box plays, 0 to 1.
  level: 0.5,
};

const SEMITONES = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
// "A4" is 440 Hz.
const pitch = (name) => 440 * 2 ** ((SEMITONES[name.slice(0, -1)] - 9) / 12 + Number(name.slice(-1)) - 4);

// Every note of the loop as [note, start in seconds, loudness], and how long the loop is.
function tuneNotes() {
  const { eighth, melody, chords, tines, rest } = TUNE;
  const verse = melody.reduce((sum, [, length]) => sum + length, 0);
  const notes = [];
  for (const pass of [0, 1]) {
    let at = pass * verse;
    for (const [name, length] of melody) {
      if (name) notes.push([name, at * eighth, 0.5]);
      at += length;
    }
    // The first time round only the lowest tine of each chord, the second time the whole chord, broken.
    chords.forEach((chord, i) => {
      tines[chord].slice(0, pass ? 3 : 1).forEach((name, k) => {
        notes.push([name, (pass * verse + i * 3 + k) * eighth, k ? 0.16 : 0.24]);
      });
    });
  }
  return { notes, seconds: (verse * 2 + rest) * eighth };
}

async function renderTune(ctx) {
  const { notes, seconds } = tuneNotes();
  const rate = 44100;
  const tail = 4;
  const lead = 0.05;
  const offline = new OfflineAudioContext(1, Math.ceil((seconds + tail) * rate), rate);

  // A little room around the box: one soft echo that feeds itself.
  const bus = offline.createGain();
  const echo = offline.createDelay(1);
  const again = offline.createGain();
  const wet = offline.createGain();
  echo.delayTime.value = 0.31;
  again.gain.value = 0.26;
  wet.gain.value = 0.2;
  bus.connect(offline.destination);
  bus.connect(echo);
  echo.connect(again);
  again.connect(echo);
  echo.connect(wet);
  wet.connect(offline.destination);

  // One tine of the comb: a sine, two overtones and a short metallic ping, each dying away.
  // [times the pitch, loudness, how long it rings compared to the sine]
  const partials = [
    [1, 1, 1],
    [2, 0.38, 0.45],
    [3, 0.14, 0.25],
    [5.4, 0.07, 0.08],
  ];
  for (const [name, start, level] of notes) {
    const f = pitch(name);
    const at = lead + start;
    // Low tines ring longer than high ones.
    const ring = 0.5 + 110 / f;
    for (const [ratio, part, decay] of partials) {
      const osc = offline.createOscillator();
      const gain = offline.createGain();
      osc.frequency.value = f * ratio;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(level * part, at + 0.004);
      gain.gain.setTargetAtTime(0, at + 0.004, ring * decay);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(at);
      osc.stop(at + 0.004 + ring * decay * 7);
    }
  }

  const rendered = (await offline.startRendering()).getChannelData(0);
  const length = Math.round(seconds * rate);
  // What still rings when the loop ends is laid over its beginning, so the loop has no seam.
  for (let i = length; i < rendered.length; i++) rendered[i - length] += rendered[i];
  let peak = 0;
  for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(rendered[i]));
  const buffer = ctx.createBuffer(1, length, rate);
  const out = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) out[i] = (rendered[i] / peak) * 0.8;
  return buffer;
}

const AudioCtx = window.AudioContext || window.webkitAudioContext;
// Papa's half is used on a crowded market and stays quiet.
const MUSIC_OK = Boolean(AudioCtx && window.OfflineAudioContext) && location.hash !== '#papa';
const soundButton = document.getElementById('sound');
let music = null;

// Browsers play sound only after a tap, so the box starts with the first one, not with the page.
function startMusic() {
  if (music || !MUSIC_OK) return;
  const ctx = new AudioCtx();
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  music = { ctx, gain };
  // On an iPhone: play even while the phone is set to silent. The button in the corner is the mute.
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
  renderTune(ctx).then(
    (buffer) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      source.start();
      tuneMusic();
    },
    () => {
      // Without the tune there is nothing to mute.
      soundButton.hidden = true;
    },
  );
}

// Sets the box to what it should be doing right now: playing, muted, or paused with the page.
function tuneMusic() {
  if (!music) return;
  const { ctx, gain } = music;
  if (document.visibilityState !== 'visible') {
    ctx.suspend();
    return;
  }
  ctx.resume();
  gain.gain.cancelScheduledValues(ctx.currentTime);
  gain.gain.setTargetAtTime(state.muted ? 0 : TUNE.level, ctx.currentTime, state.muted ? 0.06 : 0.5);
}

if (MUSIC_OK) {
  soundButton.setAttribute('aria-pressed', String(Boolean(state.muted)));
  // Any tap starts the box, or wakes it after the phone has put it to sleep.
  document.addEventListener(
    'click',
    () => {
      if (state.muted) return;
      startMusic();
      tuneMusic();
    },
    true,
  );
  soundButton.addEventListener('click', () => {
    state.muted = !state.muted;
    save();
    soundButton.setAttribute('aria-pressed', String(state.muted));
    if (!state.muted) startMusic();
    tuneMusic();
  });
  document.addEventListener('visibilitychange', tuneMusic);
}

/* ---------- navigation ---------- */

const GLOBE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="10" r="7"/><path d="M8.4 16.2 7.2 20.6h9.6l-1.2-4.4"/></svg>';

function renderTabs() {
  tabs.hidden = !state.introSeen;
  tabs.innerHTML = '';

  const home = document.createElement('button');
  home.type = 'button';
  home.innerHTML = GLOBE_ICON;
  home.setAttribute('aria-label', 'Schneekugel');
  home.setAttribute('aria-current', String(state.view === 'globe'));
  home.addEventListener('click', () => show('globe'));
  tabs.append(home);

  for (let n = 1; n <= CHAPTER_COUNT; n++) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = n;
    button.className = state.solved[n] ? 'is-solved' : isLive(n) ? '' : 'is-off';
    button.setAttribute('aria-label', `Kapitel ${n}`);
    button.setAttribute('aria-current', String(state.view === n));
    button.addEventListener('click', () => show(n));
    tabs.append(button);
  }
}

// Without a title the bar gives up its room, and the sound button floats in the corner instead.
function setBarTitle(text) {
  barTitle.textContent = text;
  barTitle.parentElement.classList.toggle('is-bare', !text);
}

function show(target) {
  if (cleanup) {
    cleanup();
    cleanup = null;
  }
  motionWaiters.clear();
  state.view = target;
  save();
  view.scrollTop = 0;
  setBarTitle(typeof target === 'number' ? `Kapitel ${target}` : '');
  // The letter scrolls under the corner where the button would float.
  soundButton.hidden = !MUSIC_OK || target === 'intro';

  if (target === 'intro') renderIntro();
  else if (target === 'globe') renderGlobe();
  else if (target === 'card') renderCard();
  else if (state.solved[target]) renderSolved(target);
  else if (!isLive(target)) renderSnowedIn();
  else if (target > 1 && !state.solved[target - 1] && !preview) {
    renderSnowedIn('Eins nach dem anderen', 'Dieses Kapitel öffnet sich, wenn das davor gelöst ist.');
  } else CHAPTERS[target]();

  renderTabs();
}

/* ---------- intro ---------- */

function renderIntro() {
  const paragraphs = [
    `es war einmal ein Junge, der war ${weeksOld()} Wochen alt und hatte noch nie Danke gesagt. Das bin ich.`,
    'Dabei hätte ich allen Grund. Du kommst, wenn ich rufe, auch mitten in der Nacht und auch zum dritten Mal. Du weißt, ob ich Hunger habe oder bloß schlechte Laune, obwohl ich für beides dasselbe Wort benutze.',
    'Du trägst mich, wenn ich nicht liegen will, und du bleibst, wenn ich nicht schlafen kann. Bezahlt habe ich dafür bisher in Geschrei und vollen Windeln.',
    'Ich finde, du machst das großartig. Du würdest das nie von dir sagen, also sage ich es.',
    'Sprechen kann ich noch nicht, aber zuhören kann ich gut, und Papa erzählt mir alles. Was ich von ihm gehört habe, steckt jetzt in dieser Schneekugel. Sechs Kapitel, eins nach dem anderen. Verraten darf ich nichts, also musst du rätseln.',
  ];


  view.innerHTML = `
    <article class="letter glass">
      <h1 class="title" style="--i:0">Mama,</h1>
      ${paragraphs.map((p, i) => `<p style="--i:${i + 1}">${esc(p)}</p>`).join('')}
      ${stanzaHtml(['Noch ist die Kugel weiß und leer.', 'Mit jedem Rätsel wird es mehr.'], ` style="--i:${paragraphs.length + 1}"`)}
      <p class="sign" style="--i:${paragraphs.length + 2}">Dein Noel</p>
    </article>
    <button class="btn" type="button">Kugel in die Hand nehmen</button>`;

  view.querySelector('.btn').addEventListener('click', () => {
    state.introSeen = true;
    show('globe');
  });
}

/* ---------- chapter that is not open yet ---------- */

function renderSnowedIn(title = 'Noch zugeschneit', text = 'Dieses Kapitel liegt noch unter dem Schnee.') {
  view.innerHTML = `
    <h1 class="title">${esc(title)}</h1>
    <p class="body">${esc(text)}</p>
    <button class="link" type="button">Zur Schneekugel</button>`;
  view.querySelector('.link').addEventListener('click', () => show('globe'));
}

/* ---------- solved chapter ---------- */

function renderSolved(n) {
  const reveal = unseal(n, state.solved[n]);
  if (!reveal) {
    delete state.solved[n];
    save();
    return show(n);
  }
  const fresh = freshChapter === n;
  const stanzas = reveal.verse.length;

  view.innerHTML = `
    <article class="letter glass">
      <h1 class="title" style="--i:0">${esc(reveal.title)}</h1>
      ${reveal.verse.map((lines, i) => stanzaHtml(lines, ` style="--i:${i + 1}"`)).join('')}
      <p class="sign" style="--i:${stanzas + 1}">Dein Noel</p>
    </article>
    <button class="btn" type="button">${fresh ? 'Kugel schütteln' : 'Zur Schneekugel'}</button>`;

  view.querySelector('.btn').addEventListener('click', () => show('globe'));
}

/* ---------- home: the globe and everything found so far ---------- */

function pieceHtml(piece, fresh) {
  const cls = `piece${fresh ? ' is-fresh' : ''}`;
  if (piece.type === 'sheet') {
    return `
      <div class="${cls} piece--sheet" style="left:${piece.x}%">
        <small>${esc(piece.top)}</small><b>${esc(piece.big)}</b><small>${esc(piece.bottom)}</small>
      </div>`;
  }
  if (piece.type === 'img') {
    // A label is set on the blank photographed sign; its size follows the width of the piece.
    const label = piece.label
      ? `<span style="top:${piece.label.top}%; font-size:${(piece.w * 0.94 * piece.label.size).toFixed(2)}cqw">${esc(piece.label.text)}</span>`
      : '';
    const lift = piece.y ? `; bottom:${piece.y}%` : '';
    return `
      <div class="${cls} piece--img" style="left:${piece.x}%; width:${piece.w}%; aspect-ratio:${esc(piece.ar)}${lift}">
        <img src="${esc(piece.src)}" alt="">${label}
      </div>`;
  }
  return '';
}

function renderGlobe() {
  const fresh = freshChapter;
  freshChapter = null;

  const found = [];
  for (let n = 1; n <= CHAPTER_COUNT; n++) {
    const reveal = state.solved[n] ? unseal(n, state.solved[n]) : null;
    if (reveal) found.push({ n, reveal });
  }

  const freshReveal = found.find((f) => f.n === fresh);
  const note =
    freshReveal && freshReveal.reveal.note
    ? verseHtml([freshReveal.reveal.note])
    : found.length
      ? '<p>Schüttel sie ruhig. Sie hält das aus.</p>'
      : `${verseHtml([['Noch ist die Kugel weiß und leer.', 'Mit jedem Rätsel wird es mehr.']])}
         <p class="globe-note__hint is-late" id="shakeHint">Tipp sie an.</p>`;

  let next = 1;
  while (state.solved[next]) next++;
  const action =
    next > CHAPTER_COUNT
      ? '<button class="link" type="button" id="toCard">Papa hat noch eine Karte</button>'
      : isLive(next)
        ? `<button class="btn" type="button" id="open">${ORDINALS[next - 1]} Kapitel aufschlagen</button>`
        : '<p class="globe-note__hint">Das nächste Kapitel liegt noch unter dem Schnee.</p>';

  view.innerHTML = `
    ${globeShell(
      found.map(({ n, reveal }) => pieceHtml(reveal.piece, n === fresh)).join(''),
      { label: 'Schneekugel schütteln' },
    )}
    <div class="globe-note">${note}</div>
    ${action}
    <button class="link" type="button" id="letter">Noels Brief lesen</button>`;

  view.querySelector('.globe').classList.add('globe--home');
  const sphere = view.querySelector('.globe__sphere');
  const snow = startGlobeSnow(view.querySelector('.globe__snow'));
  if (fresh) snow.whirl(1.2);

  const onMotion = (e) => {
    const force = shakeForce(e);
    if (force > 11) snow.whirl(Math.min(1, force / 28));
  };
  whenMotion(() => window.addEventListener('devicemotion', onMotion));

  const shake = () => snow.whirl(1);
  const shakeHint = document.getElementById('shakeHint');
  if (shakeHint) whenMotion(() => setHint(shakeHint, 'Schüttel dein Handy.', true));
  sphere.addEventListener('click', shake);
  sphere.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      shake();
    }
  });

  const open = document.getElementById('open');
  if (open) open.addEventListener('click', () => show(next));
  const toCard = document.getElementById('toCard');
  if (toCard) toCard.addEventListener('click', () => show('card'));
  document.getElementById('letter').addEventListener('click', () => show('intro'));

  cleanup = () => {
    snow.stop();
    window.removeEventListener('devicemotion', onMotion);
  };
}

/* ---------- chapter 1: three nights ---------- */

const CH1 = {
  verses: [
    { id: 'a', lines: ['Mit „Dienst“ fängt dieser Tag zwar an,', 'doch keiner muss zur Arbeit ran.'] },
    { id: 'b', lines: ['Zwei Türchen bleiben dann noch zu,', 'der Rest ist auf. Na, rechnest du?'] },
    { id: 'c', lines: ['Die Zahl des Tages, merk sie dir:', 'Zwei gleiche Ziffern stehn Spalier.'] },
  ],
  // The tear-off calendar starts on the day the game starts.
  calendar: { firstDay: 19, lastDay: 31 },
};

function renderChapter1() {
  const allFound = () => CH1.verses.every((v) => state.verses.includes(v.id));
  if (state.ch1.step !== 'day' || !allFound()) state.ch1.step = 'find';
  const step = state.ch1.step;

  view.innerHTML = `
    <h1 class="title">Drei Nächte</h1>
    ${
      allFound()
        ? `<div class="seg glass" role="tablist" aria-label="Schritte">
             <button type="button" role="tab" data-step="find" aria-selected="${step === 'find'}">Glas</button>
             <button type="button" role="tab" data-step="day" aria-selected="${step === 'day'}">Kalender</button>
           </div>`
        : ''
    }
    <div id="step"></div>`;

  const goTo = (next) => {
    state.ch1.step = next;
    show(1);
  };
  view.querySelectorAll('.seg button').forEach((button) => {
    button.addEventListener('click', () => goTo(button.dataset.step));
  });

  const root = document.getElementById('step');
  if (step === 'day') renderDay(root);
  else renderFind(root, { allFound, goTo });
}

// Condensation on glass, the fog she wipes away.
const FOG = new Image();
FOG.src = 'img/beschlag.jpg';

function renderFind(root, { allFound, goTo }) {
  const { verses } = CH1;
  const isFound = (v) => state.verses.includes(v.id);

  root.innerHTML = `
    <p class="body">In drei Nächten habe ich je einen Vers an das kalte Glas geschrieben. Am Morgen war es jedes Mal wieder beschlagen.</p>

    ${globeShell('<img class="globe__cabin" src="img/huette.webp" alt=""><div class="glassnote" id="glassnote"></div><canvas class="globe__fog" id="fog"></canvas>')}
    <p class="stage-hint is-late" id="hint">Wisch mit dem Finger über das Glas.</p>
    <button class="btn" type="button" id="more" hidden>Nächsten Vers suchen</button>
    <div class="next" id="next" hidden>
      <p class="body">Drei Verse, ein Tag. In der Kugel steht jetzt ein Abreißkalender.</p>
      <button class="btn" type="button" id="toDay">Zum Kalender</button>
    </div>

    <div class="slots" id="slots"></div>`;

  const $ = (id) => document.getElementById(id);
  const glassnote = $('glassnote');
  const fog = $('fog');
  const snow = startGlobeSnow(root.querySelector('.globe__snow'));

  /* --- fog: an opaque layer the finger wipes away --- */

  const fctx = fog.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = fog.clientWidth;
  fog.width = fog.height = Math.round(size * dpr);
  fctx.scale(dpr, dpr);

  const GRID = 32;
  const cell = size / GRID;
  const wiped = new Uint8Array(GRID * GRID);
  const BRUSH = 26;
  let current = verses.find((v) => !isFound(v)) || verses[verses.length - 1];
  // fogged: the verse on show still counts as hidden. misty: there is fog left to wipe.
  let fogged = false;
  let misty = false;
  let swapTimer = 0;

  function writeNote(verse) {
    glassnote.innerHTML = `<div id="noteText">${verseHtml([verse.lines])}</div>`;
  }

  function fillFog() {
    fctx.globalCompositeOperation = 'source-over';
    fctx.clearRect(0, 0, size, size);
    fctx.fillStyle = '#a9c0cd';
    fctx.fillRect(0, 0, size, size);
    if (FOG.complete && FOG.naturalWidth) fctx.drawImage(FOG, 0, 0, size, size);
    cutToGlass(fctx);
    wiped.fill(0);
  }
  // If the photo arrives late, lay it over the plain fog as long as nothing is wiped yet.
  const onFog = () => {
    if (misty && !wiped.some(Boolean)) fillFog();
  };
  FOG.addEventListener('load', onFog);

  function wipeAt(x, y) {
    const brush = fctx.createRadialGradient(x, y, BRUSH * 0.4, x, y, BRUSH);
    brush.addColorStop(0, 'rgba(0, 0, 0, 1)');
    brush.addColorStop(1, 'rgba(0, 0, 0, 0)');
    fctx.globalCompositeOperation = 'destination-out';
    fctx.fillStyle = brush;
    fctx.beginPath();
    fctx.arc(x, y, BRUSH, 0, Math.PI * 2);
    fctx.fill();

    const reach = BRUSH * 0.75;
    const c0 = Math.max(0, Math.floor((x - reach) / cell));
    const c1 = Math.min(GRID - 1, Math.floor((x + reach) / cell));
    const r0 = Math.max(0, Math.floor((y - reach) / cell));
    const r1 = Math.min(GRID - 1, Math.floor((y + reach) / cell));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (Math.hypot((c + 0.5) * cell - x, (r + 0.5) * cell - y) <= reach) wiped[r * GRID + c] = 1;
      }
    }
  }

  // Share of the verse that is already wiped free.
  function uncovered() {
    const box = $('noteText').getBoundingClientRect();
    const frame = fog.getBoundingClientRect();
    let total = 0;
    let clear = 0;
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const x = frame.left + (c + 0.5) * cell;
        const y = frame.top + (r + 0.5) * cell;
        if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
        total++;
        clear += wiped[r * GRID + c];
      }
    }
    return total ? clear / total : 0;
  }

  function renderFound() {
    const count = verses.filter(isFound).length;
    $('slots').innerHTML =
      `<span class="slots__label">${count} von ${verses.length}</span>` +
      verses
        .map((v, i) =>
          isFound(v)
            ? `<button class="slot is-found" type="button" data-id="${v.id}">Vers ${i + 1}</button>`
            : '<span class="slot"></span>',
        )
        .join('');
    $('slots')
      .querySelectorAll('button')
      .forEach((button) =>
        button.addEventListener('click', () => display(verses.find((v) => v.id === button.dataset.id))),
      );

    // One thing at a time under the globe: the hint, the next verse, or the way on.
    $('hint').hidden = !fogged;
    $('more').hidden = fogged || allFound();
    $('next').hidden = fogged || !allFound();
  }

  // Shows a verse: behind fresh fog if it has not been found yet, otherwise on clear glass.
  function display(verse) {
    clearTimeout(swapTimer);
    current = verse;
    fogged = !isFound(verse);
    misty = fogged;
    if (fogged) {
      fillFog();
      fog.classList.remove('is-clear');
      // Swap the text only once the fog has closed over the old verse.
      swapTimer = setTimeout(() => writeNote(verse), glassnote.childElementCount ? 600 : 0);
    } else {
      fog.classList.add('is-clear');
      writeNote(verse);
    }
    renderFound();
  }

  // The glass only clears where the finger has been; the rest of the fog stays.
  // What comes next is shown once the finger lifts, so nothing moves under it.
  let justFound = false;
  function found() {
    fogged = false;
    justFound = true;
    state.verses.push(current.id);
    save();
    snow.whirl(0.5);
  }

  let wiping = false;
  let lastX = 0;
  let lastY = 0;
  const local = (e) => {
    const frame = fog.getBoundingClientRect();
    return [e.clientX - frame.left, e.clientY - frame.top];
  };
  fog.addEventListener('pointerdown', (e) => {
    if (!misty) return;
    wiping = true;
    [lastX, lastY] = local(e);
    fog.setPointerCapture(e.pointerId);
    wipeAt(lastX, lastY);
  });
  fog.addEventListener('pointermove', (e) => {
    if (!wiping || !misty) return;
    const [x, y] = local(e);
    const steps = Math.max(1, Math.ceil(Math.hypot(x - lastX, y - lastY) / 8));
    for (let i = 1; i <= steps; i++) {
      wipeAt(lastX + ((x - lastX) * i) / steps, lastY + ((y - lastY) * i) / steps);
    }
    lastX = x;
    lastY = y;
    if (fogged && uncovered() >= 0.85) found();
  });
  const release = () => {
    wiping = false;
    if (!justFound) return;
    justFound = false;
    renderFound();
    (allFound() ? $('next') : $('more')).scrollIntoView({
      block: 'nearest',
      behavior: REDUCED_MOTION ? 'auto' : 'smooth',
    });
  };
  fog.addEventListener('pointerup', release);
  fog.addEventListener('pointercancel', release);

  $('more').addEventListener('click', () => display(verses.find((v) => !isFound(v))));
  $('toDay').addEventListener('click', () => goTo('day'));

  display(current);

  cleanup = () => {
    snow.stop();
    clearTimeout(swapTimer);
    FOG.removeEventListener('load', onFog);
  };
}

function renderDay(root) {
  const { verses, calendar } = CH1;
  const { firstDay, lastDay } = calendar;
  state.ch1.day = clamp(Number(state.ch1.day) || firstDay, firstDay, lastDay);
  const label = (day) => `${WEEKDAYS[december(day).getDay()]}, ${day}. Dezember`;

  root.innerHTML = `
    <p class="body">An welchem Tag geht es los?</p>

    ${globeShell(
      `<div class="tear" id="tear">
         <button class="tear__sheet" type="button" id="sheet" aria-label="Ein Blatt abreißen"></button>
       </div>`,
    )}
    <p class="status status--short" id="status" role="status"></p>
    <button class="btn" type="button" id="send"></button>
    <div class="chips"><button class="chip-btn" type="button" id="back">Ein Blatt zurück</button></div>

    <div class="recap glass">${verses.map((v) => verseHtml([v.lines])).join('')}</div>`;

  const $ = (id) => document.getElementById(id);
  const snow = startGlobeSnow(root.querySelector('.globe__snow'));
  const sheetHtml = (day) =>
    `<small>Dezember</small><b>${day}</b><small>${WEEKDAYS[december(day).getDay()]}</small>`;

  function paint(note = '') {
    const day = state.ch1.day;
    $('sheet').innerHTML = sheetHtml(day);
    $('send').textContent = `${label(day)} festlegen`;
    $('back').hidden = day === firstDay;
    const start = !note && day === firstDay;
    setHint($('status'), start ? 'Reiß ein Blatt ab.' : note, start);
  }

  $('sheet').addEventListener('click', () => {
    if (state.ch1.day >= lastDay) return paint('Das war das letzte Blatt.');
    if (!REDUCED_MOTION) {
      // The torn sheet flies off while the next one already shows underneath.
      const torn = document.createElement('div');
      torn.className = 'tear__sheet is-torn';
      torn.innerHTML = sheetHtml(state.ch1.day);
      torn.addEventListener('animationend', () => torn.remove());
      $('tear').append(torn);
    }
    state.ch1.day += 1;
    save();
    paint();
    // Bring the button into view that confirms the day.
    $('send').scrollIntoView({ block: 'nearest', behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
  });

  $('back').addEventListener('click', () => {
    state.ch1.day = Math.max(firstDay, state.ch1.day - 1);
    save();
    paint();
  });

  $('send').addEventListener('click', () => {
    const day = state.ch1.day;
    const key = `${december(day).getDay()}-${day}`;
    if (unseal(1, key)) {
      state.solved[1] = key;
      freshChapter = 1;
      show(1);
      return;
    }
    paint('Das ist er noch nicht. Lies die Verse noch mal.');
    $('tear').classList.remove('is-wrong');
    void $('tear').offsetWidth;
    $('tear').classList.add('is-wrong');
  });

  paint();
  cleanup = () => snow.stop();
}

/* ---------- chapter 2: in the dark ---------- */

const CH2 = {
  // Where the four things sit in the photograph of the dark globe (0-100 from the top left)
  // and what Noel says about each.
  finds: [
    { id: 'lights', x: 32, y: 29, verse: ['Und über allem, Reih an Reih,', 'hängt Licht. Ich lieg und staun dabei.'] },
    { id: 'roof', x: 73, y: 33, verse: ['Ein Dach aus Holz, vom Schnee bedeckt.', 'Papa sagt, dass es drunter schmeckt.'] },
    { id: 'mug', x: 25, y: 60, verse: ['Die Tasse dampft, die Hand wird warm,', 'die andre hält mich auf dem Arm.'] },
    { id: 'almonds', x: 57, y: 68, verse: ['Gebrannt, in Zucker eingehüllt:', 'Die Tüte bleibt nie lang gefüllt.'] },
  ],
  // How close the light has to come, and how long it has to stay (seconds).
  reach: 11,
  dwell: 0.5,
  // The light sits this far above the finger, otherwise the finger hides what it lights.
  lift: 15,
  // Fingerprint of the ending that the right word shares with its other names and its common misspellings.
  near: [211292388],
};

function renderChapter2() {
  const { finds, reach, dwell, lift, near } = CH2;
  if (!Array.isArray(state.ch2.found)) state.ch2 = { found: [] };
  const found = state.ch2.found;

  view.innerHTML = `
    <h1 class="title">Im Dunkeln</h1>
    <p class="body">Heute ist es Nacht in der Kugel.</p>
    <div class="riddle">${verseHtml([['Ich seh noch nichts, ich hör nur zu.', 'Das Licht dafür, das hältst jetzt du.']])}</div>

    ${globeShell(
      `<div class="globe__scene globe__scene--night"></div>
       <canvas class="globe__dark" id="dark"></canvas>
       <p class="globe__ask is-late" id="ask">Leg den Finger aufs Glas.</p>`,
      { ground: false },
    )}
    <div class="found-note" id="note" role="status"></div>
    <p class="stage-hint" id="hint"></p>

    <form class="answer" id="answer" hidden>
      <label class="answer__label" for="place">Wo sind wir da?</label>
      <div class="answer__row">
        <input class="field field--word" id="place" type="text" maxlength="40" autocomplete="off" enterkeyhint="done">
        <button class="btn" type="submit">Aufschreiben</button>
      </div>
      <p class="status status--short" id="status" role="status"></p>
    </form>`;

  const $ = (id) => document.getElementById(id);
  const sphere = view.querySelector('.globe__sphere');
  const canvas = $('dark');
  const ctx = canvas.getContext('2d');
  sphere.classList.add('is-draggable');

  let size = 0;
  const resize = () => {
    size = Math.round(sphere.clientWidth * Math.min(window.devicePixelRatio || 1, 2));
    canvas.width = size;
    canvas.height = size;
  };
  resize();

  // The light in 0-100 units. `lit` fades with the finger, `tx`/`ty` is where it is heading.
  const light = { x: 50, y: 50, tx: 50, ty: 50, on: false, lit: 0 };
  // The light follows the tilt of the phone once it reports one; a finger on the glass takes over.
  let tilting = false;
  let touching = false;
  let level = null;
  let over = null;
  let held = 0;
  let shown = null;
  let justFound = false;

  function paint(note = '') {
    const n = found.length;
    $('hint').textContent =
      note || (n === finds.length ? 'Alle vier gefunden.' : n ? `${n} von ${finds.length} gefunden.` : '');
    $('note').innerHTML = shown ? stanzaHtml(finds.find((f) => f.id === shown).verse) : '';
    $('answer').hidden = n === 0;
    $('ask').hidden = n > 0 || light.on;
  }

  function discover(find) {
    if (!found.includes(find.id)) {
      found.push(find.id);
      save();
      justFound = true;
    }
    shown = find.id;
    paint();
    // With a finger on the glass this waits for the release, so nothing moves under it.
    if (!touching) bringUpAnswer();
  }

  // Noel's line and the answer field sit below the globe.
  function bringUpAnswer() {
    if (!justFound) return;
    justFound = false;
    $('answer').scrollIntoView({ block: 'nearest', behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
  }

  function hole(x, y, inner, outer, strength) {
    const u = size / 100;
    const glow = ctx.createRadialGradient(x * u, y * u, inner * u, x * u, y * u, outer * u);
    glow.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x * u, y * u, outer * u, 0, Math.PI * 2);
    ctx.fill();
  }

  let raf = 0;
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const follow = Math.min(1, dt * 14);
    light.x += (light.tx - light.x) * follow;
    light.y += (light.ty - light.y) * follow;
    light.lit += ((light.on ? 1 : 0) - light.lit) * Math.min(1, dt * 8);

    // A thing counts once the light has rested on it for a moment.
    const under = light.on ? finds.find((f) => Math.hypot(f.x - light.x, f.y - light.y) <= reach) : null;
    if (under && under === over) {
      held += dt;
      if (held >= dwell && shown !== under.id) discover(under);
    } else {
      over = under || null;
      held = 0;
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#02090d';
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'destination-out';
    for (const f of finds) if (found.includes(f.id)) hole(f.x, f.y, 3, 12, 0.8);
    if (light.lit > 0.01) hole(light.x, light.y, 7, 21 + (over ? 3 * Math.min(1, held / dwell) : 0), light.lit);
    cutToGlass(ctx);

    raf = requestAnimationFrame(frame);
  }

  /* --- the light: tilting the phone, or a finger on the glass --- */

  const aim = (e) => {
    const box = sphere.getBoundingClientRect();
    const up = e.pointerType === 'mouse' ? 0 : lift;
    light.tx = clamp(((e.clientX - box.left) / box.width) * 100, 4, 96);
    light.ty = clamp(((e.clientY - box.top) / box.height) * 100 - up, 4, 96);
  };
  sphere.addEventListener('pointerdown', (e) => {
    sphere.setPointerCapture(e.pointerId);
    touching = true;
    aim(e);
    light.x = light.tx;
    light.y = light.ty;
    light.on = true;
    $('ask').hidden = true;
  });
  sphere.addEventListener('pointermove', (e) => {
    if (touching) aim(e);
  });
  const release = () => {
    if (!touching) return;
    touching = false;
    light.on = tilting;
    bringUpAnswer();
  };
  sphere.addEventListener('pointerup', release);
  sphere.addEventListener('pointercancel', release);

  function onTilt(e) {
    if (e.beta == null || e.gamma == null) return;
    // However she holds the phone when the chapter opens, there the light sits in the middle.
    if (level === null) level = clamp(e.beta, 10, 80);
    if (touching) return;
    light.tx = clamp(50 + e.gamma * 1.5, 6, 94);
    light.ty = clamp(50 + (e.beta - level) * 1.5, 6, 94);
    if (!tilting) {
      tilting = true;
      light.on = true;
      $('ask').hidden = true;
    }
  }
  whenMotion(() => window.addEventListener('deviceorientation', onTilt));

  /* --- the answer she writes herself --- */

  $('answer').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('place').value;
    const { key, close } = readAnswer(2, text, near);
    if (key) {
      state.solved[2] = key;
      freshChapter = 2;
      show(2);
      return;
    }
    $('status').textContent = !text.trim()
      ? 'Schreib erst hin, was du vermutest.'
      : close
        ? 'Ganz nah. Wie sagen wir sonst dazu?'
        : found.length < finds.length
          ? 'Noch nicht. Leuchte ruhig weiter.'
          : 'Noch nicht. Vielleicht nur vertippt?';
    $('status').scrollIntoView({ block: 'nearest' });
  });

  window.addEventListener('resize', resize);
  paint();
  raf = requestAnimationFrame(frame);

  cleanup = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('deviceorientation', onTilt);
    window.removeEventListener('resize', resize);
  };
}

// more.js adds the later chapters before the page boots.
const CHAPTERS = { 1: renderChapter1, 2: renderChapter2 };

/* ---------- boot ---------- */

document.addEventListener('DOMContentLoaded', () => {
  startSnow();
  if (location.hash === '#papa' && typeof renderPapa === 'function') renderPapa();
  else show(state.introSeen ? state.view : 'intro');
});
