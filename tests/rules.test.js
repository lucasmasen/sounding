// The rules of Sounding, run without a browser: node tests/rules.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../game.js');
const { R } = S;

const rowsOf = (seed) => { const m = new Map(); return (i) => { if (!m.has(i)) m.set(i, S.rowAt(i, seed)); return m.get(i); }; };
// Would letting go now, and not braking again, take the bell through the next row?
function clear(s, rows) { const c = { ...s }, n = c.n; let k = 0; while (c.alive && c.n === n && k++ < 3000) S.step(c, false, R.step, rows); return c.alive && c.n > n; }
// A careful player: brakes whenever a straight drop would hit something, and waits `lazy` seconds longer than it must.
// (It looks ahead 30 times a second, as a quick thumb might, not at every step of the rules.)
function play(seed, { lazy = 0, never = false, max = 60, hold = 0 } = {}) {
  const rows = rowsOf(seed), s = S.start(seed); let wait = 0, cleanRows = 0, held = false, k = 0;
  while (s.alive && s.t < max) {
    if (s.t < hold) held = true;
    else if (never) held = false;
    else if (k++ % 4 === 0) { held = false; if (clear(s, rows)) { if (wait < lazy && s.v === 0) { wait += 4 * R.step; held = true; } } else { held = true; wait = 0; } }
    const n = s.n; S.step(s, held, R.step, rows); if (s.n > n) { wait = 0; if (s.last === 'clean') cleanRows++; }
  }
  return { s, cleanRows };
}
// one row at `depth` and nothing else: `shut` puts an animal under the bell for good, otherwise the way is open for good
const lone = (depth, shut) => (i) => ({ depth: i === 0 ? depth : 1e9, period: 100, len: 10, phase: shut ? 45 : 0, speed: 0, dir: 1, name: 'x' });

test('the same seed gives the same sea, and a different seed a different one', () => {
  assert.deepEqual(S.rowAt(7, 42), S.rowAt(7, 42));
  assert.notDeepEqual(S.rowAt(7, 42), S.rowAt(7, 43));
  const a = S.rng(5), b = S.rng(5); for (let k = 0; k < 20; k++) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1); }
});

test('rows come closer together, faster and shorter-lived the deeper they are, and never closer than the bell can use', () => {
  let last = 0;
  for (let i = 0; i < 300; i++) { const d = S.rowDepth(i); assert.ok(d - last >= 13 - 1e-9 && d - last <= R.first + 1e-9, `row ${i}`); last = d; }
  assert.ok(S.rowDepth(1) - S.rowDepth(0) > S.rowDepth(120) - S.rowDepth(119));
  assert.equal(S.hard(0), 0); assert.equal(S.hard(R.deep * 3), 1); assert.ok(S.vmax(0) < S.vmax(R.deep / 2) && S.vmax(R.deep / 2) < S.vmax(5000));
  const mean = (from, to, f) => { let t = 0, n = 0; for (let seed = 1; seed <= 20; seed++) for (let i = from; i < to; i++) { t += f(S.rowAt(i, seed)); n++; } return t / n; };
  assert.ok(mean(1, 7, (r) => r.open) > mean(80, 86, (r) => r.open) * 1.5, 'the way through stays open for less time');
  assert.ok(mean(1, 7, (r) => r.speed) < mean(80, 86, (r) => r.speed) * 0.7, 'and what swims across is faster');
});

test('every row can be got through: it is open for longer than the bell takes to fall past it, even from a dead stop', () => {
  for (let seed = 1; seed <= 40; seed++) for (let i = 0; i < 160; i++) {
    // (the slowest way through: let go from a dead stop just above it)
    const r = S.rowAt(i, seed), dist = 2 * S.reach(), top = S.vmax(r.depth), up = top / R.grav, cross = dist <= 0.5 * R.grav * up * up ? Math.sqrt((2 * dist) / R.grav) : up + (dist - 0.5 * R.grav * up * up) / top;
    assert.ok(r.open > cross * 1.15, `seed ${seed} row ${i}: open ${r.open.toFixed(2)} s, ${cross.toFixed(2)} s to cross`);
    assert.ok(r.period > S.shutOf(r) && r.phase >= 0 && r.phase < r.period && (r.dir === 1 || r.dir === -1));
    // measured, not just promised: over two periods it is open for `open` seconds in every period
    let open = 0, n = 0; const T = (2 * r.period) / r.speed, dt = T / 4000; for (let t = 0; t < T; t += dt) { n++; if (!S.blocked(r, t)) open++; }
    assert.ok(Math.abs((open / n) * (r.period / r.speed) - r.open) < 0.01, `seed ${seed} row ${i}`);
  }
});

