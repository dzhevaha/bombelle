import * as THREE from 'three';
// The page is a studio wall: every floating bomb drops a soft, distance-blurred shadow on it (discs drawn small, then stretched).
const Z = -4, PULL = 0.52; // PULL: how far the shadow slides from the bomb
export class Wall {
  constructor(n) {
    this.rt = new THREE.WebGLRenderTarget(480, 270, { type: THREE.HalfFloatType, depthBuffer: false }); this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
    const geo = new THREE.PlaneGeometry(2, 2); this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); geo.setAttribute('aK', this.a);
    this.d = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'attribute vec2 aK; varying vec2 vP,vK; void main(){ vP=position.xy; vK=aK; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 vP,vK; void main(){ float l=length(vP); gl_FragColor=vec4(0.,0.,0.,smoothstep(1.,vK.x,l)*vK.y); }' }), n); this.d.frustumCulled = false; this.scene.add(this.d);
    this.u = { uT: { value: this.rt.texture }, uC: { value: new THREE.Color() }, uO: { value: 0.5 } };
    this.m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.99995; }',
      fragmentShader: 'uniform sampler2D uT; uniform vec3 uC; uniform float uO; varying vec2 vU; void main(){ gl_FragColor=vec4(uC,texture2D(uT,vU).a*uO);\n#include <colorspace_fragment>\n}' })); this.m.position.z = Z; this.m.renderOrder = -5;
    this.M = new THREE.Matrix4();
  }
  resize(hw) { const w = hw * 1.2 + 1, h = 7; this.m.scale.set(w * 2, h * 2, 1); Object.assign(this.cam, { left: -w, right: w, top: h, bottom: -h }); this.cam.updateProjectionMatrix(); }
  draw(R, balls, dir) { // dir = direction of the light rays
    balls.forEach((b, i) => {
      const t = (b.z - Z) / -dir.z * PULL, soft = 0.25 + (b.z - Z) * 0.13, r = b.r ? b.r + soft : 0; this.M.makeScale(r, r, 1).setPosition(b.x + dir.x * t, b.y + dir.y * t, 0); this.d.setMatrixAt(i, this.M);
      this.a.setXY(i, Math.max(0, (b.r - soft * 0.9) / (b.r + soft)), Math.min(1, 1.25 * b.r / soft) * 0.9);
    });
    this.d.instanceMatrix.needsUpdate = this.a.needsUpdate = true; R.setRenderTarget(this.rt); R.clear(); R.render(this.scene, this.cam); R.setRenderTarget(null);
  }
}
