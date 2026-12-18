import * as THREE from 'three';
import { rng } from './noise.js';
import { SCENTS } from './scents.js';
// Lather made of particles, no pictures. Three layers share one set of soft blobs that move on springs:
// 1. the blobs are summed into a small height field, so neighbours melt into one surface and thrown drops tear off and merge back;
// 2. that surface is lit as a smooth creamy body;
// 3. tens of thousands of bubbles ride on it, each tied to its blob: they swell, shrink and pop. The outline is made of them too.
const SAT = '#ifndef saturate\n#define saturate(a) clamp(a,0.,1.)\n#endif\n';
// A soap film lit by the studio. The window has a real place in the room, so every bubble sees it from its own angle; the film trembles and the
// reflection slides with it. The far wall of the bubble mirrors the same window upside down. n: normal towards the viewer, P: bubble centre, id: 0..1
const FILM = /* glsl */`
  float pane(vec3 n, vec3 P, float id, float bars){
    vec3 r=reflect(vec3(0.,0.,-1.),n), w=normalize(vec3(-9.,7.5,6.5)-P), x=normalize(cross(vec3(0.,1.,0.),w)), y=cross(w,x); float k=dot(r,w); if(k<.05) return 0.;
    float a=(id-.5)*.5, c=cos(a), s=sin(a); vec2 q=mat2(c,s,-s,c)*vec2(dot(r,x),dot(r,y))/k/vec2(.30+.22*fract(id*7.3),.46+.3*fract(id*3.7)), e=abs(q);
    float soft=.16+.5*fract(id*5.1), v=smoothstep(1.+soft*.5,1.-soft,e.x)*smoothstep(1.+soft*.5,1.-soft,e.y); return v*(1.-bars*.55*smoothstep(.12,.02,e.x))*(.75+.25*q.y); }
  vec4 film(vec3 n, vec3 P, float id, float t, float px){
    float h=id*40.; vec3 m=normalize(n+vec3(sin(n.y*4.+t*1.3+h),sin(n.x*4.6-t*1.1+h*1.7),0.)*.055*(.5+fract(id*9.1))); // the skin wobbles
    float f=1.-saturate(n.z), rim=pow(f,3.), sw=sin(n.x*3.+n.y*2.+sin(n.y*5.+t*.5+h)*1.1+t*.35+h), th=1.1+f*2.6-n.y*.9+sw*.45+fract(id*3.3); // film runs down and swirls
    vec3 ir=.70+.30*cos(6.2832*(th*vec3(1.,1.22,1.45)*.55+vec3(0.,.1,.2)));
    float a=pane(m,P,id,step(.62,fract(id*11.7))), b=pane(normalize(vec3(-m.xy*.92,m.z)),P,fract(id+.37),0.)*.42;
    float back=smoothstep(.3,.95,dot(normalize(n.xy+1e-4),vec2(.74,-.35)))*smoothstep(.55,.9,f)*smoothstep(1.,.93,f)*.5; // strip light behind on the right
    float s=saturate((a*(.55+.45*fract(id*2.9))+b)*smoothstep(2.,9.,px)), sheen=smoothstep(.35,.95,f)*(.10+.12*sw*sw); vec3 c=mix(ir,vec3(1.),saturate(s*1.1+rim*.45+back*.6));
    return vec4(c,saturate(rim*.85+.02+s*.9+sheen+back*.5)); }`;
export const RIM = 1.65; // average height of the top edge above the middle of the lather
const Z = 4.2, VIEW = (20 - Z) / 20, FOOT = -1.65, DROPS = 64, PER = 260, BIG = 3, KH = 3, HALF = 11;
const cols = { value: SCENTS.map((s) => new THREE.Color(s.fizz)) }, uShade = { value: new THREE.Color('#e9b3c0') };

