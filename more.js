'use strict';

// Chapters 3 to 6, Papa's half of chapter 5 and the card for the very end.
// Loaded after app.js and shares its helpers; app.js boots the page once both are in.

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEG = Math.PI / 180;

function svgEl(name, attrs, parent) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  if (parent) parent.append(el);
  return el;
}

// Signed difference between two compass angles, in the range -180..180.
const angleDiff = (a, b) => ((a - b + 540) % 360) - 180;

/* ---------- chapter 3: the packed bag ---------- */

const CH3 = {
  // What comes out of the bag, top first: how many of it, what the caption calls it and Noel's lines.
  // The photograph of thing i is img/k3-(i + 1).
  things: [
    { n: 2, name: 'Zahnbürsten', verse: ['Zwei Bürsten: Papa eine, du.', 'Ich hab noch keinen Zahn dazu.'] },
    { n: 3, name: 'Schnuller', verse: ['Drei Schnuller. Einer wär genug,', 'doch zwei verschwinden wie im Flug.'] },
    { n: 1, name: 'Schlafsack', verse: ['Mein Schlafsack. Ohne schlaf ich nicht,', 'schon gar nicht unter fremdem Licht.'] },
    { n: 1, name: 'frischer Body', verse: ['Ein Body für den Morgen dort.', 'Nur einer. Dann sind wir schon fort.'] },
    { n: 1, name: 'Schild aus Pappe', verse: ['Das hängt man draußen an die Klinke.', 'Dann stört uns keiner, wenn ich trinke.'] },
  ],
  // What she reads once nothing is left in the bag.
  empty: ['Kein Handtuch, keine Decke drin.', 'Das liegt schon da, wo ich bald bin.'],
  maxNights: 6,
  // Fingerprints of other places to sleep that are close to the right one.
  near: [2547951045, 4018152293, 3750013803, 1007688973, 211358074, 3015412428, 980525218, 2400174356, 301186015],
  // All in shares of the globe's width. Dragging this far opens the zipper; the open bag is wiped in
  // from `wipe[0]` to `wipe[1]`. A thing is a square of `side`: its top is at `rest` in the bag and at
  // `up` when held up, and whatever is below `rim`, the front edge of the opening, stays hidden.
  zip: 54,
  wipe: [12, 90],
  side: 46,
  rest: 41,
  up: 4,
  rim: 55,
};

