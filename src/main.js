import '@fontsource/corben/latin-700.css';
import '@fontsource-variable/outfit';
import './style.css';
import * as THREE from 'three';
import Lenis from 'lenis';
import { SCENTS, PRICE, HERO } from './scents.js';
import { noiseTexture, rng, photos } from './noise.js';
import { bombGeometry, bombMaterial, nbData, nbTex, K, HERO_PER, ROWS, uHz } from './bombs.js';
import { Bake } from './bake.js';
import { softShadows } from './softshadow.js';
import { Pile } from './physics.js';
import { makeFoam, makeBubbles, RIM } from './foam.js';
import { makeBox, slot, SIZE } from './box.js';
import { Planes } from './planes.js';
import { Wall } from './wall.js';
import { markSVG } from './logo.js';

const $ = (s) => document.querySelector(s), root = document.documentElement;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const Q = new URLSearchParams(location.search), CAP = Q.has('capture'), STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- loader ----------
const tub = $('.tub'), pct = $('#pct'), rest = () => new Promise((r) => setTimeout(r, 0)); function progress(v) { tub.style.setProperty('--p', v); pct.textContent = Math.round(v); }

// ---------- copy ----------
document.querySelectorAll('.maker').forEach((e) => (e.innerHTML = `${markSVG()}Vauclair`));
$('#scent-stage').innerHTML = SCENTS.map((s) => `<article class="scent" id="s-${s.id}" style="color:${s.ink};--ink:${s.ink};--bg:${s.bg}">
  <p class="range">Bombelle</p><h2><span><i>${s.name[0]}</i></span><span><i>${s.name[1]}</i></span></h2>
  <div class="text"><p class="line">${s.line}</p><p class="skin">${s.skin}</p>
  <div class="act"><button class="btn" type="button" data-buy>Buy the set, €${PRICE}</button><span>Turns the bath<br>${s.water}</span></div></div></article>`).join('');
$('.beads').innerHTML = SCENTS.map((s, i) => `<button type="button" data-i="${i}" aria-label="${s.name.join(' ')}" style="--c:${s.a}"><i></i></button>`).join('');
const slotEl = $('#orderSlot'), beads = [...$('.beads').children], arrows = [...document.querySelectorAll('.arrow')], cap = $('#boxCaption'), arts = [...document.querySelectorAll('.scent')];

// ---------- renderer ----------
const soon = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]); // a slow font or picture must not hold the door shut
await soon(Promise.allSettled([document.fonts.load('700 100px Corben'), document.fonts.load('600 30px "Outfit Variable"')]), 4000); progress(6);
const R = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: CAP });
$('#gl').addEventListener('webglcontextrestored', () => location.reload()); R.setClearColor(0, 0); R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.0;
R.shadowMap.enabled = true; { const weak = matchMedia('(pointer: coarse)').matches; R.shadowMap.type = softShadows({ width: 18, depth: 39, spread: 0.27, search: weak ? 5 : 8, filter: weak ? 8 : 16 }) ? THREE.BasicShadowMap : THREE.PCFShadowMap; }
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28.07, 1, 0.5, 80); cam.position.z = 20; // 10 units tall at z = 0
{ // one tall window on the left, a dark room around it, a thin strip behind on the right and pink light coming back from the floor
  const e = new THREE.Scene(), add = (c, i, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); e.add(m); };
  e.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;void main(){float l=dot(p,normalize(vec3(-.75,.55,.35)))*.5+.5;gl_FragColor=vec4(mix(vec3(.20,.085,.11),vec3(.92,.80,.80),l*l),1.);}' })));
  for (const [x, y] of [[-3.1, 3.1], [3.1, 3.1], [-3.1, -3.1], [3.1, -3.1]]) add('#fffaf2', 11, 5.4, 5.4, -15 + x * 0.45, 9 + y, 8 + x * 0.85); // four panes
  add('#ffe9dc', 15, 1.8, 15, 14, 3, -9); add('#ff9fb0', 1.1, 16, 6, 3, -13, 5);
  const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(e, 0.018).texture; scene.environmentIntensity = 0.42;
}
const SUN = new THREE.Vector3(-10, 9.5, 6.4), RAY = SUN.clone().normalize().negate();
const sun = new THREE.DirectionalLight('#ffeeda', 4.8); sun.castShadow = true; sun.shadow.mapSize.setScalar(matchMedia('(pointer: coarse)').matches ? 2048 : 4096); sun.shadow.radius = 4; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.025;
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }); scene.add(sun, sun.target);