const FIELD = /* glsl */`uniform sampler2D uField; uniform vec2 uHalf; uniform highp sampler3D uNoise; uniform vec3 uCols[9], uShade; uniform float uFy;
  vec2 fuv(vec2 p){ return p/uHalf*.5+.5; }
  float hgt(vec2 p, float l){ return log(textureLod(uField,fuv(p),l).r+.02)/${KH}.; }
  // how much window light reaches a point of the surface: facing, creases, shadow of the mounds next to it
  vec4 light(vec2 p){
    float e=.07, h=hgt(p,1.); vec3 n=normalize(vec3(hgt(p-vec2(e,0.),1.)-hgt(p+vec2(e,0.),1.), hgt(p-vec2(0.,e),1.)-hgt(p+vec2(0.,e),1.), e*2.6));
    const vec3 L=vec3(-.60,.60,.53); float d=saturate((dot(n,L)+.32)/1.36), ao=exp(-1.5*max(0.,hgt(p,4.)-h+.02)-1.1*max(0.,hgt(p,5.5)-h)), s=0.;
    for(int i=1;i<5;i++){ float t=float(i)*.2; s=max(s,(hgt(p+vec2(-.707,.707)*t,1.5)-h-t*.62)/(.25+t*.5)); }
    return vec4(n, d*ao*(1.-.55*saturate(s))); }
  // shade of the lather, with the bath water colours bleeding in here and there
  vec3 shadeAt(vec2 p){ vec4 q=textureLod(uNoise,vec3(p*.026,.2),0.); vec3 t=vec3(0.); float w=0.;
    for(int i=0;i<9;i++){ float k=exp(-pow((q.r*13.-2.5-float(i))/.85,2.))+1e-4; t+=uCols[i]*k; w+=k; }
    vec3 c=t/w; c=mix(vec3(dot(c,vec3(.33))),c,1.25); c*=.62/max(.3,max(c.r,max(c.g,c.b))); return mix(mix(uShade,vec3(.80,.62,.70),.35), c, smoothstep(.48,.78,q.a)*.36); }
  vec3 tone(vec3 sh, float l){ l=saturate(l); return mix(mix(sh*.84,sh*.42+.57,smoothstep(0.,.36,l)), vec3(1.,.986,.98), smoothstep(.17,.98,l)); }`;
const BLOB = 'uniform highp sampler2D uBlobs;';

