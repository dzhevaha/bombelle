import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SCENTS } from './scents.js';
import { noise, fbm, rng, photo } from './noise.js';
import { PETAL, SEPAL, OAT } from './outlines.js';
import { SLOPE, HI } from './bake.js';

// Every bomb is a pressed-powder ball (mould seam, chips, grain in the shader) plus real toppings merged into one geometry.
// Material ids in aMat: 0 powder, 1 petal, 2 gold, 3 crystal, 4 matte bits, 5 glossy, 6 oat flake, 7 cacao nib, 8 green leaf
export const K = 9;        // neighbours that occlude each ball
export const HERO_PER = 5; // copies of each scent in the hero pile
export const ROWS = 9 + 9 * HERO_PER + 1; // last row belongs to the box; row number ROWS stays empty: for bombs that touch nobody

const TOPS = ['sepal', 'petal', 'orange', 'oat', 'fig', null, null, 'nib', 'gold'], blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.needsUpdate = true;
const powderTex = photo('/powder.webp'), tops = TOPS.map((n) => (n ? photo(`/${n}.webp`, true) : blank)); powderTex.anisotropy = 2; for (const t of tops) if (t !== blank) t.anisotropy = 8;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const col = (h) => new THREE.Color(h);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// honey drip and cream dip edges: the same curves live in the shader
const drip = (ph) => 0.86 + 0.2 * Math.sin(3 * ph + 1) + 0.13 * Math.sin(5 * ph + 2.1) + 0.07 * Math.sin(9 * ph);
const dip = (ph) => 1.12 + 0.07 * Math.sin(2 * ph + 0.6) + 0.05 * Math.sin(5 * ph);

// strawberry: seeds sit in dimples along a golden spiral, none under the leaves
const SEEDS = Array.from({ length: 168 }, (_, k) => { const y = 1 - (2 * (k + 0.5)) / 168, f = k * 2.39996, s = Math.sqrt(1 - y * y); return [Math.acos(y) + 0.02 * Math.sin(k * 7.3), f + 0.03 * Math.sin(k * 3.1), V(s * Math.cos(f), y, s * Math.sin(f))]; }).filter((s) => s[0] > 0.36);
function radius(i, d) {
  if (i === 0) { const th = Math.acos(Math.min(1, Math.max(-1, d.y))); return 1 + 0.016 * fbm(d.x * 1.5, d.y * 1.5 + 9, d.z * 1.5, 3) - 0.09 * Math.exp(-((th / 0.3) ** 2)) + 0.02 * Math.exp(-(((th - 0.75) / 0.4) ** 2)) - 0.035 * sstep(1.5, 2.5, th) + 0.05 * Math.exp(-(((Math.PI - th) / 0.45) ** 2)); }
  let r = 1 + 0.02 * fbm(d.x * 1.7 + i * 7, d.y * 1.7, d.z * 1.7, 3);
  r -= 0.07 * sstep(0.2, 0.42, fbm(d.x * 3.1 + 11 * i, d.y * 3.1 + 5, d.z * 3.1, 2));
  const th = Math.acos(Math.min(1, Math.max(-1, d.y))), ph = Math.atan2(d.z, d.x);
  if (i === 3) r += 0.035 * (1 - sstep(drip(ph) - 0.09, drip(ph), th));
  if (i === 7) r += 0.025 * (1 - sstep(dip(ph) - 0.06, dip(ph), th));
  if (i === 2) r -= 0.05 * (1 - sstep(0.62, 0.7, th));
  if (i === 4) r -= 0.045 * (1 - sstep(0.6, 0.68, th));
  return r;
}