// ---------- objects ----------
const noiseTex = noiseTexture(), NH = 9 * HERO_PER;
const free = function () { this.array = null; }, PHONE = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600, bombs = [];
for (let i = 0; i < 9; i++) { // three models per scent: light for small balls, medium for the front of the pile, detailed for the stage
  const mt = bombMaterial(i, noiseTex), mesh = (hi) => {
    const n = hi === 2 ? 1 : 1 + HERO_PER, g = bombGeometry(i, hi && PHONE ? 1 : hi, [PHONE ? 20 : 22, 30, PHONE ? 72 : 140][hi] * (i ? 1 : 1.6) | 0), rows = new Float32Array(n); rows[0] = i; for (let j = 1; j < n; j++) rows[j] = 9 + i + (j - 1) * 9;
    for (const a of [g.index, ...Object.values(g.attributes)]) a.onUpload(free); g.setAttribute('aRow', new THREE.InstancedBufferAttribute(rows, 1)); const m = new THREE.InstancedMesh(g, mt, n); m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20); g.boundingSphere = m.boundingSphere; m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  bombs.push(mesh(0)); bombs[i].hi = mesh(2); bombs[i].hi.visible = false; bombs[i].mid = PHONE ? null : mesh(1); if (bombs[i].mid) bombs[i].mid.visible = false; progress(10 + i * 6); await rest();
}
// plain depth-only balls inside the bombs, drawn first: whatever hides behind another bomb is never shaded
const core = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.9, 5), new THREE.MeshBasicMaterial({ colorWrite: false }), 9 * (1 + HERO_PER)); core.frustumCulled = false; core.renderOrder = -10; scene.add(core);
const fizz = SCENTS.map((s) => new THREE.Color(s.fizz).multiplyScalar(0.9));
const pile = new Pile(NH), box = makeBox(); scene.add(box.g);
const NSTIR = PHONE ? 110 : 220, foam = makeFoam(noiseTex); scene.add(foam.m); const bub = makeBubbles(90 + NSTIR, 90); bub.renderOrder = 20; scene.add(bub);
const br = rng(3), bubs = Array.from({ length: 90 }, (_, i) => ({ x: br() * 2 - 1, y: br(), z: br() * 3 + 1, s: 0.05 + br() ** 3 * 0.3, sp: 0.35 + br() * 0.7, ph: br() * 6.28, foam: i < 54, t: 9, b: [0, 0], v: [0, 0] })); let bi = 0;
const burst = (x, y, r) => { for (let k = 0; k < 4; k++) { const o = bubs[bi++ % bubs.length], a = Math.random() * 2 - 1; o.t = 0; o.b = [x + a * r, y]; o.v = [a * 3, 3.5 + Math.random() * 4]; } };

// bubbles the cursor stirs up around the hero pile: the livelier the movement (heat 0..1), the more of them and the bigger they get
const stir = Array.from({ length: NSTIR }, () => ({ t: 9, l: 1, s: 0, p: [0, 0, 0], v: [0, 0, 0] })); let si = 0, sd = 0, heat = 0, hello = 0;
function blow(x, y, vx, vy, big = 0, spread = 0.4) {
  const o = stir[si++ % NSTIR], a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * spread, f = 0.5 + Math.random() * (1.4 + big * 1.6);
  o.t = 0; o.s = (0.04 + Math.random() ** 4 * (0.36 + big * 0.26) + Math.random() * 0.07) * (mob ? 0.68 : 1); o.l = 1.3 + Math.random() * 2.1; o.p = [x + Math.cos(a) * d, y + Math.sin(a) * d, 2.6 + Math.random() * 1.6]; o.v = [Math.cos(a) * f + vx * 0.15, Math.sin(a) * f + vy * 0.15, 0];
}
const planes = new Planes(bombs, scene); sun.layers.enableAll();
const wall = new Wall(ROWS - 1 + planes.balls.length); scene.add(wall.m);

// ---------- layout ----------
const NARROW = '(max-aspect-ratio: 1/1), (max-width: 820px) and (max-aspect-ratio: 5/4)'; // same condition as in style.css
let stirX = 0, stirY = 0, W, H, asp, hw, mob, L;
function resize() {
  W = innerWidth; H = innerHeight; asp = W / H; hw = 5 * asp; mob = matchMedia(NARROW).matches;
  const pr = Math.min(devicePixelRatio, 2, Math.sqrt(3.4e6 / (W * H))) * quality; R.setPixelRatio(budget ? clamp(Math.sqrt(budget / (W * H)) * quality, 0.6, PHONE ? Math.min(devicePixelRatio, 2.5) : 2) : Math.max(pr, 0.6)); R.setSize(W, H, false);
  cam.aspect = asp; cam.updateProjectionMatrix();
  pile.ax = mob ? [2.1, 1.15, 1.2] : [0.74, 2.45, 1.02]; planes.resize(W * R.getPixelRatio(), H * R.getPixelRatio(), hw, mob);
  const a = Math.min(1, asp / 1.6);
  root.style.setProperty('--text', '0px'); const copy = Math.max(...arts.map((e) => e.querySelector('.text').offsetHeight)); root.style.setProperty('--text', copy + 'px'); root.style.setProperty('--copy', copy + 14 + 'px');
  L = mob ? phone() : { act: [hw * 0.2, -0.15, 2.2], r: 2.35 * Math.max(0.8, a), q: [[hw * 0.60, 2.5, -1], [hw * 0.86, 2.95, -2], [hw * 1.28, 2.6, -3]], qr: [0.9, 0.66, 0.5], box: [hw * 0.70, -2.45, -0.5], bs: 0.40 * Math.max(0.72, a), tilt: 0.95 };
  wall.resize(hw); foam.resize(hw, H, R.getPixelRatio());
  measure();
}
// phones: the models take exactly the room the copy leaves free, whatever the screen height
function phone() {
  const u = H / 10, at = (x, y, z) => [(x / W * 2 - 1) * hw * (20 - z) / 20, (0.5 - y / H) * (20 - z) / 2, z], low = (e) => e.offsetTop + e.offsetHeight;
  const top = Math.max(...arts.map((e) => low(e.querySelector('h2')))) + 4, end = $('#pager').offsetTop - 10, F = Math.max(120, end - top), pad = W * 0.055;
  const r = Math.min(F * 0.44, W * 0.33), bh = Math.min(F * 0.62, W * 0.42), bw = bh * 0.76, left = W - pad * 0.6 - bw, x = Math.max(pad * 0.8 + r, Math.min(W * 0.42, left - r * 0.92)), y = top + r + (F - r * 2) * 0.8, bs = bh / u / 12.6;
  const h0 = low($('h1')), h1 = $('.lead').offsetTop, sc = Math.min(0.56, (h1 - h0) * 0.9 / u / 4.83 * 0.56); L0 = [sc, (0.5 - (h0 + h1) / 2 / H) * 10.5 - 0.3 * sc / 0.56];
  return { act: at(x, y, 2.2), r: r / u * 0.89, q: [at(W * 0.97, top - 52, -1), at(W * 1.08, top - 150, -2.5), [hw * 1.3, 6.6, -4]], qr: [0.5, 0.45, 0.4], box: at(left + bw / 2, end - bh / 2 + bs * 2 * u, -1), bs, tilt: 0.95 };
}
let L0 = [0.56, 0.1]; // hero pile on phones: scale and height
let Y = {}, quality = 1, budget = 0; // budget: how many pixels this device draws in time, measured behind the loader
function measure() { const t = (e) => e.getBoundingClientRect().top + scrollY; Y = { s: t($('#scents')), o: t($('#order')), h: innerHeight }; Y.step = (Y.o - innerHeight * 0.95 - Y.s) / 9; }