export function makeFoam(noiseTex) {
  // ---- blobs: a wide band with a ragged crest and foot, plus spare drops for splashes ----
  const r = rng(11), wob = (x, s) => Math.sin(x * 0.75 + s) * 0.5 + Math.sin(x * 1.7 + s * 2.3) * 0.3 + Math.sin(x * 3.9 + s * 5) * 0.14, slab = [];
  for (let y = FOOT - 1.4, row = 0; y < RIM + 1.4; y += 0.66, row++) for (let x = -HALF; x < HALF; x += 0.76) {
    const X = x + (row % 2) * 0.38 + (r() - 0.5) * 0.4, Yy = y + (r() - 0.5) * 0.36, up = RIM - 0.5 + wob(X, 1) - Yy, dn = Yy - (FOOT + 0.5 + wob(X, 1) * 0.55 + wob(X, 4) * 0.4), d = Math.min(up, dn); if (d < 0) continue;
    const edge = Math.min(1, d / 1.3);
    slab.push({ hx: X, hy: Yy, r: (0.6 + r() ** 1.6 * 0.5) * (0.5 + 0.5 * edge), z: (wob(X * 1.1 + Yy * 0.9, 7) * 0.45 + (r() - 0.5) * 0.4) * (0.4 + 0.6 * edge), k: 34 + r() * 60, ph: r() * 6.28 });
  }
  slab.sort((a, b) => Math.abs(a.hx) - Math.abs(b.hx));
  const drops = Array.from({ length: DROPS }, () => ({ t: 9, l: 1, r0: 0, r: 0, z: 0, hx: 0, hy: 0 })), all = [...drops, ...slab]; for (const b of all) { b.p = [0, 0]; b.v = [0, 0]; }
  const data = new Float32Array(all.length * 8), tex = new THREE.DataTexture(data, all.length, 2, THREE.RGBAFormat, THREE.FloatType); all.forEach((b, i) => { const k = (all.length + i) * 4; data[k] = b.hx; data[k + 1] = b.hy; data[k + 2] = r(); data[k + 3] = r(); });

  // ---- height field ----
  const rt = new THREE.WebGLRenderTarget(896, 504, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), fs = new THREE.Scene(), fc = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  const U = { uBlobs: { value: tex }, uField: { value: rt.texture }, uHalf: { value: new THREE.Vector2(8, 5) }, uNoise: { value: noiseTex }, uCols: cols, uShade, uFy: { value: 0 }, uT: { value: 0 }, uPx: { value: 0.01 } };
  const inst = (g, n) => { const o = new THREE.InstancedBufferGeometry(); o.index = g.index; o.setAttribute('position', g.attributes.position); o.instanceCount = n; return o; };
  const fg = inst(new THREE.PlaneGeometry(2, 2), all.length);
  const fm = new THREE.Mesh(fg, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, uniforms: U,
    vertexShader: `${BLOB} uniform vec2 uHalf; varying vec2 vP; varying float vR,vZ; void main(){ vec4 b=texelFetch(uBlobs,ivec2(gl_InstanceID,0),0); vP=position.xy; vR=b.z; vZ=b.w; gl_Position=vec4((b.xy+position.xy*b.z*1.45)/uHalf,0.,b.z>0.?1.:0.); }`,
    fragmentShader: `varying vec2 vP; varying float vR,vZ; void main(){ float s=max(0.,1.-dot(vP,vP)); gl_FragColor=vec4(s*s*exp(${KH}.*(vZ+vR*1.15*sqrt(s))), s*s, 0., 1.); }` })); fm.frustumCulled = false; fs.add(fm);

  // ---- smooth body under the bubbles ----
  const g = new THREE.Group(); g.position.z = Z;
  const body = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, transparent: true,
    vertexShader: 'uniform vec2 uHalf; varying vec2 vP; void main(){ vP=position.xy*uHalf; gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,0.,1.); }',
    fragmentShader: `${SAT}${FIELD} varying vec2 vP; void main(){ float d=textureLod(uField,fuv(vP),0.).g, a=saturate((d-.68)/max(fwidth(d),1e-4)+.5); if(a<.01) discard;
      vec4 l=light(vP); vec2 q=vP-vec2(0.,uFy); float m=texture(uNoise,vec3(q*.55,.4)).a-.5; gl_FragColor=vec4(tone(shadeAt(q), l.w*.92+m*.1), a);
      #include <colorspace_fragment>
    }` })); body.frustumCulled = false; body.renderOrder = 10; g.add(body);

  // ---- bubbles ----
  const VERT = (per, big) => `${SAT}${BLOB}${FIELD} uniform float uT,uPx; varying vec2 vQ; flat varying vec4 vL; flat varying vec3 vSh; flat varying vec2 vI; flat varying vec3 vC;
    uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
    vec3 h3(uvec3 v){ return vec3(pcg(v)>>8u)/16777216.; }
    void main(){ int id=gl_InstanceID/${per}, j=gl_InstanceID%${per}; vec4 b=texelFetch(uBlobs,ivec2(id,0),0), c=texelFetch(uBlobs,ivec2(id,1),0);
      vec3 a=h3(uvec3(id,j,${big ? 7 : 3})), e=h3(uvec3(j,id,${big ? 19 : 13})); float an=a.x*6.2832+(uT*.05+c.w*6.)*(c.z-.5), rr=id<${DROPS}?sqrt(a.y)*.98:pow(a.y,.43)*1.15;
      vec2 p=b.xy+vec2(cos(an),sin(an))*rr*b.z; float d=textureLod(uField,fuv(p),0.).g;
      float life=fract(uT*(.05+e.y*.12)+e.z), grow=smoothstep(0.,.25,life)*(1.-smoothstep(.985,1.,life))*(.8+.3*life); // swells, then pops
      float coarse=smoothstep(.35,.75,c.w*.5+c.z*.5);
      float s=${big ? '(.075+pow(a.z,3.)*.21)*grow' : '(.014+pow(a.z,7.)*.085+.015*a.z)*(.7+coarse*.8)*mix(.75,1.,grow)'}*min(1.,.2+b.z*1.05);
      s*=smoothstep(${big ? '.16,.5' : '.13,.34'},d)*step(.001,b.z); if(s>0.) s=max(s,uPx*${big ? '3.' : '1.1'});
      float h=hgt(p,0.); vec4 l=light(p); vL=l; vSh=shadeAt(p-vec2(0.,uFy)); vQ=position.xy; vI=vec2(s/uPx,e.x); vC=vec3(p,4.2);
      vec3 w=vec3(p,.03+max(h,-.5)*.12+.06+a.z*.05${big ? '+.05' : ''}); w.xy*=1.-w.z/${(20 - Z).toFixed(2)}; // keep it over its own spot of the body
      gl_Position=projectionMatrix*modelViewMatrix*vec4(w+vec3(position.xy*s,0.),1.); if(s<=0.) gl_Position=vec4(2.,2.,2.,1.); }`;
  const FR = `${SAT}${FIELD} varying vec2 vQ; flat varying vec4 vL; flat varying vec3 vSh; flat varying vec2 vI; flat varying vec3 vC; uniform float uT;`;
  const disc = (n) => new THREE.CircleGeometry(1, n);
  const fine = new THREE.Mesh(inst(disc(14), 0), new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT(PER, false), transparent: true, blending: THREE.NoBlending,
    fragmentShader: `${FR} void main(){ float r=length(vQ), k=smoothstep(1.5,5.,vI.x); vec3 n=vec3(vQ,sqrt(max(0.,1.-r*r))); float f=dot(n,vec3(-.60,.60,.53));
        float l=vL.w+(f-.45)*.26*k+(vI.y-.5)*.10; l-=pow(r,5.)*.19*k; l+=smoothstep(.25,.75,dot(vQ,vec2(.6,-.6)))*smoothstep(1.,.7,r)*.30*k; // light gathers on the far side
        vec3 c=tone(vSh,l); c=mix(c,vec3(1.),smoothstep(.34,.06,length((vQ-vec2(-.36,.38)-(fract(vI.y*vec2(17.,29.))-.5)*.34)*vec2(1.,1.+vI.y)))*k*(.2+.8*vL.w)*(.35+.65*fract(vI.y*41.))); gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }` })); fine.frustumCulled = false; fine.renderOrder = 11; g.add(fine);
  const big = new THREE.Mesh(inst(disc(32), 0), new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT(BIG, true), transparent: true, depthWrite: false,
    fragmentShader: `${FR}${FILM} void main(){ float r=length(vQ); vec3 n=vec3(vQ,sqrt(max(0.,1.-r*r))); vec4 k=film(n,vC,vI.y,uT,vI.x);
        float ring=smoothstep(.5,.9,r)*smoothstep(1.,.9,r), far=smoothstep(.35,.85,dot(vQ,vec2(.66,-.66)))*smoothstep(1.,.86,r)*.35; // light from the lather gathers on the far side
        vec3 c=mix(vSh*.86,k.rgb,saturate(k.a*1.5+far)); gl_FragColor=vec4(c,saturate(.06+ring*.16+k.a+far*.6));
        #include <colorspace_fragment>
      }` })); big.frustumCulled = false; big.renderOrder = 12; g.add(big);

  // ---- motion ----
  let di = 0, n = all.length, hw = 8, awake = false, py = 0;
  return {
    m: g, shade: uShade.value,
    resize(w, H, pr) { hw = w * VIEW; U.uHalf.value.set(hw + 1, 5 * VIEW + 1); rt.setSize(Math.round((hw + 1) / (5 * VIEW + 1) * 504), 504); U.uPx.value = (10 * VIEW) / (H * pr); g.scale.x = Math.max(1, (hw + 0.6) / (HALF - 0.4)); n = DROPS + slab.filter((b) => Math.abs(b.hx) < hw + 1.3).length; fg.instanceCount = n; fine.geometry.instanceCount = n * PER; big.geometry.instanceCount = n * BIG; },
    // a bomb lands: the surface dips and lather flies up
    hit(x, y, R) {
      for (const b of slab) { const dx = b.p[0] - x, dy = b.p[1] - y, f = Math.exp(-(dx * dx + dy * dy) / (R * R * 1.6)); b.v[1] -= f * 9 * R; b.v[0] += dx * f * 5; }
      for (let k = 0; k < 9; k++) { const o = drops[di++ % DROPS], a = Math.random() * 2 - 1; o.t = 0; o.l = 0.95 + Math.random() * 0.5; o.r0 = (0.07 + Math.random() ** 2.6 * 0.3) * (0.6 + R * 0.5); o.z = -0.1; o.p[0] = x + a * R * 0.8; o.p[1] = y - 0.25; o.v[0] = a * 3.4; o.v[1] = (3.2 + Math.random() * 4.6) * (1.15 - Math.abs(a) * 0.5); }
    },
    update(R, dt, t, fy, on, ptr) {
      g.visible = on; if (!on) { awake = false; return; } const h = Math.min(dt, 1 / 30), L = 0.75; if (!awake) py = fy;
      const vy = h ? Math.max(-40, Math.min(40, (fy - py) / h)) : 0; py = fy;
      for (const b of slab) {
        const tx = b.hx + Math.sin(t * 0.5 + b.ph) * 0.07, ty = b.hy + fy + Math.sin(t * 0.63 + b.ph * 1.7) * 0.07; if (!awake) { b.p[0] = tx; b.p[1] = ty; b.v[0] = b.v[1] = 0; }
        const c = 1.1 * Math.sqrt(b.k); let ax = (tx - b.p[0]) * b.k - b.v[0] * c, ay = (ty - b.p[1]) * b.k - (b.v[1] - vy * 0.8) * c;
        if (ptr) { const dx = b.p[0] - ptr.x, dy = b.p[1] - ptr.y, f = Math.exp(-(dx * dx + dy * dy) / 0.7); ax += (dx * 26 + ptr.vx * 2.2) * f; ay += (dy * 26 + ptr.vy * 2.2) * f; }
        b.v[0] += ax * h; b.v[1] += ay * h; b.p[0] += b.v[0] * h; b.p[1] += b.v[1] * h;
        b.p[0] = Math.max(tx - L, Math.min(tx + L, b.p[0])); b.p[1] = Math.max(ty - L, Math.min(ty + L, b.p[1]));
      }
      for (const o of drops) { o.t += h; if (fy > 1 || (o.v[1] < 0 && o.p[1] < fy)) o.t = 9; const live = o.t < o.l; if (live) { o.v[1] -= 13 * h; o.v[0] *= 1 - 0.8 * h; o.p[0] += o.v[0] * h; o.p[1] += o.v[1] * h; } o.r = live ? o.r0 * Math.min(1, 0.4 + o.t * 6) * Math.min(1, (o.l - o.t) * 4) : 0; }
      awake = true; for (let i = 0; i < n; i++) { const b = all[i], k = i * 4; data[k] = b.p[0]; data[k + 1] = b.p[1]; data[k + 2] = b.r; data[k + 3] = b.z; } tex.needsUpdate = true;
      U.uT.value = t; U.uFy.value = fy; R.setRenderTarget(rt); R.clear(); R.render(fs, fc); R.setRenderTarget(null);
    },
  };
}