// ---- pieces ----------------------------------------------------------------------------------------------
// Everything exists twice: `hi` for the bomb on stage, `lo` for the pile and the queue. The random sequence is the same, so both look alike.
const grid = (nu, nv, f) => { // sheet of (nu+1)(nv+1) points, f(u, v) -> [x, y, z, s, t]
  const P = [], U = [], I = []; for (let b = 0; b <= nv; b++) for (let a = 0; a <= nu; a++) { const q = f(a / nu, b / nv); P.push(q[0], q[1], q[2]); U.push(q[3] ?? 0, q[4] ?? 0); if (a < nu && b < nv) { const k = b * (nu + 1) + a, l = k + nu + 1; I.push(k, l, k + 1, k + 1, l, l + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
};
const weld = (g) => { const uv = g.attributes.uv; if (uv) g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4); g.computeVertexNormals(); return g; };
// a chunk cut by planes with slightly worn edges: salt crystals, cacao nibs, crumbs
function chunk(r, d, cubic, worn = 0.05, rough = 0) {
  const pl = [], rnd = () => V(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
  if (cubic) { const s = [0.8 + r() * 0.4, 0.55 + r() * 0.5, 0.7 + r() * 0.4]; [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((a, k) => { for (const e of [1, -1]) pl.push([V(...a).multiplyScalar(e).addScaledVector(rnd(), 0.09).normalize(), s[k] * (0.85 + r() * 0.2)]); }); for (let k = 0; k < 3; k++) pl.push([rnd(), 0.82 + r() * 0.3]); }
  else for (let k = 0; k < 13; k++) pl.push([rnd(), 0.62 + r() * 0.34]);
  const g = weld(new THREE.IcosahedronGeometry(1, d)), p = g.attributes.position, v = V(), o = r() * 50;
  for (let j = 0; j < p.count; j++) { v.fromBufferAttribute(p, j).normalize(); let s = 0; for (const [n, h] of pl) { const c = v.dot(n); if (c > 0.02) s += Math.pow(c / h, 1 / worn); } let R = Math.min(1.5, Math.pow(s, -worn)); if (rough) R *= 1 + rough * (noise(v.x * 3 + o, v.y * 3, v.z * 3) + 0.5 * noise(v.x * 7 + o, v.y * 7, v.z * 7)); p.setXYZ(j, v.x * R, v.y * R, v.z * R); }
  g.computeVertexNormals(); return g;
}
const oat = (hi, r) => { const n = [18, 24, 72][hi], q = r() * 72 | 0, bend = (r() - 0.5) * 0.5; return grid(n, [5, 7, 14][hi], (u, w) => { // top from the middle to the rim, then the underside
  const k = Math.round(u * 72) % 72, top = w < 0.62, s = top ? w / 0.62 : (1 - w) / 0.38, f = u * 6.28318, R = OAT[k] * s, x = Math.cos(f) * R, z = Math.sin(f) * R, edge = Math.pow(Math.max(0, 1 - s ** 5), 0.5), y = (top ? 0.12 : -0.05) * edge - (top ? 0.07 * Math.exp(-((z / 0.12) ** 2)) * (1 - s * s) : 0) + bend * x * x * 0.4 + 0.02 * noise(x * 3 + q, z * 3, 1);
  return [x, y, -z * 0.71, x * 0.49 + 0.5, z * 0.49 + 0.5]; }); };
const bud = (a, b) => weld(grid(a, b, (u, w) => { const f = u * 6.28318, y = w * 2 - 1, pr = Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, 0.02 + w * 0.97))), 0.55) * (0.5 - 0.17 * w + 0.1 * Math.exp(-(((w - 0.86) / 0.1) ** 2))), rib = 1 + 0.09 * Math.cos(f * 7) * Math.sin(w * Math.PI); return [Math.cos(f) * pr * rib, Math.sin(f) * pr * rib, y * 0.95]; }));
const leaf = (hi, r) => { const o = r() * 40; return grid([14, 28, 56][hi], [4, 7, 16][hi], (u, w) => { const f = u * 6.28318, cx = Math.cos(f), cy = Math.sin(f), R = w * (0.72 + 0.75 * noise(cx * 1.2 + o, cy * 1.2, 2) + 0.09 * noise(cx * 4 + o, cy * 4, 4) + 0.07 * noise(cx * 16 + o, cy * 16, 5)), x = cx * R, z = cy * R; // torn rim, crumpled sheet
  return [x, 0.2 * noise(x * 1.6 + o, z * 1.6, 1) + 0.07 * Math.abs(noise(x * 5 + o, z * 5, 3)) + 0.02 * noise(x * 14, z * 14 + o, 7), z, x * 0.5 + o, z * 0.5]; }); };
// a rose petal laid over the ball: r0 = distance from the pole, a = direction, cup = how much it rises
function petal(i, hi, d, a, r0, l, w, lift, cup, j) {
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d), v = V(), ca = Math.cos(a), sa = Math.sin(a);
  return grid([7, 12, 26][hi], [8, 16, 34][hi], (u, t) => {
    const k = t * 40, n = Math.min(39, k | 0), f = k - n, lt = PETAL[n][0] * (1 - f) + PETAL[n + 1][0] * f, rt = PETAL[n][1] * (1 - f) + PETAL[n + 1][1] * f, x = lt + (rt - lt) * u, X = x * w, Z = r0 + t * l;
    const px = ca * Z - sa * X, pz = sa * Z + ca * X, th = Math.hypot(px, pz); v.set(th > 1e-5 ? (Math.sin(th) * px) / th : 0, Math.cos(th), th > 1e-5 ? (Math.sin(th) * pz) / th : 0).applyQuaternion(q);
    const roll = Math.pow(Math.max(0, t - 0.72) / 0.28, 2) * 0.05, ruf = 0.02 * noise(x * 2.2 + j * 7, t * 3.1, j) * (0.3 + t), h = lift + cup * t * t + x * x * w * 0.22 * (0.4 + cup * 5) + x * 0.018 - roll * (1 - cup * 3) + ruf;
    v.multiplyScalar(radius(i, v) + Math.max(0.004, h)); return [v.x, v.y, v.z, x * 0.49 + 0.5, 0.01 + t * 0.98]; });
}

// a leaf of the strawberry crown: lies on the shoulder, then its tip curls away
function sepal(i, hi, d, a, l, w, lift, curl, bend, j) {
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d), v = V(), ca = Math.cos(a), sa = Math.sin(a);
  return grid([6, 8, 14][hi], [10, 18, 36][hi], (u, t) => {
    const k = t * 40, n = Math.min(39, k | 0), f = k - n, lt = SEPAL[n][0] * (1 - f) + SEPAL[n + 1][0] * f, rt = SEPAL[n][1] * (1 - f) + SEPAL[n + 1][1] * f, x = lt + (rt - lt) * u, X = x * w + bend * t * t, Z = 0.02 + t * l;
    const px = ca * Z - sa * X, pz = sa * Z + ca * X, th = Math.hypot(px, pz); v.set((Math.sin(th) * px) / th, Math.cos(th), (Math.sin(th) * pz) / th).applyQuaternion(q);
    const h = lift + 0.05 * Math.sin(Math.min(1, t * 1.6) * Math.PI) + curl * Math.max(0, t - 0.45) ** 2 * 3.3 + Math.abs(x) * w * 0.38 + 0.018 * noise(x * 1.6 + j * 5, t * 4, j);
    v.multiplyScalar(radius(i, v) + Math.max(0.006, h)); return [v.x, v.y, v.z, x * 0.49 + 0.5, 0.01 + t * 0.98]; });
}