// ---------- scroll + pointer ----------
const lenis = CAP || STILL ? null : new Lenis({ lerp: 0.1, wheelMultiplier: 1, anchors: false }); window.__lenis = lenis;
const go = (y, d = 1.6) => (lenis ? lenis.scrollTo(y, { duration: d, easing: (t) => 1 - (1 - t) ** 3 }) : scrollTo(0, y));
const scentY = (i) => (i > 8 ? Y.o : Y.s + (i + 0.08) * Y.step);
// the scents behave like a carousel: a short push is enough, then the page settles on the next one
let aim = null, wheelT = 0, snapT = 0, dir = 1, touch = false, lastY = scrollY;
const here = (y) => (y - Y.s) / Y.step - 0.08;
const goScent = (i, d = 1) => { aim = clamp(i, 0, 9); go(scentY(aim), d); };
function settle() {
  const y = lenis.targetScroll, k = here(y); if ($('#pop').open || y < Y.s || y > Y.o - 4) return;
  const b = Math.floor(k), f = k - b, n = k > 8.02 ? (dir > 0 ? 9 : 8) : dir > 0 ? (f > 0.1 ? b + 1 : b) : f < 0.9 ? b : b + 1;
  if (Math.abs(scentY(clamp(n, 0, 9)) - y) > 2) goScent(n, 0.95);
}
if (lenis) {
  addEventListener('wheel', (e) => { if (e.ctrlKey || !e.deltaY) return; aim = null; wheelT = performance.now(); dir = Math.sign(e.deltaY); clearTimeout(snapT); snapT = setTimeout(settle, 90); }, { passive: true });
  addEventListener('touchstart', () => { touch = true; aim = null; clearTimeout(snapT); }, { passive: true });
  addEventListener('touchend', () => { touch = false; clearTimeout(snapT); snapT = setTimeout(settle, 160); }, { passive: true });
  addEventListener('scroll', () => { const y = scrollY; if (y !== lastY && performance.now() - wheelT > 1500 && aim === null) { dir = Math.sign(y - lastY); if (!touch) { clearTimeout(snapT); snapT = setTimeout(settle, 160); } } lastY = y; }, { passive: true });
}
const nowScent = () => (aim !== null ? aim : clamp(Math.round(here(scrollY)), 0, 8));
arrows.forEach((b) => b.addEventListener('click', () => goScent(nowScent() + +b.dataset.go)));
beads.forEach((b) => b.addEventListener('click', () => goScent(+b.dataset.i, 1 + Math.abs(+b.dataset.i - nowScent()) * 0.14)));
addEventListener('keydown', (e) => { if ($('#pop').open || !root.classList.contains('paging') || /INPUT|TEXTAREA/.test(e.target.tagName)) return; const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); goScent(nowScent() + d); } });
document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"]'); if (!a) return; e.preventDefault(); const h = a.hash; aim = null; go(h === '#order' ? Y.o : h === '#scents' ? scentY(0) : 0, 2.2); });
const ptr = { x: 0, y: 0, sx: 0, sy: 0, on: false, vx: 0, vy: 0, px: 0, py: 0, t: 0 };
addEventListener('pointermove', (e) => { ptr.x = (e.clientX / innerWidth) * 2 - 1; ptr.y = 1 - (e.clientY / innerHeight) * 2; ptr.on = e.pointerType !== 'touch' || e.buttons > 0; ptr.t = performance.now(); }, { passive: true });
addEventListener('pointerdown', (e) => { ptr.x = (e.clientX / innerWidth) * 2 - 1; ptr.y = 1 - (e.clientY / innerHeight) * 2; ptr.on = true; }, { passive: true });
addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') ptr.on = false; });
document.addEventListener('pointerleave', () => (ptr.on = false));