function renderChapter3() {
  const { things, empty, maxNights, near, zip, wipe, side, rest, up, rim } = CH3;
  if (typeof state.ch3.out !== 'number') state.ch3 = { open: false, out: 0, nights: 0 };
  const s = state.ch3;

  view.innerHTML = `
    <h1 class="title">Die Tasche</h1>
    <p class="body">Ich hab schon mal gepackt, Papa durfte tragen.</p>
    <div class="riddle">${verseHtml([['Ich hab gepackt, genau gezählt.', 'Schau nach, was drin ist und was fehlt.']])}</div>

    ${globeShell(
      `<div class="globe__scene bag" id="bag">
         <img src="img/k3-a.avif" alt="">
         <img id="bagOpen" src="img/k3-b.avif" alt="">
         <img class="bag__thing" id="thing" alt="" hidden>
       </div>
       <p class="globe__ask globe__ask--top" id="ask"></p>`,
    )}
    <div class="found-note found-note--cap" id="note" role="status"></div>
    <p class="stage-hint" id="hint"></p>
    <div class="unpacked" id="unpacked"></div>

    <form class="answer" id="answer" hidden>
      <p class="answer__label">Was weißt du jetzt?</p>
      <div class="answer__pair">
        <div>
          <span class="answer__cap" id="nightsCap">Nächte</span>
          <div class="digit glass" role="group" aria-labelledby="nightsCap">
            <button type="button" data-step="-1" aria-label="Eine Nacht weniger">−</button>
            <output id="nights"></output>
            <button type="button" data-step="1" aria-label="Eine Nacht mehr">+</button>
          </div>
        </div>
        <div>
          <label class="answer__cap" for="place">Wo schlafen wir?</label>
          <input class="field field--word" id="place" type="text" maxlength="40" autocomplete="off" enterkeyhint="done">
        </div>
      </div>
      <button class="btn" type="submit">Aufschreiben</button>
      <p class="status status--short" id="status" role="status"></p>
    </form>`;

  const $ = (id) => document.getElementById(id);
  const sphere = view.querySelector('.globe__sphere');
  const snow = startGlobeSnow(view.querySelector('.globe__snow'));
  const thing = $('thing');
  sphere.classList.add('is-draggable');

  // `zipAt` is how far the zipper is open (0-1). `shown` is the thing held up in the globe:
  // an index, 'empty' for the empty bag, or null.
  let zipAt = s.open ? 1 : 0;
  let shown = null;
  let drag = null;
  let shakes = false;

  // `s.out` counts the pulls that brought something up, plus one last reach into the empty bag.
  const left = () => Math.max(0, things.length - s.out);
  const done = () => s.out > things.length;

  // `y` is the top of the thing in shares of the globe.
  function place(y, settle) {
    thing.classList.toggle('is-settling', settle);
    thing.style.transform = `translateY(${(y / side) * 100}%)`;
    thing.style.clipPath = `inset(0 0 ${(Math.max(0, y + side - rim) / side) * 100}% 0)`;
  }

  function paint(settle = false) {
    $('bagOpen').style.setProperty('--zip', `${wipe[0] + (wipe[1] - wipe[0]) * zipAt}%`);

    // In the globe: the thing held up, or else whatever lies on top in the bag.
    const lifting = drag && drag.kind === 'lift';
    const read = typeof shown === 'number' ? things[shown] : null;
    const held = lifting ? null : read;
    const at = held ? shown : left() ? s.out : null;
    const src = at === null ? '' : `img/k3-${at + 1}.avif`;
    if (thing.getAttribute('src') !== src) {
      if (src) thing.src = src;
      else thing.removeAttribute('src');
    }
    thing.hidden = !src;
    thing.style.opacity = held ? 1 : zipAt;
    if (!lifting) place(held ? up : rest, settle);

    $('note').innerHTML =
      shown === 'empty'
        ? `<p class="found-note__what">Mehr war nicht drin</p>${stanzaHtml(empty)}`
        : read
          ? `<p class="found-note__what">${['', 'Ein', 'Zwei', 'Drei'][read.n]} ${read.name}</p>${stanzaHtml(read.verse)}`
          : '';
    // What to do next stands in the glass, where the thing held up would be.
    const ask =
      held || lifting || done()
        ? ''
        : !s.open
          ? 'Zieh den Reißverschluss auf.'
          : shakes
            ? 'Schüttel die Tasche aus.'
            : left()
              ? 'Zieh heraus, was obenauf liegt.'
              : 'Greif noch mal hinein.';
    setHint($('ask'), ask, true);
    const more = shakes ? 'Schüttel noch mal.' : 'Greif noch mal hinein.';
    setHint($('hint'), done() ? 'Die Tasche ist leer.' : held ? more : '', !done());

    // One chip per thing that is out, built only when one is added, so a tap never replaces them.
    const chips = $('unpacked');
    const out = things.slice(0, things.length - left());
    if (chips.children.length !== out.length + (done() ? 1 : 0)) {
      chips.innerHTML =
        out
          .map(
            (t, i) =>
              `<button type="button" data-i="${i}" aria-label="${t.n} ${t.name}">
                 <img src="img/k3-${i + 1}.avif" alt=""><span>${t.n}</span>
               </button>`,
          )
          .join('') +
        (done()
          ? `<button type="button" data-i="empty" aria-label="Leere Tasche">
               <i class="unpacked__bag"></i><span>0</span>
             </button>`
          : '');
    }
    for (const chip of chips.children) chip.classList.toggle('is-shown', chip.dataset.i === String(shown));
    $('answer').hidden = !done();
    $('nights').textContent = s.nights;
  }

  /* --- one finger: sideways for the zipper, upwards to pull a thing out --- */

  const units = (px) => (px / sphere.clientWidth) * 100;

  sphere.addEventListener('pointerdown', (e) => {
    if (done()) return;
    sphere.setPointerCapture(e.pointerId);
    drag = { kind: s.open ? 'lift' : 'zip', x: e.clientX, y: e.clientY, from: zipAt, by: 0 };
    if (drag.kind === 'lift') {
      paint();
      place(rest, false);
    }
  });
  sphere.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (drag.kind === 'zip') {
      zipAt = clamp(drag.from + units(e.clientX - drag.x) / zip, 0, 1);
      paint();
    } else {
      drag.by = clamp(units(drag.y - e.clientY) / (rest - up), 0, 1);
      place(rest - (rest - up) * drag.by, false);
    }
  });
  const release = () => {
    if (!drag) return;
    const { kind, by } = drag;
    drag = null;
    if (kind === 'zip') {
      if (zipAt > 0.85) {
        zipAt = 1;
        s.open = true;
        save();
      }
      paint();
      return;
    }
    if (by < 0.45) {
      paint(true);
      return;
    }
    takeOut();
  };
  sphere.addEventListener('pointerup', release);
  sphere.addEventListener('pointercancel', release);

  // Whatever lies on top comes out and is held up; the last reach finds the bag empty.
  function takeOut() {
    shown = left() ? s.out : 'empty';
    s.out += 1;
    save();
    paint(true);
    (done() ? $('answer') : $('unpacked')).scrollIntoView({
      block: 'nearest',
      behavior: REDUCED_MOTION ? 'auto' : 'smooth',
    });
  }

  /* --- or the whole phone: every shake of the open bag throws out the next thing --- */

  let stopShake = null;
  whenMotion(() => {
    shakes = true;
    paint();
    stopShake = onShake(() => {
      if (!s.open || done() || drag) return;
      snow.whirl(0.7);
      // Back into the bag first, so the next thing visibly jumps out of it.
      shown = null;
      paint();
      void thing.offsetWidth;
      takeOut();
    });
  });

  $('unpacked').addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    const i = button.dataset.i === 'empty' ? 'empty' : Number(button.dataset.i);
    shown = shown === i ? null : i;
    paint();
  });

  /* --- what she writes down --- */

  view.querySelectorAll('.digit button').forEach((button) => {
    button.addEventListener('click', () => {
      s.nights = clamp(s.nights + Number(button.dataset.step), 0, maxNights);
      $('nights').textContent = s.nights;
      $('status').textContent = '';
      save();
    });
  });

  $('answer').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('place').value;
    const { key, close } = readAnswer(3, text, near, `${s.nights}-`);
    if (key) {
      state.solved[3] = key;
      freshChapter = 3;
      show(3);
      return;
    }
    let placeFits = false;
    for (let n = 0; n <= maxNights; n++) {
      if (n !== s.nights && readAnswer(3, text, [], `${n}-`).key) placeFits = true;
    }
    $('status').textContent = !text.trim()
      ? 'Schreib erst hin, wo wir schlafen.'
      : placeFits
        ? 'Der Ort stimmt. Zähl die Nächte noch mal.'
        : close
          ? 'Ganz nah. Denk an das Schild für die Klinke.'
          : 'Noch nicht. Lies meine Zeilen noch mal.';
    $('status').scrollIntoView({ block: 'nearest' });
  });

  if (done()) shown = 'empty';
  paint();
  cleanup = () => {
    snow.stop();
    if (stopShake) stopShake();
    save();
  };
}