function tag(g, mat, c, base, size) {
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  const p = g.attributes.position, n = p.count, C = new Float32Array(n * 3), M = new Float32Array(n).fill(mat), k = col(c), U = new Float32Array(n * 2), d = base && base.clone().normalize();
  for (let j = 0; j < n; j++) { // darker where it touches the powder
    let o = 1; if (base) { const h = ((p.getX(j) - base.x) * d.x + (p.getY(j) - base.y) * d.y + (p.getZ(j) - base.z) * d.z) / size; o = 0.42 + 0.58 * sstep(-0.35, 0.75, h); }
    C[j * 3] = k.r * o; C[j * 3 + 1] = k.g * o; C[j * 3 + 2] = k.b * o;
  }
  if (g.attributes.uv && (mat === 1 || mat === 2 || mat === 6 || mat === 8)) U.set(g.attributes.uv.array); else if (mat === 7) for (let j = 0; j < n; j++) { U[j * 2] = (p.getX(j) + p.getY(j) * 0.6) * 1.6; U[j * 2 + 1] = (p.getZ(j) - p.getY(j) * 0.6) * 1.6; }
  for (const a of Object.keys(g.attributes)) if (!['position', 'normal'].includes(a)) g.deleteAttribute(a);
  g.setAttribute('aUv', new THREE.BufferAttribute(U, 2)); g.setAttribute('aCol', new THREE.BufferAttribute(C, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(M, 1));
  return g;
}

function toppings(i, hi) {
  const r = rng(100 + i * 13), out = [], spots = [], TAU = 6.2832, pick = (a) => a[(r() * a.length) | 0], pool = (n, f) => { const q = rng(900 + i * 31); return Array.from({ length: n }, () => f(q)); };
  // put a piece on the surface: th from the pole, ph around it, aligned to the normal, spun and tilted
  const put = (g, m, c, th, ph, lift, spin, tilt, s, foot = 1) => {
    const d = V(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)), b = d.clone().multiplyScalar(radius(i, d));
    const q = new THREE.Quaternion().setFromUnitVectors(UP, d).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, spin, tilt * 0.6, 'YXZ')));
    out.push(tag(g.clone().applyMatrix4(new THREE.Matrix4().compose(d.clone().multiplyScalar(b.length() + lift), q, V(s, s, s))), m, c, foot < 0 ? null : b, s * foot)); if (foot > 0) spots.push([b, s * foot]);
  };
  const crumbs = pool(6, (q) => chunk(q, [0, 1, 4][hi], false, 0.07, 0.22));
  if (i === 0) { // strawberry: golden seeds, a crown of leaves and a short stalk
    const s = weld(grid([6, 8, 22][hi], [4, 6, 16][hi], (u, w) => { const t = w * Math.PI, f = u * TAU, k = Math.sin(t) * (1 - 0.32 * Math.cos(t)); return [-Math.cos(t), Math.cos(f) * k * 0.42, Math.sin(f) * k * 0.62]; }));
    for (const [th, ph] of SEEDS) put(s, 5, pick(['#e8a93a', '#f2c25a', '#d9922c', '#e3b648', '#c9a544']), th, ph, -0.026, -ph + (r() - 0.5) * 0.3, (r() - 0.5) * 0.2, 0.039 + r() * 0.007, -1);
    const top = V(0, 1, 0), green = ['#ffffff', '#e9f5d6', '#f4ffe6', '#dcebc4'];
    for (let j = 0; j < 7; j++) out.push(tag(sepal(i, hi, top, (j / 7) * TAU + (r() - 0.5) * 0.25, 0.56 + r() * 0.13, 0.135 + r() * 0.03, 0.008 + (j % 2) * 0.012, 0.02 + r() * 0.2, (r() - 0.5) * 0.16, j), 8, pick(green)));
    for (let j = 0; j < 6; j++) out.push(tag(sepal(i, hi, top, ((j + 0.5) / 6) * TAU + (r() - 0.5) * 0.3, 0.38 + r() * 0.09, 0.1 + r() * 0.02, 0.03 + (j % 2) * 0.012, 0.2 + r() * 0.3, (r() - 0.5) * 0.14, j + 9), 8, pick(green)));
    const c = new THREE.CatmullRomCurve3([V(0, 0.86, 0), V(0.01, 1.04, 0.005), V(0.05, 1.18, 0.02), V(0.12, 1.28, 0.03)]), st = new THREE.TubeGeometry(c, hi ? 24 : 6, 0.032, hi ? 14 : 6, false), cap = new THREE.CircleGeometry(0.036, hi ? 14 : 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), c.getTangent(1))); const e = c.getPoint(1); cap.translate(e.x, e.y, e.z);
    { const p = st.attributes.position, uv = st.attributes.uv, m = V(); for (let k = 0; k < p.count; k++) { const t = uv.getX(k); c.getPoint(t, m); const f = 1 + 0.9 * (1 - t) ** 5 + 0.18 * t ** 6; p.setXYZ(k, m.x + (p.getX(k) - m.x) * f, m.y + (p.getY(k) - m.y) * f, m.z + (p.getZ(k) - m.z) * f); uv.setXY(k, 0.44 + 0.12 * Math.abs(uv.getY(k) * 2 - 1), 0.12 + t * 0.2); } }
    out.push(tag(st, 8, '#f2ffdc'), tag(cap, 4, '#dfe6a8')); for (const [, , d] of SEEDS) spots.push([d.clone().multiplyScalar(0.97), 0.03]); spots.push([V(0, 0.95, 0), 0.22]);
  }
  if (i === 1) { // an open rose: three rings of petals, then torn bits
    const top = V(0.06, 1, 0.04).normalize();
    [[7, 0.2, 0.5, 0.235, 0.012, 0.03], [6, 0.1, 0.42, 0.2, 0.045, 0.09], [5, 0.035, 0.31, 0.15, 0.085, 0.16], [3, 0.0, 0.2, 0.1, 0.13, 0.16]].forEach(([n, r0, l, w, lift, cup], ring) => { for (let j = 0; j < n; j++) out.push(tag(petal(i, hi, top, (j / n) * TAU + ring * 0.5 + (r() - 0.5) * 0.22, r0 + r() * 0.03, l * (0.92 + r() * 0.16), w * (0.94 + r() * 0.12), lift + (j % 3) * 0.006, cup * (0.8 + r() * 0.5), j + ring * 9), 1, pick(ring > 1 ? ['#e84474', '#d93267', '#ee5c86'] : ['#f9a3b8', '#f27f9f', '#fbbccb', '#ef6c92']))); });
    spots.push([top.clone().multiplyScalar(1), 0.36]);
    for (let j = 0; j < 46; j++) put(crumbs[j % 6], 4, pick(['#f3c25a', '#e0a236', '#f7d583']), 0.11 * Math.sqrt(r()), r() * TAU, 0.13 + r() * 0.05, r() * 6, r(), 0.012 + r() * 0.007, 0);
    for (let j = 0; j < 30; j++) { const t = 0.95 + r() * 1.8, f = r() * TAU, z = 0.5 + r() * 0.7, d = V(Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)); out.push(tag(petal(i, z > 0.7 ? hi : 0, d, r() * TAU, -0.06 * z, 0.13 * z, 0.05 * z, 0.004, 0.04, j), 1, pick(['#d42c58', '#e8476f', '#b81843']))); spots.push([d.multiplyScalar(0.99), 0.045 * z]); }
  }
  if (i === 2) { // candied: sugar crystals around the cut
    const c = pool(6, (q) => chunk(q, [0, 1, 4][hi], true, 0.02)); for (let j = 0; j < 130; j++) put(c[j % 6], 3, pick(['#ffffff', '#fff3e2', '#ffe9d0']), 0.74 + r() ** 2.4 * 0.75, r() * TAU, 0.001, r() * 6, r() * 2, 0.007 + r() ** 2 * 0.016, 0);
  }
  if (i === 3) { // rolled oats
    const o = pool(4, (q) => oat(hi, q)); for (let j = 0; j < 46; j++) { const th = j < 15 ? Math.sqrt(r()) * 0.55 : 1.05 + r() * 1.8, ph = r() * TAU, sp = r() * 6, tl = (r() - 0.5) * 0.6, s = 0.085 + r() * 0.05; put(o[j % 4], 6, pick(['#fff4dc', '#f2dcb4', '#ffffff']), th, ph, 0.008 + Math.abs(tl) * s * 0.5, sp, tl, s, 0.8); }
  }
  if (i === 4) for (let j = 0; j < 90; j++) put(crumbs[j % 6], 4, pick(['#f0d58a', '#e2bb62', '#fbe9b8']), 0.72 + r() ** 2 * 0.9, r() * TAU, 0.001, r() * 6, r() * 3, 0.007 + r() * 0.008, 0); // fig seeds that fell out of the cut
  if (i === 5) { // coarse sea salt
    const b = pool(9, (q) => chunk(q, [2, 3, 10][hi], true, 0.012)), tiny = pool(5, (q) => chunk(q, [0, 1, 4][hi], true, 0.02)); for (let j = 0; j < 230; j++) { const t = j < 165, s = t ? 0.022 + r() ** 2.2 * 0.075 : 0.008 + r() ** 2 * 0.022; put(s > 0.04 ? b[j % 9] : tiny[j % 5], 3, pick(['#ffffff', '#f1f6ff', '#e2ecff']), t ? 0.62 * Math.sqrt(r()) : 0.6 + r() * 1.9, r() * TAU, t ? s * 0.3 + r() * 0.035 : 0, r() * 6, r() * 1.4, s); }
  }
  if (i === 6) { // lavender buds
    const b = bud([7, 12, 35][hi], [5, 7, 14][hi]); for (let j = 0; j < 150; j++) { const t = j < 110; put(b, 4, pick(['#5a36a8', '#7d58c9', '#4a2a96', '#9a7ad8', '#6b45b8', '#7f8a5e']), t ? 0.58 * Math.sqrt(r()) : 0.6 + r() * 1.8, r() * TAU, t ? 0.012 + r() * 0.04 : 0.008, r() * 6, (r() - 0.5) * 0.9, 0.04 + r() * 0.028, 0.6); }
  }
  if (i === 7) { // cacao nibs
    const b = pool(8, (q) => chunk(q, [1, 2, 8][hi], false, 0.045, 0.12).scale(1, 0.62, 0.8)); for (let j = 0; j < 84; j++) { const t = j < 54; put(b[j % 8], 7, pick(['#ffffff', '#e8d0c2', '#c9a796']), t ? 0.66 * Math.sqrt(r()) : 0.7 + r() * 1.6, r() * TAU, 0.008, r() * 6, r() * 1.2, t ? 0.03 + r() * 0.062 : 0.008 + r() * 0.016); }
  }
  if (i === 8) { // pearls and crumpled gold leaf
    const s = new THREE.SphereGeometry(1, [12, 18, 40][hi], [8, 12, 28][hi]), lv = pool(5, (q) => leaf(hi, q));
    for (let j = 0; j < 12; j++) put(lv[j % 5], 2, '#ffffff', 0.1 + 0.52 * r(), r() * TAU, 0.02, r() * 6, (r() - 0.5) * 0.45, 0.13 + r() * 0.13, 0.5);
    for (let j = 0; j < 24; j++) { const z = 0.018 + r() ** 1.5 * 0.055; put(s, 5, pick(['#fff6ea', '#f6dfd2', '#fdeccf']), j < 17 ? 0.5 * Math.sqrt(r()) : 0.7 + r() * 1.2, r() * TAU, z * 0.5, 0, 0, z); }
  }
  if (i && hi > 1) { // crumbs of the bomb itself, rubbed off in the box
    const s = SCENTS[i], w = col(s.a), own = [s.a, s.a, i === 7 ? s.a : s.b, '#' + w.clone().lerp(col('#ffffff'), 0.35).getHexString()]; for (let j = 0; j < 130; j++) { const band = r() < 0.4, z = 0.004 + r() ** 3 * 0.016; put(crumbs[j % 6], 4, pick(own), band ? 1.57 + (r() - 0.5) * 0.12 : 0.75 + r() * 2.1, r() * TAU, 0.001, r() * 6, r() * 3, z, 0.9); }
  }
  return [out, spots];
}

