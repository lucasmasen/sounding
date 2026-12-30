// Sounding: a one-thumb drop into the deep sea. Hold to brake, let go to fall.
// One file, no libraries. The rules at the top are pure, so node can test them (tests/rules.test.js);
// everything from "the page" down needs a browser (tests/page.test.js runs it against a stand-in for one).
(function (root) {
  'use strict';

  // ---------- the rules ----------
  const R = {
    bell: 1.1,        // m: half the diving bell's width and height
    band: 2.4,        // m: how deep a row of animals is drawn, top to bottom
    hit: 1.5,         // m: how deep the part of it that ends a drop is. Less than is drawn, and
    trim: 0.35,       // m: this much of each animal's nose and tail does not count: a drop that ends shows a touch
    first: 22,        // m: how far down the first row is
    air: 10,          // s: the air the bell starts with, and the most it holds
    grav: 46,         // m/s2: how fast the bell picks up speed when let go
    brake: 110,       // m/s2: how fast it stops when held
    deep: 700,        // m: the depth at which the game is as hard as it gets
    gain: [1.3, 0.55, 0.85, 0.2],      // s of air for a row passed: a clean drop at the surface and in the deep, then one with braking
    step: 1 / 120,    // s: the rules move in steps this long, whatever the screen's frame rate
  };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, u) => a + (b - a) * u;
  const mod = (x, m) => ((x % m) + m) % m;
  // (a small seeded dice: the same seed gives the same sea)
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const hard = (depth) => clamp(depth / R.deep, 0, 1);            // 0 at the surface to 1 at R.deep and below
  const vmax = (depth) => lerp(20, 36, hard(depth));             // m/s: the bell's top speed
  // The ocean's own names for these depths. What swims across is something that really lives there; how big and
  // how fast it is drawn is the game's, not the animal's.
  const ZONES = [
    { from: 0, name: 'Sunlight zone', kinds: [['blue shark', 'fish'], ['sea lion', 'fish']] },
    { from: 200, name: 'Twilight zone', kinds: [['Humboldt squid', 'squid'], ['siphonophore', 'chain'], ['giant squid', 'squid']] },
    { from: 1000, name: 'Midnight zone', kinds: [['sperm whale', 'whale'], ['sleeper shark', 'fish']] },
  ];
  const zoneAt = (depth) => { let z = 0; for (let k = 0; k < ZONES.length; k++) if (depth >= ZONES[k].from) z = k; return z; };
  const zoneOf = (depth) => ZONES[zoneAt(depth)].name;
  // how far down row i is: the rows come closer together the deeper they are
  const _depths = [R.first];
  function rowDepth(i) { while (_depths.length <= i) { const k = _depths.length - 1; _depths.push(_depths[k] + Math.max(13, 22 - 0.2 * k)); } return _depths[i]; }
  // how many metres of a row are shut by each animal: the part of it that counts, and the bell's own width
  const shutOf = (row) => row.len - 2 * R.trim + 2 * R.bell;
  // how far the bell's middle may be from a row's middle, up or down, and still be touched by it
  const reach = () => R.hit / 2 + R.bell;
  // Row i of the sea with this seed: animals of one kind, evenly spaced, all swimming one way at one speed. The
  // way through is open for `open` seconds at a time, then shut while one of them is under the bell.
  function rowAt(i, seed) {
    const depth = rowDepth(i), h = hard(depth), r = rng(((seed >>> 0) * 9973 + i * 7919 + 1) >>> 0), z = zoneAt(depth);
    r();
    const kinds = ZONES[z].kinds, kind = kinds[Math.floor(r() * kinds.length)];
    const speed = lerp(7, 15, h) * lerp(0.8, 1.2, r());
    const open = i === 0 ? 2 : lerp(1.2, 0.62, h) * lerp(0.88, 1.15, r());
    const len = (kind[1] === 'whale' ? 9 : kind[1] === 'chain' ? 7 : 4.5) * lerp(0.85, 1.3, r());
    const dir = r() < 0.5 ? -1 : 1, row = { i, depth, zone: z, name: kind[0], shape: kind[1], speed, dir, len, open, period: 0, phase: 0 };
    row.period = shutOf(row) + speed * open; row.phase = r() * row.period;
    // The first row is a gift: its way through opens 1.1 s into the drop and stays open for two seconds, so a
    // first touch that lets go at once falls straight through it (the bell gets there about 1.2 s in).
    if (i === 0) row.phase = mod(dir > 0 ? R.bell - R.trim + row.period / 2 - 1.1 * speed : 1.1 * speed + row.period / 2 - len + R.trim - R.bell, row.period);
    return row;
  }
  // where the animals of a row are at time t: each one is drawn from x to x + len, for every x = rowX(row, t) + k * period
  const rowX = (row, t) => mod(row.phase + row.dir * row.speed * t, row.period) - row.period / 2;
  // is one of them under the bell (which hangs at x = 0)? R.trim of its nose and of its tail do not count.
  const blocked = (row, t) => mod(rowX(row, t) + row.len - R.trim + R.bell, row.period) < shutOf(row);

  // (braked: has the brake been used since the last row? A row reached without it is a "clean drop": more air)
  const start = (seed) => ({ seed: seed >>> 0, t: 0, d: 0, v: 0, air: R.air, n: 0, streak: 0, braked: false, alive: true, cause: '', hit: null, last: '' });
  // One step of the rules. `held`: is the thumb down? `rows(i)` gives row i. Changes s and returns it.
  function step(s, held, dt, rows) {
    if (!s.alive) return s;
    const top = vmax(s.d);
    if (held && s.d > 0) s.braked = true;      // (the touch that starts a drop, still at the surface, is not braking)
    s.v = held ? Math.max(0, s.v - R.brake * dt) : Math.min(top, s.v + R.grav * dt);
    s.d += s.v * dt; s.t += dt; s.air -= dt;
    const row = rows(s.n);
    if (Math.abs(s.d - row.depth) < reach() && blocked(row, s.t)) { s.alive = false; s.cause = 'hit'; s.hit = row; return s; }
    if (s.d - row.depth >= reach()) {
      const clean = !s.braked, h = hard(row.depth);
      s.streak = clean ? s.streak + 1 : 0;
      s.air = Math.min(R.air, s.air + (clean ? lerp(R.gain[0], R.gain[1], h) : lerp(R.gain[2], R.gain[3], h)));
      s.last = clean ? 'clean' : 'slow'; s.n++; s.braked = false;
    }
    if (s.air <= 0) { s.air = 0; s.alive = false; s.cause = 'air'; }
    return s;
  }
  const score = (s) => Math.floor(s.d);

  const API = { R, ZONES, rng, hard, vmax, zoneAt, zoneOf, rowDepth, rowAt, rowX, shutOf, reach, blocked, start, step, score };
  if (typeof document === 'undefined') { if (typeof module !== 'undefined') module.exports = API; return; }

  // ---------- the page ----------
  const cv = document.getElementById('sea'), g = cv.getContext('2d', { alpha: false });
  const $ = (id) => document.getElementById(id);
  const ask = (q) => typeof matchMedia === 'function' && matchMedia(q).matches;
  const calm = ask('(prefers-reduced-motion: reduce)'), mouse = ask('(hover: hover) and (pointer: fine)');
  const AT = 0.3, LOCK = 700;      // how far down the window the bell hangs; ms after a drop ends before a touch starts the next
  let W = 0, H = 0, px = 1, VIEW = 46;      // the canvas in its own pixels; pixels to the metre; metres of sea the window shows, top to bottom
  // (never more than about 1.3 million pixels, whatever the screen: a weak phone or laptop draws it as easily.
  // A phone on its side shows fewer metres, so nothing is too small to see.)
  function size() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1.3e6 / (w * h)));
    VIEW = h < 520 ? 34 : 46; cv.width = W = Math.round(w * ratio); cv.height = H = Math.round(h * ratio); px = H / VIEW;
  }
  addEventListener('resize', size); size();

  let best = 0; try { best = Math.max(0, Math.floor(Number(localStorage.getItem('sounding.best')) || 0)); } catch (e) { best = 0; }
  const newSeed = () => (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
  let mode = 'ready', s = start(newSeed()), held = false, acc = 0, last = performance.now(), over = 0, shake = 0, seen = 0, pops = [], muted = false, warned = 9, asked = null;
  const cache = new Map(), downs = new Set();
  const row = (i) => { let r = cache.get(i); if (!r) { r = rowAt(i, s.seed); cache.set(i, r); } return r; };
  if (mouse) { $('how').textContent = 'Hold the mouse button or Space to brake. Let go to drop.'; $('start').textContent = 'Click, or press Space, to start'; }

  // sound: a few soft tones, made here; nothing is downloaded
  let ac = null;
  // (made at the first touch, which browsers ask for, and not in the middle of a drop, where making it cost a frame)
  function wake() { if (muted) return; try { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) { ac = null; } }
  function tone(freq, secs, kind, loud) {
    if (muted || !ac) return;
    try {
      const o = ac.createOscillator(), a = ac.createGain(), t = ac.currentTime;
      o.type = kind; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.6), t + secs);
      a.gain.setValueAtTime(loud, t); a.gain.exponentialRampToValueAtTime(0.0001, t + secs);
      o.connect(a); a.connect(ac.destination); o.start(t); o.stop(t + secs + 0.02);
    } catch (e) { /* no sound on this device: the game plays without it */ }
  }

  function begin() {
    if (mode === 'over') { cache.clear(); s = start(newSeed()); }      // (the first drop is into the sea already on the screen)
    mode = 'play'; acc = 0; seen = 0; pops = []; shake = 0; warned = 9;
    document.body.className = 'play';
  }
  function end() {
    mode = 'over'; over = performance.now(); held = false; downs.clear(); asked = null; shake = calm ? 0 : 0.35;
    const d = score(s), record = d > best;
    if (record) { best = d; try { localStorage.setItem('sounding.best', String(best)); } catch (e) { /* private window: the best is kept for this visit only */ } }
    $('why').textContent = s.cause === 'hit' ? `Met a ${s.hit.name} at ${d} m.` : `Out of air at ${d} m.`;
    $('best').textContent = record ? 'A new best.' : `Best ${best} m`;
    $('again').textContent = mouse ? 'Click, or press Space, to drop again' : 'Tap to drop again';
    document.body.className = 'over';
    tone(s.cause === 'hit' ? 110 : 180, 0.5, 'triangle', 0.16);
  }
  // The one control. Every finger and key that is down is remembered by name, and the brake is on while any of
  // them is: a second finger coming up does not let go of it.
  function touch(id, on) {
    if (on) wake();
    if (on && mode !== 'play') { if (mode === 'over' && performance.now() - over < LOCK) return; begin(); }
    if (on) downs.add(id); else downs.delete(id);
    if (mode === 'play') held = downs.size > 0;
  }
  const game = { press: (down) => touch('script', down), get state() { return s; }, get mode() { return mode; }, get held() { return held; }, row };

  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) { /* not capturable */ } touch('p' + e.pointerId, true); });
  for (const up of ['pointerup', 'pointercancel']) cv.addEventListener(up, (e) => { e.preventDefault(); touch('p' + e.pointerId, false); });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('blur', () => { downs.clear(); held = false; });
  const KEYS = [' ', 'Enter', 'ArrowDown'];
  // (Space and Enter on the sound button work the button; every key coming up is heard, so no brake is left on)
  addEventListener('keydown', (e) => { if (!KEYS.includes(e.key) || (e.target === $('mute') && e.key !== 'ArrowDown')) return; e.preventDefault(); if (!e.repeat) touch('k' + e.key, true); });
  addEventListener('keyup', (e) => { if (KEYS.includes(e.key)) touch('k' + e.key, false); });
  // (the button gives the keys back to the game once it has been used)
  $('mute').addEventListener('click', () => { muted = !muted; $('mute').textContent = muted ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', String(muted)); $('mute').blur(); });

  // ---------- drawing ----------
  // the colour of the water at a depth: teal in the sun, blue below it, black from about a kilometre
  const WATER = [[0, [58, 168, 178]], [120, [26, 116, 150]], [300, [10, 52, 96]], [700, [5, 22, 52]], [1100, [2, 8, 22]], [1600, [1, 3, 9]]];
  function water(depth) {
    let k = 0; while (k < WATER.length - 2 && depth > WATER[k + 1][0]) k++;
    const a = WATER[k], b = WATER[k + 1], u = clamp((depth - a[0]) / (b[0] - a[0]), 0, 1);
    return `rgb(${Math.round(lerp(a[1][0], b[1][0], u))},${Math.round(lerp(a[1][1], b[1][1], u))},${Math.round(lerp(a[1][2], b[1][2], u))})`;
  }
  // an animal's paint: dark with a pale rim in the sunlit water, pale in the twilight, and outlined in its own light in the dark
  const PAINT = [{ body: '#082c38', edge: 'rgba(214,244,247,0.75)', eye: '#d6f4f7' }, { body: '#9cc9d8', edge: '', eye: '#0a2b44' }, { body: '#10243a', edge: '#63f0de', eye: '#63f0de' }];
  // the snow: flecks that sink far slower than the bell, so they go by upward
  const snow = []; for (let k = 0; k < 70; k++) snow.push({ x: Math.random(), y: Math.random(), z: 0.35 + Math.random() * 0.65 });

  // (drawn to fill most of its row's band, so that what ends a drop is inside the picture, not beside it)
  function animal(r, x, y) {
    const L = r.len * px, T = R.band * px * 0.92, p = PAINT[r.zone];
    g.save(); g.translate(x + L / 2, y); if (r.dir < 0) g.scale(-1, 1);      // drawn nose to the right, turned for the ones going left
    g.fillStyle = p.body; g.strokeStyle = p.edge || p.body; g.lineWidth = Math.max(1, px * 0.12); g.lineJoin = 'round';
    g.beginPath();
    if (r.shape === 'chain') { const n = 7; for (let k = 0; k < n; k++) { const cx = -L / 2 + (L / n) * (k + 0.5), rad = T * (0.34 + 0.1 * (k / (n - 1))); g.moveTo(cx + rad, 0); g.arc(cx, 0, rad, 0, 6.2832); } }
    else if (r.shape === 'squid') {
      g.ellipse(L * 0.14, 0, L * 0.36, T * 0.4, 0, 0, 6.2832);
      g.moveTo(L * 0.5, 0); g.lineTo(L * 0.32, -T * 0.5); g.lineTo(L * 0.3, T * 0.5); g.closePath();      // the fins at the tip of the mantle
      for (let k = -2; k <= 2; k++) { g.moveTo(-L * 0.2, k * T * 0.07); g.lineTo(-L * 0.5, k * T * 0.2); g.lineTo(-L * 0.2, k * T * 0.07 + T * 0.05); }
    } else {
      const fat = r.shape === 'whale' ? 0.48 : 0.42;
      g.ellipse(L * 0.06, 0, L * 0.44, T * fat, 0, 0, 6.2832);
      g.moveTo(-L * 0.34, 0); g.lineTo(-L * 0.5, -T * 0.46); g.lineTo(-L * 0.44, 0); g.lineTo(-L * 0.5, T * 0.46); g.closePath();      // the tail
      if (r.shape === 'fish') { g.moveTo(L * 0.08, -T * 0.36); g.lineTo(-L * 0.04, -T * 0.54); g.lineTo(-L * 0.1, -T * 0.34); g.closePath(); }      // a back fin
    }
    g.fill(); if (p.edge) g.stroke();
    if (r.shape !== 'chain') { g.fillStyle = p.eye; g.beginPath(); g.arc(r.shape === 'squid' ? -L * 0.12 : L * 0.36, -T * 0.06, Math.max(1.2, px * 0.14), 0, 6.2832); g.fill(); }
    g.restore();
  }

  function draw(dt) {
    // (between two steps of the rules the picture runs on by what is left over, so it moves evenly on any screen)
    const lead = mode === 'play' ? acc : 0, d = s.d + s.v * lead, t = s.t + lead, top = d - VIEW * AT, mid = W / 2, by = H * AT, b = R.bell * px;
    const jig = shake > 0 ? Math.sin(shake * 90) * shake * px * 1.4 : 0; shake = Math.max(0, shake - dt);
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, water(Math.max(0, top))); sky.addColorStop(1, water(Math.max(0, top + VIEW)));
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    if (top < 0) { g.fillStyle = '#a9e2e8'; g.fillRect(0, 0, W, -top * px); }      // the sky above the surface, while it is still in the window
    g.save(); g.translate(jig, 0);
    // the lamp: a soft wedge of light down the line the bell falls along
    const dark = clamp((d - 80) / 500, 0.12, 0.6), beam = g.createLinearGradient(0, by, 0, by + 34 * px);
    beam.addColorStop(0, `rgba(255,240,190,${dark})`); beam.addColorStop(1, 'rgba(255,240,190,0)');
    g.fillStyle = beam; g.beginPath(); g.moveTo(mid - b * 0.5, by); g.lineTo(mid + b * 0.5, by); g.lineTo(mid + b * 2.6, by + 34 * px); g.lineTo(mid - b * 2.6, by + 34 * px); g.closePath(); g.fill();
    // snow, streaked a little when the bell is falling fast
    const v = mode === 'play' ? s.v : 0, streak = calm ? 0 : clamp(v / 36, 0, 1) * px * 1.6;
    g.strokeStyle = 'rgba(225,245,250,0.4)'; g.lineWidth = Math.max(1, px * 0.1); g.lineCap = 'round'; g.beginPath();
    for (const f of snow) { f.y -= (v * f.z * dt) / VIEW; if (f.y < 0) { f.y += 1; f.x = Math.random(); } const x = f.x * W, y = f.y * H; g.moveTo(x, y); g.lineTo(x, y + 0.5 + streak * f.z); }
    g.stroke();
    // what swims across (before the first touch too: the first row is there to be seen)
    for (let i = Math.max(0, s.n - 3); ; i++) {
      const r = row(i), y = (r.depth - top) * px; if (y > H + R.band * px) break; if (y < -R.band * px) continue;
      const half = W / 2 / px + r.len, x0 = rowX(r, t);
      for (let x = x0 - Math.ceil((half + x0) / r.period) * r.period; x < half; x += r.period) animal(r, mid + x * px, y);
    }
    // the cable and the bell
    const low = mode === 'play' && s.air < 3;
    g.strokeStyle = 'rgba(20,30,40,0.75)'; g.lineWidth = Math.max(1, px * 0.14); g.beginPath(); g.moveTo(mid, 0); g.lineTo(mid, by - b); g.stroke();
    g.fillStyle = held && mode === 'play' ? '#ffd95a' : '#f0bd2a'; g.strokeStyle = '#5a4208'; g.lineWidth = Math.max(1, px * 0.16);
    g.beginPath(); g.moveTo(mid - b, by + b); g.lineTo(mid - b, by - b * 0.2); g.quadraticCurveTo(mid - b, by - b, mid, by - b); g.quadraticCurveTo(mid + b, by - b, mid + b, by - b * 0.2); g.lineTo(mid + b, by + b); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#16384a'; g.beginPath(); g.arc(mid, by - b * 0.05, b * 0.62, 0, 6.2832); g.fill();
    // the air, where the eyes are: a ring in the bell's window that runs down with it, coral when it is low
    const air = mode === 'ready' ? 1 : clamp(s.air / R.air, 0, 1);
    g.lineCap = 'butt'; g.strokeStyle = low ? '#ff8f6b' : '#f6f1dc'; g.lineWidth = Math.max(1.5, px * 0.26); g.beginPath(); g.arc(mid, by - b * 0.05, b * 0.4, -1.5708, -1.5708 + 6.2832 * air); g.stroke();
    // a word when a row is passed, or (a line lower, so the two never sit on each other) when the air is low
    g.font = `600 ${Math.round(px * 1.25)}px ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const p of pops) { p.t += dt; g.fillStyle = `rgba(${p.warn ? '255,176,150' : '255,246,214'},${clamp(1 - p.t / 0.8, 0, 1)})`; g.fillText(p.text, mid + b * 1.6, by + (p.warn ? px * 1.7 : 0) - p.t * px * (calm ? 0 : 3.5), W / 2 - b * 1.6 - px * 0.4); }      // (never off the edge of a narrow screen)
    pops = pops.filter((p) => p.t < 0.8);
    g.restore();
    if (mode === 'over') { g.fillStyle = 'rgba(2,14,30,0.6)'; g.fillRect(0, 0, W, H); }      // the sea goes dim behind what is said about the drop
  }

  let shown = { depth: -1, zone: '', air: -1, low: null };
  function hud(now) {
    const d = score(s), z = zoneOf(d), air = mode === 'ready' ? 1 : clamp(s.air / R.air, 0, 1), low = mode === 'play' && s.air < 3;
    if (d !== shown.depth) { $('depth').textContent = d; shown.depth = d; }
    if (z !== shown.zone) { $('zone').textContent = z; shown.zone = z; }
    if (Math.abs(air - shown.air) > 0.004) { $('airfill').style.transform = `scaleX(${air.toFixed(3)})`; shown.air = air; }
    if (low !== shown.low) { $('air').classList.toggle('low', low); shown.low = low; }
    const ok = mode === 'over' && now - over >= LOCK;      // (the invitation to go again is shown once a touch will be heard)
    if (ok !== asked) { $('again').style.visibility = ok ? 'visible' : 'hidden'; asked = ok; }
  }

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (mode === 'play') {
      acc += dt;
      while (acc >= R.step && s.alive) { step(s, held, R.step, row); acc -= R.step; }
      if (s.n !== seen) { seen = s.n; const clean = s.last === 'clean'; pops.push({ t: 0, text: clean ? (s.streak > 1 ? `clean drop ×${s.streak}` : 'clean drop') : '+air' }); tone(clean ? 520 + Math.min(8, s.streak) * 40 : 380, 0.09, 'sine', 0.07); }
      // low air is said beside the bell and sounded, once for each of the last 3 seconds (a tone and a word, never a flash)
      const left = Math.ceil(s.air); if (s.alive && left <= 3 && left < warned) { pops.push({ t: 0, text: left === 3 ? 'air low' : `air ${left}`, warn: true }); tone(300, 0.14, 'square', 0.05); }
      warned = s.air > 3 ? 9 : left;
      if (!s.alive) end();
    }
    draw(dt); hud(now); requestAnimationFrame(frame);
  }
  root.Sounding = Object.assign({ game }, API);
  requestAnimationFrame(frame);
})(typeof window !== 'undefined' ? window : globalThis);