test('the part of an animal that counts (all but the tips of its nose and tail) is under the bell exactly when the row is shut', () => {
  for (let seed = 1; seed <= 10; seed++) for (const i of [0, 9, 40, 110]) {
    const r = S.rowAt(i, seed);
    for (let t = 0; t < 6; t += 0.013) {
      // each animal is drawn from x to x + len; the bell is R.bell either side of 0
      let under = false; for (let k = -3; k <= 3; k++) { const x = S.rowX(r, t) + k * r.period; if (x + R.trim - R.bell < 0 && x + r.len - R.trim + R.bell >= 0) under = true; }
      assert.equal(S.blocked(r, t), under, `seed ${seed} row ${i} t ${t.toFixed(3)}`);
    }
  }
});

test('what ends a drop is inside the picture: the band that counts is no deeper than the thinnest animal is drawn', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
  const num = (re, what) => { const m = js.match(re); assert.ok(m, `the drawing has changed: ${what} not found`); return Number(m[1]); };
  const T = R.band * num(/T = R\.band \* px \* ([\d.]+)/, 'how much of the band an animal fills');
  const halves = { 'a fish': T * num(/fat = r\.shape === 'whale' \? [\d.]+ : ([\d.]+);/, 'how fat a fish is'), 'a whale': T * num(/fat = r\.shape === 'whale' \? ([\d.]+) :/, 'how fat a whale is'), 'a squid': T * num(/g\.ellipse\(L \* 0\.14, 0, L \* 0\.36, T \* ([\d.]+)/, 'how fat a squid is'), 'the smallest bead of a siphonophore': T * num(/rad = T \* \(([\d.]+) \+/, 'how big a bead is') };
  for (const [what, half] of Object.entries(halves)) assert.ok(R.hit / 2 <= half + 1e-9 && half <= R.band / 2, `${what} is drawn ${half.toFixed(2)} m either side of its row; the part that counts is ${(R.hit / 2).toFixed(2)} m`);
  assert.ok(R.trim > 0.2 && R.trim < 1, 'and the tips of its nose and tail do not count');
  // the bell is drawn as wide and as tall as the rules take it to be, and the animals where the rules have them
  assert.match(js, /b = R\.bell \* px/); assert.match(js, /animal\(r, mid \+ x \* px, y\)/); assert.match(js, /y = \(r\.depth - top\) \* px/);
});

test('a bell hanging in a shut row is touched and one hanging just clear of it is not; a row counts once the bell is clear below it', () => {
  const hang = (d, shut) => { const s = { ...S.start(1), d, v: 0 }; for (let k = 0; k < 5; k++) S.step(s, true, R.step, lone(50, shut)); return s; };
  assert.equal(hang(50 - S.reach() - 0.3, true).alive, true, 'above it, a hand clear');
  const hit = hang(50 - S.reach() + 0.3, true); assert.equal(hit.alive, false); assert.equal(hit.cause, 'hit'); assert.equal(hit.hit.name, 'x');
  assert.equal(hang(50 + S.reach() - 0.3, true).alive, false, 'its top edge still in the band');
  assert.equal(hang(50, false).alive, true, 'in the band with nothing under the bell');
  assert.equal(hang(50 + S.reach() - 0.3, false).n, 0, 'not yet passed'); assert.equal(hang(50 + S.reach() + 0.01, false).n, 1, 'passed');
  assert.ok(S.reach() > R.bell + 0.5 && S.reach() < R.band / 2 + R.bell, 'the bell\'s own height counts, and less of the row than is drawn');
});

test('held, the bell stops in a fraction of a second; let go, it picks up speed to a top speed that grows with depth', () => {
  const rows = lone(1e9, false);      // an empty sea
  const s = S.start(1); for (let k = 0; k < 120; k++) S.step(s, false, R.step, rows);
  assert.ok(Math.abs(s.v - S.vmax(s.d)) < 0.05 && s.d > 10, 'a second of falling: at top speed');
  let k = 0; while (s.v > 0 && k++ < 1000) S.step(s, true, R.step, rows);
  assert.ok(k * R.step < 0.25, `stopped in ${(k * R.step).toFixed(2)} s`); const d = s.d;
  for (let n = 0; n < 60; n++) S.step(s, true, R.step, rows); assert.equal(s.d, d, 'and it hangs there');
  assert.equal(S.score(s), Math.floor(s.d));
});

test('air runs down by the clock and comes back with every row passed, more for a clean drop; the tank never holds more than it started with', () => {
  const s = S.start(1); let k = 0; while (s.alive && k++ < 5000) S.step(s, true, R.step, lone(1e9, false));
  assert.equal(s.cause, 'air'); assert.ok(Math.abs(s.t - R.air) < 0.02 && s.air === 0 && s.d === 0, 'hanging at the surface: out of air when the tank is empty');
  const fast = S.start(1); while (fast.n === 0 && fast.alive) S.step(fast, false, R.step, lone(60, false)); assert.equal(fast.last, 'clean'); assert.equal(fast.streak, 1); assert.equal(fast.braked, false);
  const slow = S.start(1); while (slow.d < 30 && slow.alive) S.step(slow, false, R.step, lone(60, false)); S.step(slow, true, R.step, lone(60, false)); assert.equal(slow.braked, true); while (slow.n === 0 && slow.alive) S.step(slow, false, R.step, lone(60, false));
  assert.equal(slow.last, 'slow', 'one touch of the brake on the way and it is not a clean drop'); assert.equal(slow.streak, 0); assert.equal(slow.braked, false, 'the next row starts fresh');
  assert.ok(fast.air > slow.air);
  // a row passed with the tank all but full fills it, and no more
  const full = { ...S.start(1), d: 60 - S.reach() - 0.5, v: S.vmax(60), air: R.air - 0.1 }; while (full.n === 0 && full.alive) S.step(full, false, R.step, lone(60, false));
  assert.equal(full.air, R.air);
  // (what each kind of pass gives, at the surface and in the deep)
  const gain = (depth, clean) => { const g = { ...S.start(1), d: depth - S.reach() - 0.01, v: S.vmax(depth), braked: !clean, air: 2 }; while (g.n === 0 && g.alive) S.step(g, false, R.step, lone(depth, false)); return g.air - 2; };
  assert.ok(gain(40, true) > gain(40, false) + 0.3 && gain(1500, true) > gain(1500, false) + 0.2 && gain(40, true) > gain(1500, true));
});

test('the touch that starts a drop is not braking: held at the surface and then let go, the first row is still a clean drop', () => {
  const s = S.start(1); for (let k = 0; k < 24; k++) S.step(s, true, R.step, lone(22, false));
  assert.equal(s.d, 0); assert.equal(s.braked, false);
  while (s.n === 0 && s.alive) S.step(s, false, R.step, lone(22, false));
  assert.equal(s.last, 'clean'); assert.equal(s.streak, 1);
});

test('the first row is a gift: let go at once, or after a moment\'s hold, and the bell falls straight through it in every sea', () => {
  for (let seed = 1; seed <= 300; seed++) for (const hold of [0, 0.15, 0.4]) {
    const rows = rowsOf(seed), s = S.start(seed); while (s.alive && s.n === 0 && s.t < 9) S.step(s, s.t < hold, R.step, rows);
    assert.ok(s.alive && s.n === 1, `seed ${seed}, held ${hold} s first: ${s.alive ? 'still above it' : 'met a ' + s.hit.name + ' at ' + s.d.toFixed(0) + ' m'}`);
    assert.equal(s.last, 'clean');
  }
  assert.ok(S.rowAt(0, 5).open > S.rowAt(1, 5).open * 1.3, 'it stays open longer than the rows below it');
});

test('a bell that never brakes after that meets something soon; one that hits is told what it met', () => {
  let rowsDone = 0, hits = 0;
  for (let seed = 1; seed <= 60; seed++) { const { s } = play(seed, { never: true }); if (s.cause === 'hit') { hits++; assert.ok(s.hit && typeof s.hit.name === 'string' && S.blocked(s.hit, s.t)); } rowsDone += s.n; assert.ok(s.t < 40, `seed ${seed}: over in ${s.t.toFixed(1)} s`); }
  assert.equal(hits, 60); assert.ok(rowsDone / 60 >= 1 && rowsDone / 60 < 6, `rows passed with eyes shut, on average: ${(rowsDone / 60).toFixed(1)}`);
});

test('a careful player goes deep and never hits anything, but the air ends every round: seconds long, not minutes', () => {
  let far = 0, secs = 0, clean = 0, rowsDone = 0, deep = 0, longest = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const { s, cleanRows } = play(seed, { max: 150 }); far += s.d; secs += s.t; clean += cleanRows; rowsDone += s.n; if (s.d > 300) deep++; longest = Math.max(longest, s.t);
    assert.equal(s.cause, 'air', `seed ${seed}: it sees every animal coming, and still the air runs out (${s.t.toFixed(0)} s)`);
  }
  assert.ok(deep >= 11 && far / 12 > 500, `careful drops past 300 m: ${deep} of 12, mean ${(far / 12).toFixed(0)} m`);
  assert.ok(secs / 12 > 25 && secs / 12 < 50 && longest < 75, `a flawless careful round: ${(secs / 12).toFixed(0)} s on average, ${longest.toFixed(0)} s at the longest`);
  assert.ok(clean / rowsDone > 0.15 && clean / rowsDone < 0.9, `some of its rows are clean drops, not all: ${(clean / rowsDone).toFixed(2)}`);
  // one who waits four tenths of a second longer than it must at every stop gets less far, in less time
  let far2 = 0, secs2 = 0;
  for (let seed = 1; seed <= 12; seed++) { const { s } = play(seed, { lazy: 0.4, max: 150 }); far2 += s.d; secs2 += s.t; assert.equal(s.cause, 'air'); }
  assert.ok(far2 < far * 0.85 && secs2 / 12 > 15 && secs2 / 12 < 40, `a slower thumb: ${(far2 / 12).toFixed(0)} m in ${(secs2 / 12).toFixed(0)} s on average`);
});