// ball as a welded cube sphere with even cells
const balls = {}; function ball(N) {
  if (balls[N]) return balls[N]; const key = new Int32Array((N + 1) ** 3).fill(-1), P = [], I = [], w = (a) => Math.tan(((a / N) * 2 - 1) * Math.PI / 4);
  const id = (x, y, z) => { const k = x + (N + 1) * (y + (N + 1) * z); if (key[k] < 0) { key[k] = P.length / 3; const a = w(x), b = w(y), c = w(z), l = Math.hypot(a, b, c); P.push(a / l, b / l, c / l); } return key[k]; };
  for (let f = 0; f < 6; f++) for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const s = f & 1 ? N : 0, at = (u, v) => (f < 2 ? id(s, u, v) : f < 4 ? id(v, s, u) : id(u, v, s)), q = [at(a, b), at(a + 1, b), at(a + 1, b + 1), at(a, b + 1)]; if (f & 1) I.push(q[0], q[1], q[2], q[0], q[2], q[3]); else I.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
  return (balls[N] = { P: new Float32Array(P), I: new Uint32Array(I) });
}
export function bombGeometry(i, hi, N) {
  const { P, I } = ball(N), p = new Float32Array(P.length), d = V(), b = new THREE.BufferGeometry(), [parts, spots] = toppings(i, hi);
  for (let j = 0; j < p.length; j += 3) { d.set(P[j], P[j + 1], P[j + 2]).multiplyScalar(radius(i, d)); p[j] = d.x; p[j + 1] = d.y; p[j + 2] = d.z; }
  if (!i) for (const [, , s] of SEEDS) for (let j = 0; j < p.length; j += 3) { // press a dimple around every seed
    const dot = P[j] * s.x + P[j + 1] * s.y + P[j + 2] * s.z; if (dot < 0.985) continue; const a = Math.acos(Math.min(1, dot)), k = 1 - 0.042 * Math.exp(-((a / 0.052) ** 2)) + 0.006 * Math.exp(-(((a - 0.105) / 0.04) ** 2)); p[j] *= k; p[j + 1] *= k; p[j + 2] *= k; }
  b.setAttribute('position', new THREE.BufferAttribute(p, 3)); b.setIndex(new THREE.BufferAttribute(I, 1)); b.computeVertexNormals(); tag(b, 0, '#ffffff');
  const c = b.attributes.aCol.array; // contact shade under every piece
  for (const [q, s] of spots) { const R = s * 2.1, R2 = R * R; for (let j = 0; j < p.length; j += 3) { const x = p[j] - q.x; if (x > R || x < -R) continue; const y = p[j + 1] - q.y, z = p[j + 2] - q.z, l = x * x + y * y + z * z; if (l < R2) { const o = 1 - 0.5 * (1 - Math.sqrt(l) / R) ** 1.3; c[j] *= o; c[j + 1] *= o; c[j + 2] *= o; } } }
  for (let j = 0; j < c.length; j++) c[j] = Math.max(c[j], 0.3);
  return mergeGeometries([b, ...parts]);
}

