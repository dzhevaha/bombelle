import * as THREE from 'three';
// Deterministic RNG + tileable gradient noise, baked to a small 3D texture so bombs and foam are textured in object space (no UV seams).
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const R = rng(7), PERM = new Uint8Array(512), GR = [];
{
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = (R() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const z = R() * 2 - 1, a = R() * 6.2832, r = Math.sqrt(1 - z * z); GR.push([r * Math.cos(a), r * Math.sin(a), z]); }
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const L = (a, b, t) => a + (b - a) * t;
export function noise(x, y, z, per = 256) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const m = (n) => ((n % per) + per) % per, X0 = m(xi), X1 = m(xi + 1), Y0 = m(yi), Y1 = m(yi + 1), Z0 = m(zi), Z1 = m(zi + 1);
  const g = (a, b, c, u, v, w) => { const q = GR[PERM[PERM[PERM[a & 255] + (b & 255)] + (c & 255)]]; return q[0] * u + q[1] * v + q[2] * w; };
  const u = fade(xf), v = fade(yf), w = fade(zf);
  return L(
    L(L(g(X0, Y0, Z0, xf, yf, zf), g(X1, Y0, Z0, xf - 1, yf, zf), u), L(g(X0, Y1, Z0, xf, yf - 1, zf), g(X1, Y1, Z0, xf - 1, yf - 1, zf), u), v),
    L(L(g(X0, Y0, Z1, xf, yf, zf - 1), g(X1, Y0, Z1, xf - 1, yf, zf - 1), u), L(g(X0, Y1, Z1, xf, yf - 1, zf - 1), g(X1, Y1, Z1, xf - 1, yf - 1, zf - 1), u), v), w);
}
export const fbm = (x, y, z, o = 4, per = 256) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * noise(x * f, y * f, z * f, per * f); a *= 0.5; f *= 2; } return s; };

// baked photo map (gen/textures.py): RG height gradient, B brightness
export const photos = []; // [texture, promise], the loader waits for all of them
export function photo(url, srgb) {
  let ok; const t = new THREE.TextureLoader().load((window.__files?.[url.slice(1)] ?? import.meta.env.BASE_URL + url.slice(1)), () => ok(), undefined, () => ok()); photos.push([t, new Promise((r) => (ok = r))]); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}

// R: smooth fbm, G: cell distance (round pits / foam bubbles), B: powder grain, A: second fbm
export function noiseTexture() {
  const N = 64, C = 6, d = new Uint8Array(N * N * N * 4), r = rng(21), pts = [], b = (v) => 255 * Math.min(1, Math.max(0, v));
  for (let i = 0; i < C * C * C; i++) pts.push([r(), r(), r(), 0.75 + r() * 0.5]);
  let i = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) {
    const u = x / N, v = y / N, w = z / N;
    d[i] = b(0.5 + 0.95 * fbm(u * 4, v * 4, w * 4, 4, 4));
    d[i + 3] = b(0.5 + 0.95 * fbm(u * 5 + 0.5, v * 5 + 0.5, w * 5 + 0.5, 3, 5));
    const cx = u * C, cy = v * C, cz = w * C, ix = cx | 0, iy = cy | 0, iz = cz | 0; let m = 9;
    for (let a = -1; a < 2; a++) for (let e = -1; e < 2; e++) for (let c = -1; c < 2; c++) {
      const q = pts[((ix + a + C) % C) + C * (((iy + e + C) % C) + C * ((iz + c + C) % C))];
      const l = Math.hypot(ix + a + q[0] - cx, iy + e + q[1] - cy, iz + c + q[2] - cz) * q[3]; if (l < m) m = l;
    }
    d[i + 1] = b(m);
    d[i + 2] = 255 * r();
  }
  const t = new THREE.Data3DTexture(d, N, N, N);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