// ---------- frame ----------
const v = new THREE.Vector3(), v2 = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), M = new THREE.Matrix4(), E = new THREE.Euler(), S = new THREE.Vector3(), AY = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(1, 0, 0);
const line = SCENTS.map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), r: 0, on: false }));
const bgs = [HERO, ...SCENTS, HERO].map((s) => ({ bg: new THREE.Color(s.bg), ink: new THREE.Color(s.ink) })), cBg = new THREE.Color(HERO.bg), cInk = new THREE.Color(HERO.ink);
// foam over the hero runway: a band creeps in from below, takes the falling bombs, then sweeps up the frame. Above it is the hero, below it the first scent
const FOAM_P = [0.04, 0.15, 0.4, 0.8], FOAM_Y = [-7.6, -4.7, -3.5, 6.4], LIFT = 0.4, GONE = 0.8, under = (fy, z, r) => fy * (20 - z) / 15.8 - r; // under: highest place for a ball hidden below the band
const track = (x, X, Yv) => { if (x <= X[0]) return Yv[0]; for (let i = 1; i < X.length; i++) if (x < X[i]) return lerp(Yv[i - 1], Yv[i], (x - X[i - 1]) / (X[i] - X[i - 1])); return Yv.at(-1); };
const heroEl = $('.hero'); let cutO = 1, hexNow = '', formO = -1, leadO = 1, pageI = -1, time = 0, active = -2, lid = 1.62, lidT = 1.62, dip = 0, dipV = 0, landed = 0, hover = -1, lift = new Float32Array(9), tSm = 0, closed = false;

