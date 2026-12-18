import * as THREE from 'three';
import { ROWS } from './bombs.js';
// Depth of field for the hero: a few bombs float far behind the pile and a few hang right in front of the lens.
// Each plane is drawn into a small picture, blurred like a lens would do it, and laid behind or over the sharp pile.
// x, y: place on screen (-1..1), z: distance, r: size, i: scent, s: how fast it drops when the bombs pour
const FAR = [[-0.70, 0.02, -8, 0.8, 5], [-0.80, -0.36, -11, 0.5, 2], [-0.53, -0.50, -9, 0.62, 6], [0.60, 0.10, -8, 0.85, 1], [0.70, -0.30, -10, 0.62, 4], [0.50, -0.68, -9, 0.7, 3], [0.86, 0.12, -12, 0.5, 8]];
const NEAR = [[-1.0, -0.40, 8, 0.98, 0], [1.03, -0.14, 7.5, 0.86, 2], [0.30, -1.14, 9, 0.8, 6]];
const NEAR_M = [[-1.16, -0.16, 8, 0.5, 0], [1.2, -0.28, 7.5, 0.46, 2]], FAR_M = [[-0.78, 0.46, -8, 0.5, 5], [0.8, 0.5, -9, 0.5, 3], [0.86, 0.1, -8, 0.5, 1], [-0.86, -0.12, -9, 0.45, 6]];
export class Planes {
  constructor(bombs, scene) {
    this.set = [FAR, NEAR].map((list, k) => {
      const items = list.map((a, n) => {
        const b = bombs[a[4]], g = new THREE.BufferGeometry(); g.index = b.geometry.index; Object.assign(g.attributes, b.geometry.attributes); g.setAttribute('aRow', new THREE.InstancedBufferAttribute(new Float32Array([ROWS]), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);
        const m = new THREE.InstancedMesh(g, b.material, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.boundingSphere = g.boundingSphere; m.frustumCulled = false; m.receiveShadow = false; m.layers.set(k + 1); scene.add(m);
        return { m, n, off: [0, 0], vel: [0, 0], w: { x: 0, y: 0, z: 0, r: 0 } };
      });
      const rt = [0, 1].map((j) => new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: !j, generateMipmaps: !j, minFilter: j ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter })), u = { uT: { value: null }, uPx: { value: new THREE.Vector2() } };
      const blur = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: u, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader: `uniform sampler2D uT; uniform vec2 uPx; varying vec2 vU; void main(){ vec4 s=vec4(0.); float a=0.; for(int i=0;i<${k ? 44 : 26};i++){ float f=float(i)+.5, r=sqrt(f/${k ? 44 : 26}.); a+=2.39996; s+=texture2D(uT,vU+vec2(cos(a),sin(a))*r*uPx,${k ? '2.5' : '1.4'}); } gl_FragColor=s/${k ? 44 : 26}.; }` })); blur.frustumCulled = false;
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: !k, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, uniforms: { uT: { value: rt[1].texture } },
        vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,.9999,1.); }',
        fragmentShader: 'uniform sampler2D uT; varying vec2 vU; void main(){ vec4 t=texture2D(uT,vU); if(t.a<.002) discard; gl_FragColor=vec4(t.rgb/t.a,t.a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\ngl_FragColor.rgb*=t.a; }' })); quad.frustumCulled = false; quad.renderOrder = k ? 40 : -4; scene.add(quad);
      return { items, rt, u, blur, quad, div: k ? 4 : 3, rad: k ? 0.021 : 0.0052 };
    });
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.M = new THREE.Matrix4(); this.balls = this.set[0].items.map((o) => o.w); this.born = 0;
  }
  resize(w, h, hw, mob) { this.hw = hw; this.mob = mob; for (const s of this.set) { const W = Math.round(w / s.div), H = Math.round(h / s.div); s.rt.forEach((r) => r.setSize(W, H)); s.u.uPx.value.set(s.rad * h / w, s.rad); } }
  // fall: 0 floating .. 1 gone; ptr in -1..1 screen units
  update(R, scene, cam, time, dt, on, fall, ptr) {
    this.set.forEach((s, k) => { s.quad.visible = on; for (const o of s.items) o.m.visible = on; }); if (!on) { for (const b of this.balls) b.r = 0; return; }
    this.born += dt; const auto = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false;
    this.set.forEach((s, k) => {
      const list = this.mob ? (k ? NEAR_M : FAR_M) : k ? NEAR : FAR;
      for (const o of s.items) {
        const c = list[o.n]; if (!c) { o.m.visible = false; o.w.r = 0; continue; } const [x, y, z, r, i] = c, d = (20 - z) / 20, t = time * 0.35 + o.n * 2.1, enter = 1 - Math.exp(-Math.max(0, this.born - 0.25 - o.n * 0.09) * 2.6);
        if (k && dt) for (let a = 0; a < 2; a++) { // the near ones drift away from the cursor
          const px = x * this.hw + o.off[0], py = y * 5 + o.off[1], dx = px - ptr.x * this.hw, dy = py - ptr.y * 5, l = Math.hypot(dx, dy), f = ptr.on ? Math.max(0, 2.6 - l) * 7 / (l + 0.2) : 0; o.vel[a] += ((a ? dy : dx) * f - o.off[a] * 9 - o.vel[a] * 3.2) * dt; o.off[a] += o.vel[a] * dt;
        }
        const drop = fall * fall * (k ? 26 : 15) * (1 + o.n * 0.12), w = o.w; w.x = (x * this.hw * (1.25 - 0.25 * enter) + o.off[0] + Math.sin(t) * 0.1) * d; w.y = (y * 5 - (1 - enter) * 7 + o.off[1] + Math.cos(t * 1.2) * 0.12 - drop) * d; w.z = z; w.r = r * (k ? 1 : 1.25);
        this.e.set(0.75 + Math.sin(t * 0.7) * 0.25 + fall * 3, t * 0.5 + i, -0.35 + o.off[0] * 0.2 + Math.sin(o.n * 5) * 0.5); this.M.compose(this.p.set(w.x, w.y, z), this.q.setFromEuler(this.e), this.s.setScalar(w.r)); o.m.setMatrixAt(0, this.M); o.m.instanceMatrix.needsUpdate = true;
      }
      cam.layers.set(k + 1); R.setRenderTarget(s.rt[0]); R.clear(); R.render(scene, cam); s.u.uT.value = s.rt[0].texture; R.setRenderTarget(s.rt[1]); R.render(s.blur, this.cam);
    });
    cam.layers.set(0); R.setRenderTarget(null); R.shadowMap.autoUpdate = auto;
  }
}