test('the rules give the same drop in big steps and small', () => {
  const thumb = (t) => Math.floor(t * 2.5) % 3 === 0;      // down a third of the time
  const run = (dt) => { const rows = rowsOf(9), s = S.start(9); while (s.alive && s.t < 6) S.step(s, thumb(s.t), dt, rows); return s; };
  const a = run(1 / 120), b = run(1 / 240);
  assert.equal(a.cause, b.cause); assert.ok(Math.abs(a.d - b.d) < 3 && a.n === b.n, `${a.d.toFixed(1)} m and ${b.d.toFixed(1)} m`);
});

test('the names are the ocean\'s: three zones at their real depths, each with animals that live there', () => {
  assert.equal(S.zoneOf(0), 'Sunlight zone'); assert.equal(S.zoneOf(199), 'Sunlight zone'); assert.equal(S.zoneOf(200), 'Twilight zone'); assert.equal(S.zoneOf(999), 'Twilight zone'); assert.equal(S.zoneOf(1000), 'Midnight zone');
  const seen = new Set(); for (let seed = 1; seed <= 20; seed++) for (let i = 0; i < 150; i++) { const r = S.rowAt(i, seed); assert.equal(r.zone, S.zoneAt(r.depth)); assert.ok(S.ZONES[r.zone].kinds.some((k) => k[0] === r.name && k[1] === r.shape)); seen.add(r.name); }
  assert.equal(seen.size, S.ZONES.reduce((n, z) => n + z.kinds.length, 0), 'every animal turns up');
});

test('the whole game is three small files with nothing fetched', () => {
  const dir = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
  const size = ['index.html', 'style.css', 'game.js'].reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0);
  assert.ok(size < 60 * 1024, `${size} bytes`);
  const html = read('index.html'), js = read('game.js'), css = read('style.css');
  for (const text of [html, js, css]) assert.ok(!/https?:\/\//.test(text) && !/\bfetch\(|XMLHttpRequest|import\(|<img|\.png|\.jpg|\.mp3/.test(text), 'nothing is loaded from anywhere');
  assert.ok(!/webgl|three/i.test(js), 'a plain 2D canvas');
  assert.match(html, /Hold to brake\. Let go to drop\./);
  for (const id of ['sea', 'depth', 'zone', 'air', 'airfill', 'mute', 'how', 'start', 'why', 'best', 'again']) assert.ok(html.includes(`id="${id}"`) && js.includes(`'${id}'`), id);
});