function frame(dt) {
  time += dt;
  const y = scrollY, vh = Y.h, heroLen = Y.s - vh * 0.35, p = clamp((y - vh * 0.06) / (heroLen - vh * 0.06)); // pour + foam
  const t = clamp((y - Y.s) / Y.step, -1, 9), fin = ss(Y.o - vh * 0.95, Y.o - vh * 0.08, y), T = t;
  // each scent holds for a while, then the hand-over runs
  const b = Math.floor(Math.max(0, T)), tE = T <= 0 ? 0 : b >= 9 ? 9 : b + ss(0.1, 0.98, T - b);
  const swapped = p > LIFT, fy = track(p, FOAM_P, FOAM_Y); root.classList.toggle('swapped', swapped); root.classList.toggle('end', y > Y.o + (mob ? 24 : 90));

  const le = STILL && swapped ? 0 : 1 - ss(0.05, 0.14, p); if (le !== leadO) { leadO = le; $('.lead').style.opacity = le; $('.hero-buy').style.opacity = le; $('.hero-buy').style.visibility = le < 0.05 ? 'hidden' : ''; } // gone before the lather reaches them
  const finX = ss(0, 0.5, fin), fo = ss(0.4, 0.85, fin); if (fo !== formO) { formO = fo; slotEl.style.opacity = fo; cap.style.opacity = fo; }

  // pointer in world units at z = 0
  ptr.sx = lerp(ptr.sx, ptr.x, 1 - Math.exp(-9 * dt)); ptr.sy = lerp(ptr.sy, ptr.y, 1 - Math.exp(-9 * dt));
  const wx = ptr.x * hw, wy = ptr.y * 5; if (dt > 0) { ptr.vx = lerp(ptr.vx, clamp((wx - ptr.px) / dt, -30, 30), 0.35); ptr.vy = lerp(ptr.vy, clamp((wy - ptr.py) / dt, -30, 30), 0.35); } ptr.px = wx; ptr.py = wy;
  cam.position.x = ptr.sx * 0.35; cam.position.y = ptr.sy * 0.22; cam.lookAt(0, 0, 0);

  // hero pile
  const heroOn = p < GONE;
  if (heroOn) {
    const sc = mob ? L0[0] : clamp(asp / 1.9, 0.7, 1) * 1.08; pile.s = sc; pile.centre = [Math.sin(time * 0.3) * 0.25, (mob ? L0[1] : -1.15) / sc + Math.sin(time * 0.5) * 0.12, -1];
    pile.ptr = ptr.on ? { x: wx / sc, y: wy / sc, vx: ptr.vx / sc, vy: ptr.vy / sc, r: 1.15 } : null;
    const pour = p < 0.03 ? 0 : (p - 0.03) / 0.62; if (pour <= 0) pile.order(); pile.step(Math.min(dt, 1 / 30), pour);
    for (const o of pile.b) { const z = o.p[2] * pile.s, r = o.r * pile.s; o.k = p < 0.06 ? 1 : ss(-r * 0.9, r * 0.35, o.p[1] * pile.s - fy * (20 - z) / 15.8); } // whatever sinks past the middle of the band has dissolved
  }
  const cut = p > LIFT ? clamp(0.5 - fy / 7.9, 0, 1) : 1; if (cut !== cutO) { cutO = cut; heroEl.style.clipPath = cut < 1 ? `inset(0 0 ${((1 - cut) * 100).toFixed(2)}% 0)` : ''; heroEl.style.visibility = cut <= 0 ? 'hidden' : ''; } // the band wipes the title away
  foam.update(R, dt, time, fy, p > 0.04 && p < GONE, ptr.on ? { x: wx * 0.79, y: wy * 0.79, vx: ptr.vx, vy: ptr.vy } : null);
  if (heroOn && dt) { const top = fy + RIM - 0.6; for (const o of pile.b) { const yw = o.p[1] * pile.s * 0.75, below = yw < top; if (below && o.free && !o.below && o.v[1] < -2 && top > -5) { foam.hit(o.p[0] * pile.s * 0.75, top, o.r); burst(o.p[0] * pile.s * 0.75, top, o.r); } o.below = below; } }

  // box
  const spot = $('#boxSpot').getBoundingClientRect(), bx = ((spot.left + spot.width / 2) / W * 2 - 1) * hw, by = (1 - (spot.top + spot.height / 2) / H * 2) * 5, uw = spot.width / W * 2 * hw, uh = spot.height / H * 10;
  const bsF = Math.min(uw / (SIZE * 1.2), uh / 13.4), away = Math.max(0, 1 - ss(Y.s - vh * 0.35, Y.s + vh * 0.02, y));
  dipV += (-dip * 130 - dipV * 13) * dt; dip += dipV * dt;
  const lidA = clamp(lid / 1.62);
  const bs = lerp(L.bs, bsF, fin), tilt = lerp(L.tilt, 0.95, fin) + (fin ? -ptr.sy * 0.08 * fin : 0);
  box.g.visible = swapped; box.g.position.set(lerp(L.box[0], bx, finX) + (mob ? away * 3.4 : 0), Math.min(lerp(L.box[1], by - bsF * 2.2 * lidA, fin) - (mob ? 0 : away * 5) + dip * bs, p < GONE ? under(fy, -1, bs * 6.5) : 1e3), lerp(L.box[2], -1, fin)); box.g.scale.setScalar(bs);
  box.g.rotation.set(tilt, lerp(-0.22, 0.0, fin) + ptr.sx * 0.1, 0, 'XYZ'); lid = lerp(lid, lidT, 1 - Math.exp(-4.2 * dt)); box.setLid(lid); box.g.updateMatrixWorld(true);
  const bq = box.g.quaternion;

  // line-up: queue along an arc, active one up front, finished ones hop into their wells
  if (Math.floor(tE + 0.04) !== landed) { if (tE + 0.04 > landed && swapped) dipV = -5; landed = Math.floor(tE + 0.04); }
  if (fin > 0.9 && !closed && ptr.on) { hover = -1; let best = 1e9; for (let i = 0; i < 9; i++) { v.copy(line[i].p).project(cam); const d = Math.hypot((v.x - ptr.x) * asp, v.y - ptr.y) * 5; if (d < bs * 1.1 && d < best) { best = d; hover = i; } } } else hover = -1;
  for (let i = 0; i < 9; i++) {
    const o = line[i], s = i - tE; lift[i] = lerp(lift[i], hover === i ? 1 : 0, 1 - Math.exp(-10 * dt));
    o.on = swapped && s < 3.6;
    // resting pose in front of the viewer: topping tilted towards the camera, slow turn, follows the cursor
    E.set(0.98 - ptr.sy * 0.3, 0, -0.3 - ptr.sx * 0.25, 'XYZ'); q.setFromEuler(E).multiply(q2.setFromAxisAngle(AY, time * 0.22 + i * 2 - s * 1.6));
    if (s >= 0) {
      const k = Math.min(Math.floor(s), 2), f = Math.min(1, s - k), P = [L.act, ...L.q], rr = [L.r, ...L.qr];
      o.p.set(lerp(P[k][0], P[k + 1][0], f), lerp(P[k][1], P[k + 1][1], f), lerp(P[k][2], P[k + 1][2], f)); if (!k) { o.p.x += Math.sin(f * Math.PI) * 0.3; o.p.y -= Math.sin(f * Math.PI) * 0.25; }
      o.r = lerp(rr[k], rr[k + 1], k ? f : ss(0, 1, f)); o.p.y += Math.sin(time * 0.9 + i * 1.7) * 0.07;
      if (!i) { const f0 = ss(LIFT + 0.04, 0.92, p); o.p.z -= (1 - f0) * 5; o.p.y -= (1 - f0) * 1.6; }
      if (p < GONE) o.p.y = Math.min(o.p.y, under(fy, o.p.z, o.r)); o.q.copy(q);
    } else {
      const f = clamp(-s), fp = f * f * (3 - 2 * f); v.set(...slot(i)); v.y += lift[i] * 0.95; v.applyMatrix4(box.g.matrixWorld);
      v2.set(0, 1, 0).applyQuaternion(bq); const hop = Math.pow(1 - f, 1.2) * ss(0, 0.55, f) * 2.6; // come down into the well along the box's own up axis
      v.addScaledVector(v2, hop); o.p.set(L.act[0], L.act[1], L.act[2]).lerp(v, ss(0, 0.8, f)); if (f >= 1) o.p.copy(v);
      o.r = lerp(L.r, bs * 0.985, ss(0.02, 0.8, f)); q2.copy(bq).multiply(new THREE.Quaternion().setFromAxisAngle(AY, i * 1.1 + lift[i] * 0.8)); o.q.copy(q).slerp(q2, fp);
    }
    const px = (o.on ? o.r : 0) * H * 2 / (20 - o.p.z) * R.getPixelRatio(), B = bombs[i], big = px > (B.hi.visible ? 140 : 160); B.hi.visible = big; // swap models by size on screen
    M.compose(o.p, o.q, S.setScalar(o.on ? o.r : 0)); core.setMatrixAt(i, M); if (big) { B.hi.setMatrixAt(0, M); B.hi.instanceMatrix.needsUpdate = true; M.makeScale(0, 0, 0); } B.setMatrixAt(0, M);
  }
  // hero instances
  for (const b of bombs) { b.count = 1; if (b.mid) b.mid.count = 0; }
  if (heroOn) pile.b.forEach((o, n) => { if (!o.k) { core.setMatrixAt(9 + n, M.makeScale(0, 0, 0)); return; } const i = n % 9, j = Math.floor(n / 9); M.compose(v.set(o.p[0], o.p[1], o.p[2]).multiplyScalar(pile.s), q.set(...o.q), S.setScalar(o.r * o.k * pile.s)); const px = o.r * pile.s * H * 2 / (20 - o.p[2] * pile.s) * R.getPixelRatio(), B = bombs[i], m = B.mid && px > 150 ? B.mid : B; m.setMatrixAt(m.count, M); m.geometry.attributes.aRow.setX(m.count++, 9 + n); core.setMatrixAt(9 + n, M); }); core.count = heroOn ? 9 * (1 + HERO_PER) : 9; core.instanceMatrix.needsUpdate = true;
  for (const b of bombs) for (const m of [b, b.mid]) if (m) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.geometry.attributes.aRow.needsUpdate = true; }
  occlusion(heroOn);
  wall.u.uC.value.copy(cInk).multiplyScalar(0.55); wall.u.uO.value = 0.34; foam.shade.copy(cBg).multiplyScalar(0.8);
  planes.update(R, scene, cam, time, dt, p < 0.5, ss(0.02, 0.4, p) * 1.0, ptr); uHz.value.set(cBg.r, cBg.g, cBg.b, 0.42);
  wall.draw(R, [...balls.map((d, i) => (i < 9 && i - tE < -0.35 ? NONE : d)), ...planes.balls], RAY);

  // cursor stirs soap bubbles out of the pile
  if (heroOn && p < 0.3 && dt) {
    const run = Math.hypot(wx - stirX, wy - stirY), speed = run / dt; heat = lerp(heat, ptr.on ? clamp(speed / 16) : 0, 1 - Math.exp(-(speed / 16 > heat ? 7 : 1.6) * dt));
    if (ptr.on && run < 9) { const gap = lerp(0.28, 0.12, heat); sd += run; for (let k = 0; sd > gap && k < 12; k++, sd -= gap) { const f = Math.random(); blow(lerp(stirX, wx, f) * 0.86, lerp(stirY, wy, f) * 0.86, ptr.vx, ptr.vy, heat, 0.3 + heat * 0.5); } sd = Math.min(sd, gap); } // spread along the whole stroke
    if (hello > 0) { hello -= dt; if (Math.random() < dt * 34) blow((Math.random() * 2 - 1) * Math.min(hw * 0.6, 4.2), -2.6 + Math.random() * 3, 0, 9, 0.8); } // the pile breathes out a few when the page opens
  } stirX = wx; stirY = wy;
  stir.forEach((o, i) => {
    o.t += dt; let s = 0;
    if (o.t < o.l && heroOn) {
      const f = Math.exp(-1.5 * dt); o.v[0] = o.v[0] * f + Math.sin(time * 1.3 + i) * 0.5 * dt; o.v[1] = o.v[1] * f + 0.75 * dt; const dx = o.p[0] - wx * 0.86, dy = o.p[1] - wy * 0.86, d = Math.hypot(dx, dy); if (ptr.on && d < 1 && d > 0.01) { const g = (1 - d) * 9 * dt / d; o.v[0] += dx * g; o.v[1] += dy * g; }
      for (let c = 0; c < 2; c++) o.p[c] += o.v[c] * dt; s = o.s * (1 - Math.exp(-o.t * 9)) * (o.t > o.l - 0.12 ? 1 + (o.t - o.l + 0.12) * 4 : 1); // swells a touch, then it is gone
    }
    M.compose(v.set(...o.p), q.identity(), S.setScalar(s)); bub.setMatrixAt(90 + i, M);
  });

  // bubbles: some ride the lather, some drift past the bombs
  for (let i = 0; i < bubs.length; i++) {
    const o = bubs[i]; let s = o.s, X, Yy, Z;
    if (o.t < 1.6) { o.t += dt; o.v[1] -= 7 * dt; for (let c = 0; c < 2; c++) o.b[c] += o.v[c] * dt; X = o.b[0]; Yy = o.b[1]; Z = 4.9; s = (0.05 + o.s * 0.5) * Math.min(1, (1.6 - o.t) * 4) * (p < 0.5 ? 1 : 0); }
    else if (o.foam) { const u = (o.y + time * 0.035 * o.sp) % 1; X = o.x * hw * 0.85 + Math.sin(time * o.sp + o.ph) * 0.2; Yy = fy + RIM - 0.5 + u * 3.6; Z = 4 + o.z * 0.5; s *= foam.m.visible ? Math.sin(Math.PI * Math.min(1, u * 1.02)) * ss(0.06, 0.16, p) : 0; }
    else { const u = (o.y + time * 0.04 * o.sp) % 1; X = o.x * hw + Math.sin(time * o.sp * 0.8 + o.ph) * 0.35; Yy = -6 + u * 12; Z = o.z; s *= 0.75 * ss(0.8, 1, p) * (1 - fin * 0.55); }
    M.compose(v.set(X, Yy, Z), q.identity(), S.setScalar(s)); bub.setMatrixAt(i, M);
  }
  bub.instanceMatrix.needsUpdate = true; bub.userData.uT.value = time; bub.userData.uH.value = H * R.getPixelRatio();

  sun.target.position.set(0, swapped ? -0.5 : 0, 0); sun.position.copy(SUN).multiplyScalar(1.25).add(sun.target.position); box.floor.material.opacity = 0.26;

  // page colours + copy
  const a = swapped ? Math.min(9, Math.round(tE)) : -1; let ci = swapped ? a + 1 : 0; if (fin > 0.5 || a === 9) ci = 10;
  const ck = p > LIFT && p < 0.5 ? 1 : 1 - Math.exp(-4.5 * dt); cBg.lerp(bgs[ci].bg, ck); cInk.lerp(bgs[ci].ink, ck);
  const hx = cBg.getHexString() + cInk.getHexString(); if (hx !== hexNow) { hexNow = hx; root.style.setProperty('--bg', '#' + hx.slice(0, 6)); root.style.setProperty('--ink', '#' + hx.slice(6)); }
  const show = swapped && a < 9 && p > 0.72 && t < 8.6 ? a : -1; if (show !== active) { active = show; arts.forEach((e, i) => { e.classList.toggle('on', i === show); e.inert = i !== show; }); }
  root.classList.toggle('paging', show >= 0); if (show >= 0 && show !== pageI) { pageI = show; $('#pageNow').textContent = show + 1; beads.forEach((b, i) => { b.classList.toggle('now', i === show); if (i === show) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); arrows[0].disabled = show === 0; }
  caption(); R.render(scene, cam);
}

