import * as THREE from 'three';
import { photo } from './noise.js';
import { drawMark } from './logo.js';
import { AO_PARS, AO_APPLY, nbTex, ROWS } from './bombs.js';
// Rigid gift box in its own units (a bomb has radius 1): printed shell, cream tray with nine wells, hinged lid.
export const PITCH = 2.32, SIZE = PITCH * 3 + 0.7, SEAT = 0.3;
export const slot = (i) => [((i % 3) - 1) * PITCH, SEAT, (Math.floor(i / 3) - 1) * PITCH];

function rr(S, s, r) {
  const h = s / 2, Q = Math.PI / 2;
  S.moveTo(-h + r, -h); S.lineTo(h - r, -h); S.absarc(h - r, -h + r, r, -Q, 0); S.lineTo(h, h - r); S.absarc(h - r, h - r, r, 0, Q);
  S.lineTo(-h + r, h); S.absarc(-h + r, h - r, r, Q, 2 * Q); S.lineTo(-h, -h + r); S.absarc(-h + r, -h + r, r, 2 * Q, 3 * Q); return S;
}
const ring = (s, r, i, ri) => { const S = rr(new THREE.Shape(), s, r); S.holes.push(rr(new THREE.Path(), i, ri)); return S; };
function slab(shape, y0, y1, bevel = 0.05) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0 - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 28 });
  g.translate(0, 0, y0 + bevel).rotateX(-Math.PI / 2); // extrusion axis becomes +Y
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), top = ay > 0.6, k = 1 / 5; // book cloth is wrapped at one scale on every side
    uv.setXY(i, (top || az > ax ? p.getX(i) : p.getZ(i)) * k, (top ? -p.getZ(i) : p.getY(i)) * k);
  }
  return g;
}
// printed and stamped pieces
function art(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function mat(o, ao = true) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, ...o });
  if (ao) {
    m.onBeforeCompile = (s) => {
      s.uniforms.uNb = { value: nbTex };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;\n${AO_PARS}`).replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${AO_APPLY(String(ROWS - 1))}`);
    };
    m.customProgramCacheKey = () => 'boxao';
  }
  return m;
}
export function makeBox() {
  const g = new THREE.Group();
  const linen = photo('/linen.webp'), cloth = (color, o) => mat({ color, map: linen, bumpMap: linen, bumpScale: 7, roughness: 0.8, emissive: '#7d0d26', emissiveMap: linen, emissiveIntensity: 0.3, ...o }, false);
  const mOut = cloth('#cc1a40'), mIn = mat({ color: '#f7dfd3', roughness: 0.92, bumpMap: linen, bumpScale: 0.8 }), mWell = mat({ color: '#eeb7bf', roughness: 0.95, side: THREE.BackSide });
  const add = (geo, m, p = g) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  add(slab(ring(SIZE, 0.5, SIZE - 0.34, 0.36), -1.35, 0.92), mOut);
  add(slab(ring(SIZE - 0.33, 0.36, SIZE - 0.5, 0.3), -1.1, 0.88, 0.03), mIn);
  add(slab(rr(new THREE.Shape(), SIZE, 0.5), -1.4, -1.25), mOut);
  const tray = rr(new THREE.Shape(), SIZE - 0.4, 0.32), rad = Math.sqrt(1.07 ** 2 - SEAT ** 2) + 0.02;
  for (let i = 0; i < 9; i++) { const [x, , z] = slot(i), h = new THREE.Path(); h.absarc(x, -z, rad, 0, Math.PI * 2, true); tray.holes.push(h); }
  add(slab(tray, -0.22, 0, 0.05), mIn);
  const bowl = new THREE.SphereGeometry(1.09, 40, 20, 0, Math.PI * 2, Math.PI * 0.595, Math.PI * 0.405);
  for (let i = 0; i < 9; i++) add(bowl, mWell).position.set(...slot(i));
  // lid turns around the back edge
  const hinge = new THREE.Group(), lid = new THREE.Group(); hinge.position.set(0, 1.02, -SIZE / 2 - 0.06); lid.position.set(0, 0, SIZE / 2 + 0.06); g.add(hinge); hinge.add(lid);
  add(slab(rr(new THREE.Shape(), SIZE + 0.2, 0.55), 0.42, 0.62, 0.07), mOut, lid);
  add(slab(ring(SIZE + 0.2, 0.55, SIZE - 0.06, 0.45), -0.02, 0.5), mOut, lid);
  const marble = photo('/marble.webp', true); marble.anisotropy = 8;
  const face = add(new THREE.ShapeGeometry(rr(new THREE.Shape(), SIZE - 0.04, 0.45), 12), mat({ map: marble, roughness: 0.7, emissive: '#ffffff', emissiveMap: marble, emissiveIntensity: 0.42 }, false), lid); face.rotation.x = Math.PI / 2; face.position.y = 0.41; // marbled lining paper
  { const p = face.geometry.attributes.position, uv = face.geometry.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / SIZE + 0.5, p.getY(i) / SIZE + 0.5); }
  // a thick cotton card glued on the lining
  const cw = 4.7, ch = 2.5, card = new THREE.Shape(); { const w = cw / 2, h = ch / 2, r = 0.5; card.moveTo(-w + r, -h); card.lineTo(w - r, -h); card.absarc(w, -h, r, Math.PI, Math.PI / 2, true); card.lineTo(w, h - r); card.absarc(w, h, r, -Math.PI / 2, -Math.PI, true); card.lineTo(-w + r, h); card.absarc(-w, h, r, 0, -Math.PI / 2, true); card.lineTo(-w, -h + r); card.absarc(-w, -h, r, Math.PI / 2, 0, true); }
  const cardG = new THREE.ExtrudeGeometry(card, { depth: 0.05, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 16 });
  { const p = cardG.attributes.position, uv = cardG.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (cw + 0.04) + 0.5, p.getY(i) / (ch + 0.04) + 0.5); }
  const cardT = art(1410, 750, (x, w, h) => { x.fillStyle = '#fff4ea'; x.fillRect(0, 0, w, h); x.fillStyle = '#a30f2d'; x.font = '700 196px Corben'; x.fillText('Bombelle', w / 2, h * 0.44); x.font = '500 46px "Outfit Variable"'; x.fillText('Run the bath. Drop one in. Lock the door.', w / 2, h * 0.74); });
  const cd = add(cardG, mat({ map: cardT, roughness: 0.9, emissive: '#ffffff', emissiveMap: cardT, emissiveIntensity: 0.46, bumpMap: linen, bumpScale: 0.3 }, false), lid); cd.rotation.x = Math.PI / 2; cd.position.y = 0.39;
  // gold foil pressed into the cloth
  const foilT = art(1536, 1536, (x, w) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, w); x.fillStyle = '#fff'; x.font = '700 222px Corben'; x.fillText('Bombelle', w / 2, w * 0.5); x.save(); x.globalCompositeOperation = 'source-over'; const c = document.createElement('canvas'); c.width = c.height = 260; drawMark(c.getContext('2d'), 8, '#fff'); x.drawImage(c, w / 2 - 128, w * 0.66); x.restore(); });
  const foil = add(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.MeshStandardMaterial({ color: '#ffdca0', metalness: 0.75, roughness: 0.34, emissive: '#c98a3a', emissiveIntensity: 0.35, bumpMap: linen, bumpScale: 1.5, alphaMap: foilT, transparent: true, depthWrite: false }), lid); foil.rotation.x = -Math.PI / 2; foil.position.y = 0.625;
  lid.traverse((o) => { o.castShadow = false; });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.2, color: '#5a0018' })); // only the box grounds here: the shadow fades out around it
  floor.material.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vF;\nvoid main() { vF = position.xy;'); s.fragmentShader = s.fragmentShader.replace('void main() {', 'varying vec2 vF;\nvoid main() {').replace('#include <tonemapping_fragment>', 'gl_FragColor.a *= smoothstep(9.5, 4.5, length(vF));\n#include <tonemapping_fragment>'); };
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.41; floor.receiveShadow = true; g.add(floor);
  return { g, floor, setLid: (a) => { hinge.rotation.x = -a; } };
}
