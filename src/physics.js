import { rng } from './noise.js';
// Small sphere solver: balls are pulled into a flattened cloud, bounce off each other and the cursor, and pour down when released.
const hyp = Math.hypot;
export class Pile {
  constructor(n) {
    const r = rng(5); this.b = [];
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, R = 9 + r() * 7, q = [r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5], l = hyp(...q);
      this.b.push({ p: [Math.cos(a) * R * 1.2, Math.sin(a) * R, (r() - 0.5) * 8], v: [0, 0, 0], q: q.map((x) => x / l), w: [(r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 4], r: 0.5 + Math.pow(r(), 1.7) * 0.86, rel: r(), ord: r(), free: false });
    }
    this.ax = [1, 1.95, 1.7]; this.centre = [0, 0, 0]; this.ptr = null; this.k = 5.2;
  }
  // lowest balls leave first, so the cloud empties from the bottom
  order() { [...this.b].sort((a, b) => a.p[1] - b.p[1]).forEach((o, i, s) => { o.ord = (i / s.length) * 0.8 + o.rel * 0.2; }); }
  step(dt, pour) {
    const B = this.b, n = B.length, sub = 3, h = dt / sub, m = this.ptr;
    for (const o of B) o.free = pour > 0.02 + o.ord * 0.55;
    for (let s = 0; s < sub; s++) {
      for (const { p, v, w, r, free } of B) {
        if (free) { v[1] -= 26 * h; v[0] *= 1 - 0.4 * h; v[2] *= 1 - 0.4 * h; } else {
          for (let a = 0; a < 3; a++) v[a] += Math.max(-9, Math.min(9, (this.centre[a] - p[a]) * this.ax[a])) * this.k * h;
          const d = Math.exp(-2.1 * h); v[0] *= d; v[1] *= d; v[2] *= d;
        }
        const dw = Math.exp(-0.7 * h); w[0] *= dw; w[1] *= dw; w[2] *= dw;
        if (m && !free) { // the cursor is a soft cylinder through the cloud, so it parts the whole depth
          const dx = p[0] - m.x, dy = p[1] - m.y, dz = (p[2] - 2) * 0.45, d = hyp(dx, dy, dz), R = r + m.r;
          if (d < R && d > 1e-4) {
            const f = (R - d) * 190 * h / d;
            v[0] += dx * f + m.vx * 0.9 * h; v[1] += dy * f + m.vy * 0.9 * h; v[2] += dz * f; w[0] -= m.vy * 0.5 * h; w[1] += m.vx * 0.5 * h;
          }
        }
        for (let a = 0; a < 3; a++) p[a] += v[a] * h;
        if (p[1] < -15) { p[1] = -15; v[0] = v[1] = v[2] = 0; }
      }
      for (let it = 0; it < 2; it++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = B[i], b = B[j], dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], dz = b.p[2] - a.p[2], R = a.r + b.r, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= R * R || d2 < 1e-8 || (a.p[1] < -13 && b.p[1] < -13)) continue;
        const d = Math.sqrt(d2), N = [dx / d, dy / d, dz / d], ma = a.r ** 3, mb = b.r ** 3, ia = mb / (ma + mb), ib = ma / (ma + mb), pen = (R - d) * 0.6;
        for (let c = 0; c < 3; c++) { a.p[c] -= N[c] * pen * ia; b.p[c] += N[c] * pen * ib; }
        if (it) continue;
        const rv = [b.v[0] - a.v[0], b.v[1] - a.v[1], b.v[2] - a.v[2]], vn = rv[0] * N[0] + rv[1] * N[1] + rv[2] * N[2];
        const S = [0, 1, 2].map((c) => a.w[c] * a.r + b.w[c] * b.r), X = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const sn = X(S, N), T = [0, 1, 2].map((c) => rv[c] - vn * N[c] - sn[c]), tq = X(N, T), J = vn < 0 ? -1.18 * vn : 0;
        for (let c = 0; c < 3; c++) { // bounce, then friction that turns sliding into spin
          const f = -N[c] * J + T[c] * 0.05; a.v[c] += f * ia; b.v[c] -= f * ib;
          a.w[c] += (tq[c] * 0.12 * ia) / a.r; b.w[c] += (tq[c] * 0.12 * ib) / b.r;
        }
      }
    }
    for (const o of B) {
      const [x, y, z, w] = o.q, [a, b, c] = o.w, e = dt * 0.5, q = [x + e * (a * w + b * z - c * y), y + e * (b * w + c * x - a * z), z + e * (c * w + a * y - b * x), w - e * (a * x + b * y + c * z)], l = hyp(...q);
      o.q = q.map((t) => t / l);
    }
  }
}