// nearest neighbours per ball → data texture for the occlusion shader
const NONE = { x: 0, y: 0, z: 0, r: 0 }, balls = Array.from({ length: ROWS - 1 }, () => ({ x: 0, y: 0, z: 0, r: 0, c: null })), D = [];
function occlusion(heroOn) {
  for (let i = 0; i < 9; i++) { const o = line[i], d = balls[i]; d.x = o.p.x; d.y = o.p.y; d.z = o.p.z; d.r = o.on ? o.r : 0; d.c = fizz[i]; }
  pile.b.forEach((o, n) => { const d = balls[9 + n]; d.x = o.p[0] * pile.s; d.y = o.p[1] * pile.s; d.z = o.p[2] * pile.s; d.r = heroOn ? o.r * o.k * pile.s : 0; d.c = fizz[n % 9]; });
  const put = (row, k, d) => { let a = (row * K * 2 + k) * 4; if (!d) { nbData[a + 3] = 0; return; } nbData[a] = d.x; nbData[a + 1] = d.y; nbData[a + 2] = d.z; nbData[a + 3] = d.r; a += K * 4; nbData[a] = d.c.r; nbData[a + 1] = d.c.g; nbData[a + 2] = d.c.b; };
  for (let i = 0; i < ROWS - 1; i++) {
    const a = balls[i]; D.length = 0;
    if (a.r) for (let j = 0; j < ROWS - 1; j++) { const b = balls[j]; if (j === i || !b.r) continue; const g = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - a.r - b.r; if (g < b.r * 2.5) D.push([g / b.r, b]); }
    D.sort((x, y) => x[0] - y[0]); for (let k = 0; k < K; k++) put(i, k, D[k]?.[1]);
  }
  for (let k = 0; k < 9; k++) put(ROWS - 1, k, balls[k].r ? balls[k] : null);
  nbTex.needsUpdate = true;
}