/* ---------- chapter 4: the telescope ---------- */

const CH4 = {
  // Seen from home: compass bearing in degrees, distance in kilometres, and how big the lights are.
  target: { bearing: 19, km: 47, size: 9 },
  towns: [
    ['Tübingen', 21, 17, 3],
    ['Reutlingen', 53, 21, 3.4],
    ['Böblingen', 5, 34, 2.4],
    ['Nagold', 316, 27, 1.4],
    ['Horb', 289, 22, 1.4],
    ['Freudenstadt', 283, 43, 1.4],
    ['Rottweil', 228, 35, 1.6],
    ['Balingen', 218, 15, 2],
    ['Albstadt', 169, 19, 2.2],
    ['Sigmaringen', 151, 37, 1.3],
    ['Münsingen', 84, 39, 1.1],
  ],
  maxKm: 60,
  // How many degrees fit across the glass.
  fov: 64,
  tolerance: { bearing: 7, km: 4 },
  // Seconds the telescope has to rest on the place before it counts as seen.
  dwell: 0.6,
  verse: [
    ['Ein Turm steht drüber, schlank und grau.', 'Wer bei uns wohnt, kennt ihn genau.'],
    ['Die Autos dort, das weiß ich schon,', 'fahrn alle mit dem S davon.'],
  ],
  // Fingerprints of common misspellings of the name.
  near: [821280647, 935271651, 935271667, 1477701635, 935940965, 821260599, 1332458019, 1321517859],
};