// --- analytic sphere occlusion + coloured bounce, shared by bombs and the box ---------------------------------
export const nbData = new Float32Array(K * 2 * (ROWS + 1) * 4);
export const nbTex = new THREE.DataTexture(nbData, K * 2, ROWS + 1, THREE.RGBAFormat, THREE.FloatType);
nbTex.needsUpdate = true;
export const AO_PARS = /* glsl */`
uniform highp sampler2D uNb;
vec4 sphereAO(vec3 P, vec3 N, int row){ // rgb = bounced colour, a = visibility
  float vis = 1.; vec3 bl = vec3(0.);
  for (int k=0;k<${K};k++){
    vec4 s = texelFetch(uNb, ivec2(k,row), 0); if (s.w<=0.) break;
    vec3 d = s.xyz-P; float l = length(d), h = max(l/s.w,1.0), nl = dot(N,d/l);
    float o = pow(clamp(.5*(nl*h+1.)/(h*h),0.,1.),1.5); vis *= 1.-o*.92; bl += texelFetch(uNb, ivec2(k+${K},row),0).rgb*o;
  }
  return vec4(bl, vis);
}
vec3 multiBounce(float ao, vec3 a){ vec3 x=2.0404*a-.3324,y=-4.7951*a+.6417,z=2.7552*a+.6903; return max(vec3(ao),((ao*x+y)*ao+z)*ao); }
`;
export const AO_APPLY = (row) => /* glsl */`
float oc_vis;
{ vec3 wn = inverseTransformDirection(normal, viewMatrix); vec4 oc = sphereAO(vWP, wn, ${row}); oc_vis = oc.a; vec3 mb = multiBounce(oc.a, diffuseColor.rgb);
  reflectedLight.indirectDiffuse *= mb; reflectedLight.indirectSpecular *= oc.a; reflectedLight.directDiffuse *= mix(vec3(1.), mb, .45);
  reflectedLight.indirectDiffuse += diffuseColor.rgb*oc.rgb*.34;
#ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect *= oc.a;
  { float mx = max(max(diffuseColor.r,diffuseColor.g),max(diffuseColor.b,.02)), lit = dot(reflectedLight.directDiffuse,vec3(.33))/mx; vec3 deep = mix(vec3(1.),pow(diffuseColor.rgb/mx,vec3(.55)),.6*smoothstep(.5,.05,lit)); reflectedLight.indirectDiffuse *= deep; } // shade keeps its colour instead of going grey
#endif
}
`;

