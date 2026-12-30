// The page half of Sounding (touches, keys, the frame loop, what is kept), run in node against a stand-in for a
// browser: node tests/page.test.js. It checks what the page does, not how it looks; that needs a real browser.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');

function boot({ w = 390, h = 844, dpr = 3, calm = false, mouse = false, stored = null, storage = 'ok', seed = 0.37 } = {}) {
  let clock = 1000, raf = null; const els = {}, win = {}, saved = new Map(stored === null ? [] : [['sounding.best', stored]]), said = [], moved = [];
  const ctx = new Proxy({}, { get: (t, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k === 'fillText' ? (text) => { said.push(text); } : k === 'translate' ? (x, y) => { moved.push([x, y]); } : k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const doc = { body: { className: 'ready' } };
  const el = (id) => els[id] || (els[id] = { id, textContent: '', style: {}, attrs: {}, on: {}, classes: new Set(), blurred: 0, width: 0, height: 0,
    classList: { toggle: (c, yes) => (yes ? els[id].classes.add(c) : els[id].classes.delete(c)) },
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(type, f) { (this.on[type] = this.on[type] || []).push(f); },
    setPointerCapture() {}, getContext: () => ctx, blur() { this.blurred++; } });
  doc.getElementById = el;
  const math = {}; for (const k of Object.getOwnPropertyNames(Math)) math[k] = Math[k]; math.random = () => seed;      // one sea, every time
  const store = { getItem: (k) => { if (storage === 'throws') throw new Error('no storage'); return saved.has(k) ? saved.get(k) : null; }, setItem: (k, v) => { if (storage === 'throws') throw new Error('no storage'); saved.set(k, v); } };
  const box = { document: doc, innerWidth: w, innerHeight: h, devicePixelRatio: dpr, performance: { now: () => clock }, Math: math, Date: { now: () => 1234567 },
    matchMedia: (q) => ({ matches: /reduced-motion/.test(q) ? calm : /hover/.test(q) ? mouse : false }),
    addEventListener: (type, f) => { (win[type] = win[type] || []).push(f); }, requestAnimationFrame: (f) => { raf = f; }, localStorage: storage === 'none' ? undefined : store };
  box.window = box; vm.runInNewContext(SRC, box);
  const S = box.Sounding, ev = (o) => ({ preventDefault() {}, pointerId: 1, target: els.sea, key: '', repeat: false, ...o });
  const p = {
    S, els, saved, said, moved, doc, ctx, get s() { return S.game.state; }, get mode() { return S.game.mode; }, get held() { return S.game.held; },
    frame(ms) { clock += ms; const f = raf; f(clock); },
    frames(secs, hz = 60) { const n = Math.round(secs * hz); for (let i = 0; i < n; i++) p.frame(1000 / hz); },
    down(id = 1) { els.sea.on.pointerdown.forEach((f) => f(ev({ pointerId: id }))); }, up(id = 1) { els.sea.on.pointerup.forEach((f) => f(ev({ pointerId: id }))); }, cancel(id = 1) { els.sea.on.pointercancel.forEach((f) => f(ev({ pointerId: id }))); },
    key(type, key, o = {}) { win[type].forEach((f) => f(ev({ key, target: doc.body, ...o }))); }, lose() { (win.blur || []).forEach((f) => f(ev())); }, click(id) { els[id].on.click.forEach((f) => f(ev({ target: els[id] }))); },
    until(done, max = 90) { let t = 0; while (!done() && t < max) { p.frames(0.1); t += 0.1; } assert.ok(done(), 'never happened'); },
    tap() { p.down(); p.frames(0.05); p.up(); },
  };
  p.frame(16);
  return p;
}

test('a touch starts the drop; held at the surface the bell hangs; let go, and the first row is a clean drop', () => {
  const p = boot(); assert.equal(p.mode, 'ready'); assert.equal(p.s.d, 0);
  p.down(); p.frames(0.2); assert.equal(p.mode, 'play'); assert.equal(p.doc.body.className, 'play'); assert.equal(p.held, true); assert.equal(p.s.d, 0);
  p.up(); p.until(() => p.s.n === 1 || p.mode === 'over');
  assert.equal(p.mode, 'play', 'through the first row'); assert.equal(p.s.last, 'clean'); assert.ok(p.said.includes('clean drop'), 'and told so beside the bell');
});

test('a second finger or a second key coming up does not let go of the brake; each lets go only of itself', () => {
  const p = boot(); p.tap(); p.frames(0.3); assert.ok(p.s.v > 5, 'falling');
  p.down(1); p.frames(0.3); assert.equal(p.s.v, 0); const d = p.s.d;
  p.down(2); p.frames(0.05); p.up(2); p.frames(0.3); assert.equal(p.held, true); assert.equal(p.s.d, d, 'the first finger is still down: the bell has not moved');
  p.down(3); p.cancel(3); p.frames(0.1); assert.equal(p.s.d, d, 'nor when the phone takes a finger away');
  p.key('keydown', ' '); p.up(1); p.frames(0.1); assert.equal(p.s.d, d, 'Space is down: still braked');
  p.key('keydown', 'ArrowDown'); p.key('keyup', 'ArrowDown'); p.frames(0.1); assert.equal(p.s.d, d);
  p.key('keyup', ' '); p.frames(0.2); assert.equal(p.held, false); assert.ok(p.s.d > d, 'everything is up: it falls');
  p.down(1); p.frames(0.3); p.lose(); p.frames(0.2); assert.equal(p.held, false, 'the window losing the keys lets go of everything');
});

test('the sound button works with the mouse or the keys and then gives the keys back to the game', () => {
  const p = boot(); p.click('mute');
  assert.equal(p.els.mute.textContent, 'Sound off'); assert.equal(p.els.mute.attrs['aria-pressed'], 'true'); assert.equal(p.els.mute.blurred, 1, 'it lets go of the keys');
  p.key('keydown', ' ', { target: p.els.mute }); p.key('keydown', 'Enter', { target: p.els.mute }); assert.equal(p.mode, 'ready', 'Space and Enter on the button are the button\'s');
  p.key('keydown', 'ArrowDown', { target: p.els.mute }); assert.equal(p.mode, 'play', 'the down arrow is always the game\'s');
  p.key('keyup', 'ArrowDown', { target: p.els.mute }); p.frames(0.3);
  p.key('keydown', ' '); p.frames(0.3); assert.equal(p.s.v, 0); p.key('keyup', ' ', { target: p.els.mute }); p.frames(0.2);
  assert.equal(p.held, false, 'a key let go while the button has the keys still lets go of the brake');
  p.key('keydown', ' ', { repeat: true }); assert.equal(p.held, false, 'a key that repeats is not a new press');
});

test('when a drop ends it says what happened and keeps the best; the next touch is taken once the invitation shows, not before', () => {
  const p = boot(); p.tap(); p.until(() => p.mode === 'over', 60);
  assert.equal(p.doc.body.className, 'over'); assert.match(p.els.why.textContent, /^Met a [a-zA-Z ]+ at \d+ m\.$/);
  const d = p.S.score(p.s); assert.ok(d > 22, 'past the first row'); assert.equal(p.els.best.textContent, 'A new best.'); assert.equal(p.saved.get('sounding.best'), String(d));
  assert.equal(p.els.again.textContent, 'Tap to drop again'); assert.equal(p.els.again.style.visibility, 'hidden');
  p.frames(0.2); p.down(); p.frames(0.05); p.up(); assert.equal(p.mode, 'over', 'a thumb still tapping from the drop does not skip the card');
  p.frames(0.2); assert.equal(p.els.again.style.visibility, 'hidden'); p.frames(0.3); assert.equal(p.els.again.style.visibility, 'visible');
  p.down(); assert.equal(p.mode, 'play', 'one touch'); assert.equal(p.s.d, 0); assert.equal(p.s.air, p.S.R.air); p.up();
  p.until(() => p.mode === 'over', 60); assert.match(p.els.best.textContent, /^(A new best\.|Best \d+ m)$/);
});

test('a best from before is shown and beaten only by a deeper drop; rubbish in its place counts as none; no storage at all does not stop the game', () => {
  const far = boot({ stored: '5000' }); far.tap(); far.until(() => far.mode === 'over', 60);
  assert.equal(far.els.best.textContent, 'Best 5000 m'); assert.equal(far.saved.get('sounding.best'), '5000');
  const junk = boot({ stored: 'banana' }); junk.tap(); junk.until(() => junk.mode === 'over', 60);
  assert.equal(junk.els.best.textContent, 'A new best.'); assert.match(junk.saved.get('sounding.best'), /^\d+$/);
  for (const storage of ['throws', 'none']) { const p = boot({ storage }); p.tap(); p.until(() => p.mode === 'over', 60); assert.equal(p.els.best.textContent, 'A new best.', storage); p.frames(0.8); p.down(); assert.equal(p.mode, 'play'); }
});

test('the game runs at the same speed on any screen: the rules move in their own fixed steps whatever the frame rate', () => {
  // the same thumb (down for 0.3 s of every second), at 30, 60 and 120 frames a second
  const run = (hz) => { const p = boot(); p.tap(); for (let k = 0; k < hz * 4 && p.mode === 'play'; k++) { const t = k / hz, want = t % 1 >= 0.5 && t % 1 < 0.8; if (want !== p.held) { if (want) p.down(); else p.up(); } p.frame(1000 / hz); } return p; };
  const a = run(30), b = run(60), c = run(120);
  assert.equal(a.mode, b.mode); assert.equal(b.mode, c.mode); assert.equal(a.s.n, b.s.n); assert.equal(b.s.n, c.s.n);
  assert.ok(Math.abs(a.s.d - b.s.d) < 0.8 && Math.abs(b.s.d - c.s.d) < 0.8, `${a.s.d.toFixed(2)}, ${b.s.d.toFixed(2)} and ${c.s.d.toFixed(2)} m`);
  // at 50 a second a frame is 2.4 steps long: the rules still only ever move in whole steps
  const p = boot(); p.down();
  for (const n of [7, 13, 30]) { p.frames(n / 50, 50); const steps = p.s.t / p.S.R.step; assert.ok(Math.abs(steps - Math.round(steps)) < 1e-6, `${steps} steps after ${n} more frames`); }
  assert.ok(p.s.t > 0.95 && p.s.t <= 1.0 + 1e-9, `${p.s.t} s of game in a second of frames`);
  // a long stall (the page hidden and shown again) is not played through
  const t = p.s.t; p.frame(5000); assert.ok(p.s.t - t <= 0.05 + p.S.R.step, `${(p.s.t - t).toFixed(3)} s of game after a 5 s stall`);
});

test('low air is shown on the gauge and said beside the bell before the round ends on it', () => {
  const p = boot(); p.down(); p.frames(6.5); assert.equal(p.els.air.classes.has('low'), false); assert.ok(!p.said.includes('air low'));
  p.frames(1); assert.equal(p.els.air.classes.has('low'), true); assert.ok(p.said.includes('air low'));
  p.frames(2); assert.ok(p.said.includes('air 2') && p.said.includes('air 1')); assert.equal(p.mode, 'play');
  p.frames(0.6); assert.equal(p.mode, 'over'); assert.equal(p.els.why.textContent, 'Out of air at 0 m.'); assert.equal(p.els.air.classes.has('low'), false);
  assert.match(p.els.airfill.style.transform, /^scaleX\(0\.0\d+\)$/);
});

test('for someone who asks for less motion nothing shakes when a drop ends; otherwise the sea gives one short shake', () => {
  const shook = (calm) => { const p = boot({ calm }); p.tap(); p.until(() => p.mode === 'over', 60); p.moved.length = 0; p.frames(0.2); return Math.max(...p.moved.filter(([, y]) => y === 0).map(([x]) => Math.abs(x))); };
  assert.equal(shook(true), 0); assert.ok(shook(false) > 0);
});

test('the picture is sized to the screen: never more than about 1.3 million pixels, and a phone on its side shows fewer metres', () => {
  const metres = (o) => { const p = boot(o); p.frame(16); const m = /(\d+)px/.exec(p.ctx.font); return { m: p.els.sea.height / (Number(m[1]) / 1.25), px: p.els.sea.width * p.els.sea.height }; };
  const tall = metres({ w: 390, h: 844 }), side = metres({ w: 844, h: 390 }), big = metres({ w: 2560, h: 1440, dpr: 2 });
  assert.ok(Math.abs(tall.m - 46) < 1.5 && Math.abs(side.m - 34) < 1.5, `${tall.m.toFixed(1)} m upright, ${side.m.toFixed(1)} m on its side`);
  for (const s of [tall, side, big]) assert.ok(s.px <= 1.3e6 * 1.01, `${s.px} pixels`);
});

test('with a mouse the words say click and Space; on a phone they are left as the page has them', () => {
  const m = boot({ mouse: true }); assert.match(m.els.start.textContent, /Space/); assert.match(m.els.how.textContent, /Space/);
  m.key('keydown', ' '); m.key('keyup', ' '); m.until(() => m.mode === 'over', 60); assert.match(m.els.again.textContent, /Space/);
  const t = boot(); assert.equal(t.els.start, undefined); assert.equal(t.els.how, undefined);
});