function renderChapter4() {
  const { target, towns, maxKm, fov, tolerance, dwell, verse, near } = CH4;
  const POINTS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
  const s = state.ch4;

  view.innerHTML = `
    <h1 class="title">Das Fernrohr</h1>
    <p class="body">Heute ist die Kugel ein Fernrohr. Nachts sieht man von zu Hause fast bis dorthin, wo wir hinfahren.</p>
    <div class="riddle">${verseHtml([['Das größte Licht ist weit, weit fort.', 'Stell scharf. Dann kennst du unsern Ort.']])}</div>

    ${globeShell(
      `<canvas class="globe__sky" id="sky"></canvas>
       <p class="globe__ask globe__ask--top is-late" id="ask">Zieh zur Seite, um dich zu drehen.</p>`,
      { ground: false },
    )}
    <p class="stage-hint stage-hint--two" id="hint"></p>

    <div class="clock glass" id="scope">
      <div class="clock__row">
        <output class="clock__time" id="reach" for="km"></output>
        <button class="chip-btn" type="button" id="compass"></button>
      </div>
      <input id="km" type="range" min="0" max="${maxKm}" step="1" value="${s.km}" aria-label="Wie weit das Fernrohr scharf stellt">
    </div>

    <div id="seen" hidden>
      <div class="found-note">${verseHtml(verse)}</div>
      <form class="answer" id="answer">
        <label class="answer__label" for="place">Wie heißt die Stadt?</label>
        <div class="answer__row">
          <input class="field field--word" id="place" type="text" maxlength="40" autocomplete="off" enterkeyhint="done">
          <button class="btn" type="submit">Aufschreiben</button>
        </div>
        <p class="status status--short" id="status" role="status"></p>
      </form>
    </div>`;

  const $ = (id) => document.getElementById(id);
  const sphere = view.querySelector('.globe__sphere');
  const canvas = $('sky');
  const ctx = canvas.getContext('2d');
  sphere.classList.add('is-draggable');

  let size = 0;
  const resize = () => {
    size = Math.round(sphere.clientWidth * Math.min(window.devicePixelRatio || 1, 2));
    canvas.width = size;
    canvas.height = size;
  };
  resize();

  // The night sky is one photograph a quarter turn wide, laid out four times and mirrored every
  // second time, so it closes without a seam. The tower is darkened once: it is seen against the night.
  const sky = new Image();
  sky.src = 'img/k4-a.jpg';
  const towerPhoto = new Image();
  towerPhoto.src = 'img/k4-b.avif';
  let tower = null;
  towerPhoto.addEventListener('load', () => {
    tower = document.createElement('canvas');
    tower.width = towerPhoto.naturalWidth;
    tower.height = towerPhoto.naturalHeight;
    const tctx = tower.getContext('2d');
    tctx.drawImage(towerPhoto, 0, 0);
    tctx.globalCompositeOperation = 'source-atop';
    tctx.fillStyle = 'rgba(3, 9, 14, 0.6)';
    tctx.fillRect(0, 0, tower.width, tower.height);
  });

  // The same numbers on every visit, so the lights never change.
  let seed = 846;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

  const places = [...towns.map(([name, bearing, km, big]) => ({ name, bearing, km, big })), { ...target, big: target.size, goal: true }];
  for (const p of places) {
    p.dots = Array.from({ length: Math.round(p.big * 20) }, () => ({
      b: (rand() + rand() - 1) * (1.6 + p.big * 1.1),
      down: rand(),
      r: 0.5 + rand() * 0.7,
      a: 0.35 + rand() * 0.5,
      warm: rand(),
      phase: rand() * 6,
    }));
  }

  // The line where land meets sky in the photograph, as a share of the height.
  const HORIZON = 0.6;
  const ridge = () => HORIZON;

  let heading = s.heading;
  let targetHeading = heading;
  let mode = 'drag';
  let held = 0;
  let last = performance.now();
  let raf = 0;
  let hintText = null;
  let shownKm = null;
  let touching = false;
  let justSeen = false;

  const off = (b) => angleDiff(b, heading);
  const xOf = (b) => size / 2 + (off(b) / fov) * size;

  function draw(now, km) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, size, size);

    if (sky.complete && sky.naturalWidth) {
      const tile = (90 / fov) * size;
      for (let k = Math.floor((heading - fov / 2) / 90); k <= Math.floor((heading + fov / 2) / 90); k++) {
        const x = size / 2 + ((k * 90 - heading) / fov) * size;
        ctx.save();
        if (k % 2) {
          ctx.translate(x + tile, 0);
          ctx.scale(-1, 1);
        } else {
          ctx.translate(x, 0);
        }
        ctx.drawImage(sky, 0, 0, tile + 1, size);
        ctx.restore();
      }
    } else {
      ctx.fillStyle = '#050c14';
      ctx.fillRect(0, 0, size, size);
    }

    // Glow in the sky above every place, the bigger the place the wider.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, size, HORIZON * size);
    ctx.clip();
    for (const p of places) {
      if (Math.abs(off(p.bearing)) > fov / 2 + 30) continue;
      const x = xOf(p.bearing);
      const y = ridge(p.bearing) * size;
      const reach = p.big * 0.034 * size;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, reach);
      glow.addColorStop(0, `rgba(245, 196, 130, ${Math.min(0.5, 0.05 * p.big)})`);
      glow.addColorStop(1, 'rgba(245, 196, 130, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - reach, y - reach, reach * 2, reach * 2);
    }

    ctx.restore();

    // What stands above the place we are going to, visible once the telescope is sharp on it.
    const sharp = clamp(1 - Math.abs(km - target.km) / 5, 0, 1);
    if (sharp > 0 && Math.abs(off(target.bearing)) < fov / 2 + 12) {
      const x = xOf(target.bearing);
      const y = ridge(target.bearing) * size;
      const u = size / 100;
      // The photograph is 2:3; the tip of the mast is in the middle, just below the top edge.
      const h = 0.36 * size;
      const w = (h * 2) / 3;
      const tx = x - 13 * u;
      const top = y + 0.03 * size - h;
      if (tower) {
        ctx.globalAlpha = sharp;
        ctx.drawImage(tower, tx - w / 2, top, w, h);
      }
      const blink = REDUCED_MOTION ? 1 : 0.55 + 0.45 * Math.sin(now / 420);
      ctx.globalAlpha = sharp * blink;
      ctx.fillStyle = '#e2535f';
      ctx.beginPath();
      ctx.arc(tx, top + 0.032 * h, 0.5 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // The lights: points when the telescope is sharp on their distance, soft discs when it is not.
    ctx.globalCompositeOperation = 'lighter';
    for (const p of places) {
      if (Math.abs(off(p.bearing)) > fov / 2 + p.big * 2.4) continue;
      const blur = Math.min(0.022 * size, Math.abs(p.km - km) * 0.0007 * size);
      const drop = (0.012 + 0.075 * (1 - p.km / maxKm)) * size;
      for (const d of p.dots) {
        const b = p.bearing + d.b;
        const r0 = (d.r * size) / 640;
        const r = r0 + blur;
        const twinkle = REDUCED_MOTION ? 1 : 0.85 + 0.15 * Math.sin(now / 600 + d.phase);
        ctx.globalAlpha = d.a * twinkle * Math.max(0.05, (r0 / r) ** 1.7);
        ctx.fillStyle = d.warm > 0.25 ? '#f5cf8b' : '#e8f0f2';
        ctx.beginPath();
        ctx.arc(xOf(b), ridge(b) * size + drop + d.down * (0.012 + p.big * 0.004) * size, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    // The scale of the telescope: where you are looking.
    ctx.fillStyle = 'rgba(243, 248, 247, 0.5)';
    ctx.strokeStyle = 'rgba(243, 248, 247, 0.3)';
    ctx.lineWidth = Math.max(1, size / 400);
    ctx.font = `400 ${Math.round(size * 0.036)}px 'DM Sans', system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.beginPath();
    for (let b = 0; b < 360; b += 15) {
      if (Math.abs(off(b)) > fov / 2) continue;
      const x = xOf(b);
      ctx.moveTo(x, 0.775 * size);
      ctx.lineTo(x, (b % 45 ? 0.79 : 0.8) * size);
      if (b % 45 === 0) ctx.fillText(POINTS[b / 45], x, 0.85 * size);
    }
    ctx.moveTo(size / 2, 0.69 * size);
    ctx.lineTo(size / 2, 0.76 * size);
    ctx.stroke();
    cutToGlass(ctx);
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    heading = (heading + angleDiff(targetHeading, heading) * Math.min(1, dt * 9) + 360) % 360;
    const km = Number($('km').value);
    draw(now, km);

    // Of the places in the middle of the glass, the one the telescope is sharpest on.
    let seen = null;
    for (const p of places) {
      if (Math.abs(off(p.bearing)) > tolerance.bearing) continue;
      if (!seen || Math.abs(p.km - km) < Math.abs(seen.km - km)) seen = p;
    }
    const sharp = seen && Math.abs(seen.km - km) <= tolerance.km;
    const onTarget = sharp && seen.goal;
    held = onTarget ? held + dt : 0;
    if (held >= dwell && !s.seen) {
      s.seen = true;
      justSeen = true;
      save();
      $('seen').hidden = false;
    }
    if (justSeen && !touching) {
      justSeen = false;
      $('answer').scrollIntoView({ block: 'nearest', behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
    }

    const next = onTarget
      ? 'Da ist es: das größte Licht, und das weiteste.'
      : sharp
        ? `${seen.name}. Das ist es noch nicht.`
        : seen
          ? 'Da leuchtet etwas.'
          : '';
    if (next !== hintText) {
      hintText = next;
      $('hint').textContent = next;
    }
    if (km !== shownKm) {
      shownKm = km;
      $('reach').innerHTML = `${km}<small>km weit scharf</small>`;
    }

    raf = requestAnimationFrame(frame);
  }

  /* --- turning: with the phone in the hand once it has a compass, else with a finger --- */

  let compassSeen = false;

  function onOrientation(e) {
    let value = null;
    if (typeof e.webkitCompassHeading === 'number') value = e.webkitCompassHeading;
    else if (e.absolute && e.alpha != null) value = 360 - e.alpha;
    if (value == null) return;
    targetHeading = (value + 360) % 360;
    if (mode !== 'sensor') {
      mode = 'sensor';
      compassSeen = true;
      $('ask').hidden = true;
      renderMode();
    }
  }

  // The way back to the finger shows up only on a phone that has turned the sky itself.
  function renderMode() {
    $('compass').hidden = !compassSeen;
    $('compass').textContent = mode === 'sensor' ? 'Mit dem Finger drehen' : 'Selbst drehen';
  }

  function stopCompass() {
    window.removeEventListener('deviceorientation', onOrientation);
    window.removeEventListener('deviceorientationabsolute', onOrientation);
    mode = 'drag';
  }

  function startCompass() {
    window.addEventListener('deviceorientation', onOrientation);
    window.addEventListener('deviceorientationabsolute', onOrientation);
  }

  $('compass').addEventListener('click', () => {
    if (mode === 'sensor') stopCompass();
    else startCompass();
    renderMode();
  });
  whenMotion(startCompass);

  let dragging = false;
  let lastX = 0;
  let turned = false;
  sphere.addEventListener('pointerdown', (e) => {
    if (mode === 'sensor') return;
    dragging = true;
    touching = true;
    lastX = e.clientX;
    sphere.setPointerCapture(e.pointerId);
    $('ask').hidden = true;
  });
  sphere.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    // Dragging the land to the right means turning to the left, twice as fast as the finger.
    targetHeading = (targetHeading - (e.clientX - lastX) * ((2 * fov) / sphere.clientWidth) + 360) % 360;
    lastX = e.clientX;
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    touching = false;
    // The regulator sits below the glass; bring it up after the first turn.
    if (!turned) {
      turned = true;
      $('scope').scrollIntoView({ block: 'nearest', behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
    }
  };
  sphere.addEventListener('pointerup', release);
  sphere.addEventListener('pointercancel', release);

  const slider = $('km');
  slider.addEventListener('pointerdown', () => {
    touching = true;
  });
  slider.addEventListener('input', () => {
    s.km = Number(slider.value);
  });
  const letGo = () => {
    touching = false;
  };
  slider.addEventListener('pointerup', letGo);
  slider.addEventListener('pointercancel', letGo);
  slider.addEventListener('change', letGo);

  /* --- the name she writes herself --- */

  $('answer').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('place').value;
    const { key, close } = readAnswer(4, text, near);
    if (key) {
      state.solved[4] = key;
      freshChapter = 4;
      show(4);
      return;
    }
    $('status').textContent = !text.trim()
      ? 'Schreib erst hin, was du vermutest.'
      : close
        ? 'Fast. Schau noch mal auf die Buchstaben.'
        : 'Noch nicht. Sie liegt hinter Tübingen.';
    $('status').scrollIntoView({ block: 'nearest' });
  });

  $('seen').hidden = !s.seen;
  renderMode();
  window.addEventListener('resize', resize);
  raf = requestAnimationFrame(frame);

  cleanup = () => {
    cancelAnimationFrame(raf);
    stopCompass();
    window.removeEventListener('resize', resize);
    s.heading = Math.round(targetHeading);
    save();
  };
}

/* ---------- chapter 5: the note torn in two ---------- */

const CH5 = {
  // Noel's note, torn down the middle: her half of each line, then Papa's.
  note: [
    [
      ['Drei folgten einst', 'dem hellen Stern'],
      ['zum Kind im Stroh.', 'Das hör ich gern.'],
    ],
    [
      ['Nimm einen nur,', 'das reicht mir schon:'],
      ['Im Schach ist er', 'die Hauptperson.'],
    ],
    [
      ['Das zweite Wort', 'ist lang und breit,'],
      ['und Haus an Haus', 'steht ihm zur Seit.'],
    ],
    [
      ['Zwei Wörter sind’s,', 'zusammen eins:'],
      ['Mein Ziel für morgen.', 'Und auch deins.'],
    ],
  ],
  // Width of the torn edge in pixels.
  tear: 14,
  // Fingerprints: the first word alone, the second word alone, and both with a slip in the ending.
  first: [3051764132, 222644065],
  second: [3404687220, 3356935431],
  near: [3552763185, 3930748756, 1277073282, 865680519],
};

// One half of the note: 0 is hers, 1 is Papa's. Both share one tear, so the edges fit when the phones touch.
function halfNote(side) {
  const { note, tear } = CH5;
  let seed = 846;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const steps = 64;
  let depth = tear / 2;
  const edge = Array.from({ length: steps + 1 }, (_, i) => {
    depth = clamp(depth + (rand() - 0.5) * 7, 0, tear);
    return [((i / steps) * 100).toFixed(2), depth.toFixed(1)];
  });
  const shape =
    side === 0
      ? ['0 0', ...edge.map(([y, d]) => `calc(100% - ${d}px) ${y}%`), '0 100%']
      : ['100% 0', '100% 100%', ...edge.reverse().map(([y, d]) => `${(tear - d).toFixed(1)}px ${y}%`)];
  const stanzas = note
    .map((stanza) => `<p>${stanza.map((line) => `<span>${esc(line[side])}</span>`).join('')}</p>`)
    .join('');
  return `
    <div class="half half--${side === 0 ? 'left' : 'right'}">
      <div class="half__paper" style="clip-path: polygon(${shape.join(', ')})">${stanzas}</div>
    </div>`;
}

function renderChapter5() {
  const { first, second, near } = CH5;

  view.innerHTML = `
    <div class="half-intro">
      <h1 class="title">Der halbe Zettel</h1>
      <p class="body">Heute lag ein Zettel in der Kugel, mittendurch gerissen. Die andere Hälfte hat Papa.</p>
    </div>
    ${halfNote(0)}

    <form class="answer" id="answer">
      <label class="answer__label" for="place">Wie heißt mein Ziel für morgen?</label>
      <div class="answer__row">
        <input class="field field--word" id="place" type="text" maxlength="40" autocomplete="off" enterkeyhint="done">
        <button class="btn" type="submit">Aufschreiben</button>
      </div>
      <p class="status status--short" id="status" role="status"></p>
    </form>`;

  const $ = (id) => document.getElementById(id);

  $('answer').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('place').value;
    // A doubled s where the two words meet is the usual slip and still counts.
    const key = readAnswer(5, text).key || readAnswer(5, lettersOnly(text).replace('GSS', 'GS')).key;
    if (key) {
      state.solved[5] = key;
      freshChapter = 5;
      show(5);
      return;
    }
    $('status').textContent = !text.trim()
      ? 'Schreib erst hin, was ihr vermutet.'
      : readAnswer(5, text, near).close
        ? 'Fast. Schau noch mal auf die Buchstaben.'
        : readAnswer(5, text, first).close
          ? 'Der Anfang stimmt. Und das zweite Wort?'
          : readAnswer(5, text, second).close
            ? 'Das Ende stimmt. Und was steht davor?'
            : 'Noch nicht. Lest den Zettel noch mal zusammen.';
    $('status').scrollIntoView({ block: 'nearest' });
  });
}

// Papa opens the same address with "#papa" on his own phone.
function renderPapa() {
  tabs.hidden = true;
  setBarTitle('Papas Hälfte');
  view.innerHTML = `
    <div class="half-intro">
      <h1 class="title">Deine Hälfte</h1>
      <p class="body">Papa, das ist die andere Hälfte von meinem Zettel.</p>
    </div>
    ${halfNote(1)}
    <p class="stage-hint">Vorsagen gilt nicht. Dein Noel</p>`;
}

/* ---------- chapter 6: warm and cold ---------- */

const CH6 = {
  // Metres. Beyond `far` the globe is as cold as it gets, and within `near` she has arrived.
  far: 1500,
  near: 30,
  // A position counts if the phone claims to know it this well, or to a fifth of the way still to go.
  trust: 35,
  // She has to have moved this far before the globe says whether it got warmer or colder.
  stride: 12,
  // From how warm (0-1) the globe uses which word.
  words: [
    [0.97, 'Heiß'],
    [0.84, 'Sehr warm'],
    [0.68, 'Warm'],
    [0.5, 'Lauwarm'],
    [0.32, 'Kühl'],
    [0.14, 'Kalt'],
    [0, 'Eiskalt'],
  ],
  // The glow in the glass, from cold to hot.
  colours: [
    [0, [92, 150, 214]],
    [0.45, [156, 172, 196]],
    [0.7, [233, 176, 110]],
    [1, [240, 122, 62]],
  ],
  verse: [
    ['Heut zeig ich nichts und sag kein Wort.', 'Die Kugel kennt den letzten Ort.'],
    ['Wird’s kalt im Glas, dann kehr schnell um.', 'Wird’s warm, dann lauf. Ich weiß, warum.'],
  ],
};

// Metres between two points on the ground, each [latitude, longitude].
function metresBetween([lat1, lon1], [lat2, lon2]) {
  const dLat = (lat2 - lat1) * DEG;
  const dLon = (lon2 - lon1) * DEG;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

function renderChapter6() {
  // Where the walk ends is sealed with the chapter before, so it is not in this file.
  const before = state.solved[5] ? unseal(5, state.solved[5]) : null;
  if (!before || !before.walk) {
    return renderSnowedIn('Eins nach dem anderen', 'Dieses Kapitel öffnet sich, wenn das davor gelöst ist.');
  }
  if (!Array.isArray(state.ch6.digits)) state.ch6 = { digits: [0, 0] };
  const s = state.ch6;
  const { far, near, trust, stride, words, colours, verse } = CH6;
  // "#probe" on the game master's device: the walk ends 80 metres north of where it starts.
  const rehearsal = preview && location.hash === '#probe';
  let goal = rehearsal ? null : before.walk.at;

  view.innerHTML = `
    <h1 class="title">Elf Wochen</h1>
    <p class="body">Heute werde ich elf Wochen alt, um 08:46 Uhr, pünktlich wie immer.</p>
    <div class="riddle">${verseHtml(verse)}</div>

    <div class="walk" id="walk">
      <button class="btn" type="button" id="go">Losgehen</button>
      <p class="warm-word" id="word" role="status"></p>
      <p class="stage-hint" id="hint"></p>
      <button class="btn" type="button" id="here" hidden>Was ist hier?</button>
    </div>
    ${globeShell('<div class="globe__scene warmth" id="warmth"></div>', { label: 'Schneekugel schütteln' })}
    <button class="link is-late" type="button" id="giveUp" style="animation-delay: 30s" hidden>Die Kugel findet uns nicht</button>
    <p class="status status--short" id="probe" role="status"></p>

    <div class="next" id="entry" hidden>
      <p class="body" id="lost"></p>
      <div class="plate">
        <img src="img/s6.avif" alt="">
        <output class="plate__no" id="plateNo" aria-label="Hausnummer"></output>
      </div>
      <div class="digits">
        ${[0, 1]
          .map(
            (i) => `
          <div class="digit glass">
            <button type="button" data-i="${i}" data-step="-1" aria-label="Ziffer ${i + 1} verringern">−</button>
            <button type="button" data-i="${i}" data-step="1" aria-label="Ziffer ${i + 1} erhöhen">+</button>
          </div>`,
          )
          .join('')}
      </div>
      <p class="status status--short" id="status" role="status"></p>
      <button class="btn" type="button" id="set">Hausnummer festlegen</button>
      <button class="link" type="button" id="again">Noch mal mit der Kugel versuchen</button>
    </div>`;

  const $ = (id) => document.getElementById(id);
  const sphere = view.querySelector('.globe__sphere');
  const snow = startGlobeSnow(view.querySelector('.globe__snow'));

  const solve = (key) => {
    state.solved[6] = key;
    freshChapter = 6;
    show(6);
  };

  /* --- the glass: its glow and one word say how close she is --- */

  const colourAt = (w) => {
    let i = 1;
    while (i < colours.length - 1 && w > colours[i][0]) i++;
    const [w0, c0] = colours[i - 1];
    const [w1, c1] = colours[i];
    const k = clamp((w - w0) / (w1 - w0), 0, 1);
    return c0.map((v, j) => Math.round(v + (c1[j] - v) * k)).join(', ');
  };
  // Half way there is felt long before half the distance is walked, so warmth follows the logarithm.
  const warmthOf = (metres) => clamp(1 - Math.log(Math.max(metres, near) / near) / Math.log(far / near), 0, 1);

  let watch = null;
  let lock = null;
  let lastFix = 0;
  let arrived = false;
  let near2 = 0;
  // The distance at which the globe last said "warmer" or "colder".
  let mark = null;

  function showWarmth(warmth, trend) {
    const glass = $('warmth');
    glass.style.setProperty('--glow', colourAt(warmth));
    glass.style.setProperty('--strength', (0.3 + warmth * 0.6).toFixed(2));
    glass.classList.add('is-on');
    $('word').textContent = words.find(([from]) => warmth >= from)[1];
    if (trend !== undefined) $('hint').textContent = trend;
  }

  function onPosition(position) {
    const { latitude, longitude, accuracy } = position.coords;
    lastFix = Date.now();
    const here = [latitude, longitude];
    if (!goal) goal = [latitude + 80 / 111320, longitude];
    const metres = metresBetween(here, goal);
    if (rehearsal) $('probe').textContent = `Probe: ${Math.round(metres)} m, auf ${Math.round(accuracy)} m genau`;
    if (arrived) return;

    // Too vague to tell her anything new: the glass keeps what it showed.
    if (accuracy > Math.max(trust, metres / 5)) return;
    $('giveUp').hidden = true;
    let trend;
    if (mark === null) {
      mark = metres;
      trend = '';
    } else if (Math.abs(metres - mark) >= stride) {
      trend = metres < mark ? 'Wärmer.' : 'Kälter.';
      mark = metres;
      snow.whirl(0.5);
    }
    showWarmth(warmthOf(metres), trend);

    // Two positions in a row inside the circle, so one stray reading does not end the walk.
    near2 = metres <= near ? near2 + 1 : 0;
    if (near2 >= 2) arrive();
  }

  function arrive() {
    arrived = true;
    showWarmth(1, 'Bleib stehen.');
    snow.whirl(1.2);
    $('here').hidden = false;
    if (navigator.vibrate) navigator.vibrate(200);
  }

  // Without a position Papa plays the globe, and she sets the number she reads on the house.
  function withoutPosition() {
    stop();
    $('go').hidden = true;
    $('giveUp').hidden = true;
    $('warmth').classList.remove('is-on');
    $('word').textContent = '';
    $('hint').textContent = '';
    $('lost').textContent = 'Die Kugel findet uns hier nicht. Dann ist Papa heute die Kugel: Er sagt warm oder kalt, und am Ziel stellst du die Nummer ein, die am Haus steht.';
    $('entry').hidden = false;
  }

  function stop() {
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    watch = null;
    if (lock) lock.release().catch(() => {});
    lock = null;
  }

  async function start() {
    if (!('geolocation' in navigator) || !window.isSecureContext) return withoutPosition();
    $('go').hidden = true;
    $('entry').hidden = true;
    $('giveUp').hidden = false;
    $('hint').textContent = 'Die Kugel sucht uns noch.';
    mark = null;
    stop();
    // From here on the word and the whole globe belong on one screen.
    $('walk').scrollIntoView({ block: 'start', behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
    watch = navigator.geolocation.watchPosition(
      onPosition,
      (error) => {
        // Only a refusal ends it; a moment without signal passes.
        if (error.code === error.PERMISSION_DENIED) withoutPosition();
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
    // The walk needs the screen on; where the phone cannot promise that, she taps it awake.
    try {
      if (navigator.wakeLock) lock = await navigator.wakeLock.request('screen');
    } catch {
      lock = null;
    }
  }

  $('go').addEventListener('click', start);
  $('again').addEventListener('click', start);
  $('giveUp').addEventListener('click', withoutPosition);
  $('here').addEventListener('click', () => {
    if (rehearsal) {
      $('probe').textContent = 'Probe: Hier käme die Auflösung.';
      return;
    }
    solve(before.walk.key);
  });

  // Safari stops reporting while the page is in the background; pick the walk up again afterwards.
  const onVisible = () => {
    if (document.visibilityState === 'visible' && watch !== null && !arrived) start();
  };
  document.addEventListener('visibilitychange', onVisible);

  const shake = () => snow.whirl(1);
  sphere.addEventListener('click', shake);
  let stopShake = null;
  whenMotion(() => {
    stopShake = onShake(shake);
  });

  /* --- the number she sets herself when there is no position --- */

  const paintPlate = () => {
    $('plateNo').textContent = s.digits.join('');
  };
  view.querySelectorAll('.digit button').forEach((button) => {
    button.addEventListener('click', () => {
      const i = Number(button.dataset.i);
      s.digits[i] = (s.digits[i] + Number(button.dataset.step) + 10) % 10;
      save();
      $('status').textContent = '';
      paintPlate();
    });
  });
  $('set').addEventListener('click', () => {
    const key = s.digits.join('');
    if (unseal(6, key)) return solve(key);
    $('status').textContent = 'Die Nummer passt noch nicht.';
  });
  paintPlate();

  cleanup = () => {
    stop();
    snow.stop();
    if (stopShake) stopShake();
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/* ---------- the card for afterwards ---------- */

function renderCard() {
  const card = state.card ? unseal('card', state.card) : null;
  if (card) {
    view.innerHTML = `
      <article class="letter glass">
        ${card.lines.map((line, i) => `<p style="--i:${i}">${esc(line)}</p>`).join('')}
        <p class="sign" style="--i:${card.lines.length}">${esc(card.sign)}</p>
      </article>
      <button class="link" type="button" id="back">Zur Schneekugel</button>`;
    document.getElementById('back').addEventListener('click', () => show('globe'));
    return;
  }

  view.innerHTML = `
    <h1 class="title">Eine Karte für dich</h1>
    <p class="body">Papa und ich haben noch eine Karte in die Kugel gelegt. Den Code dafür hat Papa.</p>
    <form id="cardForm">
      <input class="field" id="code" inputmode="numeric" autocomplete="off" aria-label="Code" placeholder="Code">
      <p class="status status--short" id="status" role="status"></p>
      <button class="btn" type="submit">Karte öffnen</button>
    </form>
    <button class="link" type="button" id="back">Zur Schneekugel</button>`;

  document.getElementById('back').addEventListener('click', () => show('globe'));
  document.getElementById('cardForm').addEventListener('submit', (e) => {
    e.preventDefault();
    // The code is four digits; a colon or a missing leading zero is forgiven.
    const code = document.getElementById('code').value.replace(/\D/g, '').padStart(4, '0');
    if (unseal('card', code)) {
      state.card = code;
      show('card');
      return;
    }
    document.getElementById('status').textContent = 'Der Code passt nicht.';
  });
}

Object.assign(CHAPTERS, { 3: renderChapter3, 4: renderChapter4, 5: renderChapter5, 6: renderChapter6 });