const FRAG_PARS = /* glsl */`
uniform highp sampler3D uNoise; uniform sampler2D uPow, uTop; varying vec2 vPu; uniform int uMode; uniform float uGrain; uniform vec3 uA,uB,uC;
varying vec3 vObj; varying float vMatId; flat varying float vRow; varying vec3 vWP; varying mat3 vO2V; varying vec3 vCol;
float gFw, gMetal, gRough, gBump, gCoat, gCoatR; uniform vec4 uHz;
// photographed powder on three planes: returns object-space height gradient, brightness in a
vec4 photoPowder(vec3 p){
  vec3 w = pow(abs(normalize(p)),vec3(5.)); w /= w.x+w.y+w.z; const float s=.62;
  float l=log2(max(gFw*s*1100.,1.)); vec3 a=vec3(0.), b=a, c=a; if (w.x>.04) a = textureLod(uPow,p.zy*s+.13,l).rgb-.5; if (w.y>.04) b = textureLod(uPow,p.xz*s+.47,l).rgb-.5; if (w.z>.04) c = textureLod(uPow,p.xy*s+.71,l).rgb-.5;
  return vec4(vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.x,c.y,0.)*w.z, a.z*w.x+b.z*w.y+c.z*w.z); }
vec4 gPh;
vec3 gTop; // relief taken from the photo of a cut fruit
float lum(vec3 c){ return dot(c,vec3(.35,.5,.15)); }
vec3 cutFace(vec3 c, vec3 d, float th, float R){
  if (th>R+.05) return c; vec2 q = d.xz/max(length(d.xz),1e-4)*th/R, u = q*.49+.5; vec3 t = texture2D(uTop,u).rgb; float in_ = smoothstep(R,R-.012,th), e=.0022, l=lum(t);
  if (in_>.01){ gTop = vec3(lum(texture2D(uTop,u+vec2(e,0.)).rgb)-l,0.,lum(texture2D(uTop,u+vec2(0.,e)).rgb)-l)*in_*(1.-smoothstep(.8,.9,length(q)))*3.2; gBump = 1.-in_; gRough = mix(gRough,mix(.24,.6,smoothstep(.25,.75,l)),in_); }
  return mix(c*(1.-.45*exp(-pow((th-R)/.022,2.))),t*1.08,in_); }
uniform samplerCube uSkA, uSkB; vec4 gSl; vec3 gDir;
vec3 powder(vec3 p){ gTop=vec3(0.); vec3 d = normalize(p); float th = acos(clamp(d.y,-1.,1.)); gDir = d; gFw = length(fwidth(d));
  vec4 A = texture(uSkA,d); gSl = texture(uSkB,d); vec3 c = A.rgb*A.rgb; float e = A.a; gMetal=0.; gRough=.92; gBump=1.;
  if (uMode==0){ gRough=.5; } else if (uMode==2){ gRough=.6; c = cutFace(c,d,th,.66); } else if (uMode==3){ gRough=mix(.92,.12,e); gBump=1.-e*.9; } else if (uMode==4) c = cutFace(c,d,th,.64);
  else if (uMode==7){ gRough=mix(.9,.5,e); gBump=1.-e*.3; } else if (uMode==8){ gMetal=e*.72; gRough=mix(.88,.27,e); }
  if (gFw<.011) gPh = photoPowder(p)*smoothstep(.011,.007,gFw); // finer than the baked skin, only close up
  if (uMode==8 && gMetal>.02){ vec3 w=pow(abs(d),vec3(4.)); w/=w.x+w.y+w.z; vec3 gt=texture2D(uTop,p.zy*.6).rgb*w.x+texture2D(uTop,p.xz*.6).rgb*w.y+texture2D(uTop,p.xy*.6).rgb*w.z; c=mix(c,gt*vec3(1.25,1.12,.9),gMetal/.72); }
  if (gMetal<.5) c = pow(max(c,0.001),vec3(1.-clamp(gPh.a,-.22,.25)*1.3*min(gBump,1.)));
  return c;
}
// grains throw shadows on each other: walk over the relief towards the window
float grainShade(vec3 L){ vec3 lo = normalize(L*vO2V); float el = dot(lo,gDir), o = 0.; vec3 t = lo-gDir*el; float tl = max(length(t),1e-3); t /= tl; float sl = max(el,.04)/tl, h0 = gSl.a;
  for (int k=1;k<=6;k++){ float s = .0032*float(k)*(1.+.22*float(k)), h = textureLod(uSkB,gDir+t*s,0.).a; o = max(o,((h-h0)*${(HI * 2).toFixed(3)}-s*sl)/(.0016+s*.10)); } return 1.-clamp(o,0.,1.)*.85; }
`;