// Clear soap bubbles that drift up around the lather and the bombs
export function makeBubbles(n, vivid = n) { // from number `vivid` on the film is thicker and brighter: those follow the cursor
  const uT = { value: 0 }, uH = { value: 800 }, m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT, uH },
    vertexShader: `uniform float uH; varying vec3 vN,vV; flat varying vec3 vC; flat varying vec2 vI; flat varying float vB;
      void main(){ vB=gl_InstanceID>=${vivid}?1.:0.; vC=instanceMatrix[3].xyz; float s=length(instanceMatrix[0].xyz); vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.); vN=normalize(mat3(modelViewMatrix)*normal); vV=normalize(-mv.xyz); vI=vec2(fract(float(gl_InstanceID)*.61803+.11),s*uH*2./(20.-vC.z)); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `${SAT}${FILM} varying vec3 vN,vV; flat varying vec3 vC; flat varying vec2 vI; flat varying float vB; uniform float uT;
      void main(){ vec3 V=normalize(vV), n=normalize(vN); n=normalize(n-V*dot(n,V)+vec3(0.,0.,dot(n,V))); vec4 k=film(n,vC,vI.x,uT,vI.y); float f=1.-saturate(n.z); // normal as seen along the line of sight
        k.rgb=mix(k.rgb,saturate(mix(vec3(dot(k.rgb,vec3(.33))),k.rgb,1.7)*1.08),vB*(1.-k.a)); k.a=saturate(k.a*(1.+vB*.55)+vB*(.05+.22*f*f)); gl_FragColor=k;
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 6), m, n); mesh.frustumCulled = false; mesh.userData = { uT, uH }; return mesh;
}