// ---------- order ----------
let capI = -2;
function caption() { const i = closed ? -3 : hover; if (i === capI) return; capI = i; cap.textContent = i >= 0 ? `${SCENTS[i].name.join(' ')}. ${SCENTS[i].line}` : closed ? '' : 'All nine, packed by hand.'; document.body.style.cursor = i >= 0 ? 'pointer' : ''; }
$('.box-side').addEventListener('click', () => { if (hover >= 0) goScent(hover, 2); });
// the same form lives in the last section and in the popup
function orderForm(slotN, { sent, again, againText, title }) {
  slotN.append($('#buyForm').content.cloneNode(true)); const f$ = (x) => slotN.querySelector(x), form = f$('form'), done = f$('.done'), err = f$('[data-err]'); let qty = 1; if (againText) f$('[data-again]').textContent = againText; if (title) done.querySelector('h2').textContent = title;
  form.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => { qty = clamp(qty + +b.dataset.d, 1, 12); f$('[data-qty]').textContent = qty; f$('[data-total]').textContent = '€' + (qty * PRICE).toLocaleString('en'); }));
  f$('[data-gift]').addEventListener('change', (e) => { f$('[data-note]').hidden = !e.target.checked; measure(); });
  form.addEventListener('input', (e) => { e.target.classList.remove('bad'); err.textContent = ''; });
  form.addEventListener('submit', (e) => {
    e.preventDefault(); const f = form.elements, N = ['name', 'email', 'address'], bad = N.filter((n) => !f[n].value.trim() || !f[n].checkValidity()); N.forEach((n) => f[n].classList.toggle('bad', bad.includes(n)));
    if (bad.length) { err.textContent = { name: 'Add your name so we know who to send it to.', email: 'Check the email address, it looks incomplete.', address: 'Add an address for the delivery.' }[bad[0]]; f[bad[0]].focus(); return; }
    form.hidden = true; done.hidden = false; f$('[data-done]').textContent = `Thank you, ${f.name.value.trim().split(/\s+/)[0]}. ${qty > 1 ? qty + ' boxes are' : 'Your box is'} reserved. We’ll write to ${f.email.value.trim()} to confirm delivery and payment.`; done.focus({ preventScroll: true }); sent?.();
  });
  const reset = () => { done.hidden = true; form.hidden = false; }; f$('[data-again]').addEventListener('click', () => { again?.(); reset(); }); return reset;
}
orderForm(slotEl, { sent: () => { closed = true; lidT = 0; }, again: () => { closed = false; lidT = 1.62; } });
const pop = $('#pop'), popReset = orderForm($('#popSlot'), { againText: 'Back to the bombs', title: 'Your box is reserved', again: () => pop.close() });
document.addEventListener('click', (e) => { if (e.target.closest('[data-buy]')) { pop.showModal(); pop.focus(); lenis?.stop(); root.classList.add('locked'); } });
pop.addEventListener('click', (e) => { if (e.target === pop || e.target.closest('.close')) pop.close(); });
pop.addEventListener('close', () => { popReset(); lenis?.start(); root.classList.remove('locked'); });