export const uHz = { value: new THREE.Vector4(1, 1, 1, 0.4) };
export function bombMaterial(i, noiseTex) {
  const s = SCENTS[i], m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide, clearcoat: 1, clearcoatRoughness: 0.4 });
  const U = { uNoise: { value: noiseTex }, uNb: { value: nbTex }, uPow: { value: powderTex }, uTop: { value: tops[i] }, uMode: { value: i }, uGrain: { value: 0.85 }, uSkA: { value: null }, uSkB: { value: null }, uA: { value: col(s.a) }, uB: { value: col(s.b) }, uC: { value: col(s.c) }, uHz };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      uniform samplerCube uSkB; attribute float aMat; attribute float aRow; attribute vec2 aUv; varying vec2 vPu; attribute vec3 aCol;
      varying vec3 vObj; varying float vMatId; flat varying float vRow; varying vec3 vWP; varying mat3 vO2V; varying vec3 vCol;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      if (aMat<.5) transformed += normalize(position)*(textureLod(uSkB,position,2.).a-.5)*${(HI * 2).toFixed(3)}; // the outline is as uneven as the skin
      vObj = position; vPu = aUv; vMatId = aMat; vRow = aRow; vCol = aCol; mat4 wMx = modelMatrix*instanceMatrix; vWP = (wMx*vec4(position,1.)).xyz;
      vO2V = mat3(viewMatrix*wMx)/max(length(wMx[0].xyz),1e-5);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${AO_PARS}${FRAG_PARS}`)
      .replace('#include <color_fragment>', `
      int mid = int(vMatId+.5); gCoat = 0.; gCoatR = .4;
      gPh = vec4(0.);
      if (mid==0){ diffuseColor.rgb = powder(vObj)*pow(vCol,vec3(1.,1.18,1.12)); gCoat = (uMode==0 ? .95 : 1.)*(1.-gMetal)*clamp(gBump,.4,1.)*(.75+clamp(gPh.a,-.25,.25)*1.6); gCoatR = uMode==0 ? .3 : .36-clamp(gPh.a,-.2,.2)*.3; }
      else { gMetal = mid==2?1.:0.; gRough = mid==1?.58:mid==2?.26:mid==3?.07:mid==5?.13:mid==8?.46:.84; gCoat = mid==8?.25:mid==6||mid==7||mid==1?.2:0.; gBump = 0.; float gn = texture(uNoise,vObj*2.6).r; vec3 tx = mid==1||mid==2||mid>=6 ? texture2D(uTop,vPu,-.7).rgb : vec3(1.);
        if (mid==1) tx = pow(tx/vec3(.84,.52,.60),vec3(1.7,1.35,1.35))*1.12; else if (mid==2) tx = min(tx*vec3(1.5,1.3,1.05),1.); else if (mid==6) tx *= 1.12; else if (mid==7) tx = pow(tx,vec3(.85))*1.15; else if (mid==4){ vec4 nf = texture(uNoise,vObj*6.1); tx = vec3(.62+.76*gn)*(.78+.44*nf.r)*(.86+.28*texture(uNoise,vObj*3.7).b); if (uMode==6) tx = mix(tx,tx*vec3(1.25,1.08,1.12)+.03,smoothstep(.5,.75,nf.a)); }
        if (mid==2) gRough = .2+.25*gn; diffuseColor.rgb = vCol*tx; }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      material.clearcoat = min(gCoat,.9); material.clearcoatRoughness = gCoatR; clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, .3));`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uHz.rgb, uHz.a*smoothstep(-1.4,-8.,vWP.z)); // air between the planes`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', `
      if (mid==0){ vec3 on=normalize(vObj), g = ((gSl.rgb-.5)*${(SLOPE * 2).toFixed(2)} + gPh.xyz*uGrain)*gBump + gTop; g-=on*dot(g,on);
        normal = normalize(normal - vO2V*g); }
      else if (mid==4 || mid==2 || mid==5 || mid==8 || mid==1){ // nothing that grew or was torn is perfectly smooth
        float fr = mid==2?1.3:mid==4?7.3:mid==5?2.2:5.3, am = mid==2?.5:mid==4?.5:mid==5?.05:.10; vec3 q0=vObj*fr; const float e=.03; float a0=texture(uNoise,q0).r; vec3 g=vec3(texture(uNoise,q0+vec3(e,0,0)).r,texture(uNoise,q0+vec3(0,e,0)).r,texture(uNoise,q0+vec3(0,0,e)).r)-a0; normal = normalize(normal - vO2V*g*am/e*.28); }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      if (mid==0 && gFw<.010){ float gs = mix(grainShade(directionalLights[0].direction),1.,max(smoothstep(.005,.010,gFw),1.-min(gBump,1.))); reflectedLight.directDiffuse *= gs; reflectedLight.directSpecular *= gs; }
      { float nl = dot(normal,directionalLights[0].direction); vec3 bleed = pow(diffuseColor.rgb,vec3(.8))*vec3(1.,.62,.55); reflectedLight.directDiffuse += bleed*(mid==1||mid==8?.55:.16)*smoothstep(-.45,.1,nl)*smoothstep(.55,.05,nl); } // light creeps a little past the edge of the shade
      ${AO_APPLY('int(vRow+.5)')}
      if (mid==0 && gMetal<.3 && gBump>.8){ vec3 gp=vObj*115., gi=floor(gp), gh=fract(sin(vec3(dot(gi,vec3(127.1,311.7,74.7)),dot(gi,vec3(269.5,183.3,246.1)),dot(gi,vec3(113.5,271.9,124.6))))*43758.5453); float fw=length(fwidth(gp));
        if (gh.x>.90 && fw<1.6){ vec3 hv=normalize(normalize(vViewPosition)+directionalLights[0].direction), gn=normalize(normal+(gh.yzx-.5)*1.5); float q=pow(saturate(dot(gn,hv)),90.)*smoothstep(.55,.2,length(fract(gp)-.5))*smoothstep(1.6,.5,fw); reflectedLight.directSpecular += vec3(1.,.95,.88)*q*2.6*saturate(dot(reflectedLight.directDiffuse,vec3(1.6))); } }
      if (mid==0 && uMode>0){ clearcoatSpecularDirect *= 1.6; clearcoatSpecularIndirect *= 1.6; }
      reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, dot(reflectedLight.indirectSpecular,vec3(.3,.6,.1))*vec3(1.42,.93,.36), step(.3,gMetal)*.8); // gold stays yellow under the pink floor light
      reflectedLight.indirectSpecular *= 1.+gMetal*2.2; reflectedLight.directSpecular *= 1.+gMetal*.4; if (gMetal>.3) reflectedLight.indirectDiffuse += vec3(.20,.10,.015)*gMetal*oc_vis;
      { float rim = pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.); if (mid==8) reflectedLight.indirectDiffuse += diffuseColor.rgb*vec3(.22,.24,.05); if (mid==5 && uMode==8) reflectedLight.indirectDiffuse += mix(vec3(.02,.06,.07),vec3(.22,.10,.16),rim)*oc_vis; if (mid<2) reflectedLight.indirectDiffuse += diffuseColor.rgb*rim*.22;
        if (mid==3){ // clear salt: each face bends the view into the crystal, so you see blue powder, milky veins and window light through it
          vec3 T=refract(-normalize(vViewPosition),normal,.65); float v1=texture(uNoise,vObj*1.7+T*.55).r, v2=texture(uNoise,vObj*4.1-T*.5).a, lit=smoothstep(.38,.62,v1*.6+v2*.4), up=smoothstep(-.2,.8,dot(T,normalize(vec3(.6,-.55,-.4))));
          vec3 thru=mix(uA*.75+vec3(.03,.08,.16),vec3(.84,.93,1.),saturate(lit*.55+up*.35-.08)); thru=mix(thru,vec3(1.),smoothstep(.66,.80,v2)*.5); float sh=dot(reflectedLight.directDiffuse,vec3(.33)); reflectedLight.directDiffuse*=.10; reflectedLight.indirectDiffuse=thru*vCol*(.42+min(sh,1.)*.5+rim*.4); reflectedLight.directSpecular*=2.6; reflectedLight.indirectSpecular*=mix(3.,1.1,rim); } if (mid==1) reflectedLight.indirectDiffuse += diffuseColor.rgb*vec3(.16,.07,.08); if (mid==4) reflectedLight.indirectDiffuse += (diffuseColor.rgb*.7+.03)*rim*.8*oc_vis; }`);
  };
  m.userData.skin = ([a, b]) => { U.uSkA.value = a; U.uSkB.value = b; };
  m.customProgramCacheKey = () => 'bomb';
  return m;
}