// ---------- run ----------
addEventListener('resize', resize); resize(); document.fonts.ready.then(measure); new ResizeObserver(measure).observe($('main'));
if (CAP || STILL) for (let i = 0; i < 260; i++) { pile.centre = [0, mob ? L0[1] / L0[0] : -0.75, -1]; pile.step(1 / 60, 0); }
// warm-up behind the loader: upload every texture and model, build every shader, so nothing hitches while scrolling
{
  const raf = () => new Promise((r) => (document.hidden || CAP ? setTimeout(r, 0) : requestAnimationFrame(() => r()))); let k = 0;
  await soon(Promise.all(photos.map(([, p]) => p.then(() => progress(64 + (++k / photos.length) * 14)))), 20000);
  for (const [t] of photos) { R.initTexture(t); await raf(); } R.initTexture(noiseTex); progress(82);
  const all = []; scene.traverse((o) => all.push([o, o.visible, o.frustumCulled])); for (const [o] of all) { o.visible = true; o.frustumCulled = false; } M.makeScale(0.01, 0.01, 0.01); for (const b of bombs) for (const m of [b, b.hi, b.mid]) if (m) for (let i = 0; i < m.count; i++) m.setMatrixAt(i, M);
  { const bake = new Bake(R, noiseTex, PHONE ? 448 : 896); for (const [i, s] of SCENTS.entries()) { bombs[i].material.userData.skin(await bake.run(i, s, raf)); progress(82 + i * 0.6); } bake.done(); }
  foam.update(R, 0, 0, 0, true, null); await R.compileAsync(scene, cam); progress(88);
  const each = (b, v) => { b.visible = b.hi.visible = v; if (b.mid) b.mid.visible = v; }; for (const b of bombs) each(b, false); R.render(scene, cam); planes.update(R, scene, cam, 0, 0, true, 0, ptr); R.render(scene, cam); await raf();
  for (const [i, b] of bombs.entries()) { each(b, true); R.render(scene, cam); each(b, false); progress(89 + i * 1.2); await raf(); }
  for (const [o, v, f] of all) { o.visible = v; o.frustumCulled = f; } foam.update(R, 0, 0, 0, false, null);
  if (!CAP) { // render the settled pile at two sizes, read the cost per pixel off the difference, then take as many pixels as fit into a frame
    const gl = R.getContext(), px = new Uint8Array(4), keep = structuredClone(pile.b), t0 = time, yb = scrollY, pr = R.getPixelRatio(); scrollTo(0, 0); planes.born = 9; pile.centre = [0, mob ? L0[1] / L0[0] : -1.1, -1]; for (let i = 0; i < 150; i++) { pile.step(1 / 60, 0); if (i % 30 === 29) await raf(); }
    const cost = async (k) => { R.setPixelRatio(pr * k); const t = []; for (let j = 0; j < 5; j++) { const a = performance.now(); for (let i = 0; i < 3; i++) frame(0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push((performance.now() - a) / 3); await raf(); } return t.sort((a, b) => a - b)[1]; };
    await cost(1); const big = await cost(1), small = await cost(0.5), P = W * H * pr * pr, per = Math.max(1e-7, (big - small) / (P * 0.75)), base = Math.max(0, big - per * P);
    budget = clamp((12.8 - base) / per, 0.6 * P, PHONE ? 2.2e6 : 6.2e6); root.dataset.bench = `${big.toFixed(1)} ${small.toFixed(1)} ${(budget / 1e6).toFixed(2)}`;
    pile.b = keep; time = t0; planes.born = 0; scrollTo(0, yb); resize(); await raf(); progress(99.5);
  }
  if (!CAP) { const y0 = scrollY; for (const y of [Y.s - Y.h * 0.5, Y.s + Y.step * 3.5, Y.o, y0]) { scrollTo(0, y); frame(0); await raf(); } } // and a real look at the scenes further down
  progress(100); if (!CAP) await new Promise((r) => setTimeout(r, 450));
}
let last = performance.now(), acc = 0, cnt = 0, born = last, slow = 0, adapt = true;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; lenis?.raf(now); frame(dt);
  if (adapt && document.visibilityState === 'visible' && now - born > 2500) { acc += dt; if (++cnt === 90) { const ms = (acc / 90) * 1000; if (slow && ms > slow * 0.93) { quality /= 0.86; resize(); adapt = false; } // fewer pixels did not help: the GPU is not the brake, give them back
    else if (ms > 19.5 && quality > 0.6) { quality *= 0.86; slow = ms; resize(); } else slow = 0; acc = cnt = 0; } } // drop resolution on slow GPUs
  requestAnimationFrame(loop);
}
if (CAP) window.__cap = { step: (y, dt = 1 / 60, n = 1) => { scrollTo(0, y); for (let i = 0; i < n; i++) frame(dt); }, Y, at: (i, f = 0) => Y.s + (i + f) * Y.step, get m() { return Y; }, ptr, info: () => R.info.render, R, scene, bombs, sun, cam };
else { hello = STILL ? 0 : 2.6; requestAnimationFrame(loop); }
root.classList.add('ready');
