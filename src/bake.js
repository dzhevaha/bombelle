import * as THREE from 'three';
// Pressed powder is too rich to compute on every frame, so each bomb's skin is worked out once behind the loader and kept in two cube maps:
// A: colour (square root) + gloss mask, B: slope of the relief + its height. Granules, pores, a crumbling seam, shade inside the gaps.
export const SLOPE = 1.5, HI = 0.03; // ranges packed into 8 bits
const PARS = /* glsl */`precision highp float; precision highp int; precision highp sampler3D;
varying vec2 vU; uniform int uFace, uMode; uniform sampler3D uNoise; uniform samplerCube uH; uniform vec3 uA,uB,uC; uniform float uPx;
vec3 dirOf(){ vec2 q=vU*2.-1.; float s=q.x,t=q.y; return normalize(uFace==0?vec3(1.,-t,-s):uFace==1?vec3(-1.,-t,s):uFace==2?vec3(s,1.,t):uFace==3?vec3(s,-1.,-t):uFace==4?vec3(s,-t,1.):vec3(-s,-t,-1.)); }
vec3 h3(ivec3 c){ uvec3 v=uvec3(c+4096)*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return vec3(v>>8u)/16777216.; }
float gn(vec3 p){ ivec3 i=ivec3(floor(p)); vec3 f=fract(p), u=f*f*f*(f*(f*6.-15.)+10.); float r[8]; for(int k=0;k<8;k++){ ivec3 o=ivec3(k&1,(k>>1)&1,k>>2); r[k]=dot(h3(i+o)*2.-1.,f-vec3(o)); } return mix(mix(mix(r[0],r[1],u.x),mix(r[2],r[3],u.x),u.y),mix(mix(r[4],r[5],u.x),mix(r[6],r[7],u.x),u.y),u.z); }
vec3 wor(vec3 p){ ivec3 i=ivec3(floor(p)); vec3 f=fract(p); float a=9.,b=9.,id=0.; for(int z=-1;z<2;z++)for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ ivec3 o=ivec3(x,y,z); vec3 r=h3(i+o), q=vec3(o)+r-f; float l=dot(q,q); if(l<a){ b=a; a=l; id=fract(r.x*7.+r.y*13.+r.z*3.); } else if(l<b) b=l; } return vec3(sqrt(a),sqrt(b),id); }
float dripF(float ph){ return .86+.2*sin(3.*ph+1.)+.13*sin(5.*ph+2.1)+.07*sin(9.*ph); }
float dipF(float ph){ return 1.12+.07*sin(2.*ph+.6)+.05*sin(5.*ph); }
float gloss(vec3 d){ // where honey, cream or gold leaf covers the powder
  float th=acos(clamp(d.y,-1.,1.)), ph=atan(d.z,d.x);
  if (uMode==3) return smoothstep(.015,-.015,th-dripF(ph)+.03);
  if (uMode==7) return smoothstep(.014,-.014,th-dipF(ph)+.025+.012*gn(d*24.));
  if (uMode==8){ vec4 n=texture(uNoise,d*.22+.1); float lf=texture(uNoise,d*.42+n.rar*.2).r*.75+texture(uNoise,d*.55+n.rar*.35).a*.25; return smoothstep(.556,.564,lf+gn(d*9.)*.05+gn(d*31.)*.028+gn(d*70.)*.014); }
  return 0.; }
`;
const HEIGHT = /* glsl */`
void main(){ vec3 d=dirOf(); vec3 w=vec3(gn(d*5.),gn(d*5.+17.),gn(d*5.+31.)), w2=vec3(gn(d*21.),gn(d*21.+9.),gn(d*21.+23.));
  float e=gloss(d), loose=smoothstep(-.12,.32,gn(d*2.1+4.)+.4*gn(d*6.3)); // some areas are pressed less tightly
  vec3 a=wor(d*30.+w*.7+w2*.35), b=wor(d*74.+w2*.5), c=wor(d*165.);
  float g=(.5-a.x*a.x)*.0030*(.3+.9*loose)+(.5-b.x*b.x)*.0034*(.5+.6*loose)+(.5-c.x*c.x)*.0017;
  float top=.0012+.0010*loose; g=-log(exp(-g*900.)+exp(-top*900.))/900.; // the mould flattens the tops, the gaps stay open
  vec3 q=wor(d*10.5+w*1.1+w2*.22); float pr=.12+.16*fract(q.z*5.7), pit=smoothstep(pr,pr*.35,q.x)*step(q.z,.10+.16*loose);
  float y=d.y+.012*gn(d*6.)+.004*gn(d*25.), broken=smoothstep(.02,.28,gn(d*7.+2.)+.35*gn(d*19.)), seam=exp(-pow(y/.021,2.));
  float ridge=seam*.0125*(1.-broken*.75), low=.010*gn(d*3.2)+.004*gn(d*8.);
  float amt=1., hole=1., skin=0.;
  if (uMode==0){ amt=.2; hole=0.; skin=-.0016*smoothstep(.45,.1,wor(d*44.).x); ridge*=.35; }
  if (uMode==2){ amt=.34; hole=.35; vec3 z=wor(d*23.+w2*.2); skin=-.0062*smoothstep(.42,.06,z.x)*(.5+z.z); ridge*=.8; }
  if (uMode==3){ vec3 z=wor(d*13.); amt*=1.-e; hole*=1.-e; skin=e*(.0022*gn(d*4.)+.0012*smoothstep(.16,.1,z.x)*step(z.z,.25)); ridge*=1.-e*.7; }
  if (uMode==7){ amt*=1.-e*.8; hole*=1.-e*.9; skin=e*(.005*gn(d*5.+1.)+.0016*gn(d*17.)); ridge*=1.-e*.8; }
  if (uMode==8){ amt*=1.-e*.45; hole*=1.-e*.4; skin=e*(.0016+.0034*(.35-abs(gn(d*15.+w*2.)))+.0018*(.3-abs(gn(d*39.)))); }
  float h=g*amt-hole*pit*.0075+ridge+low*amt+skin;
  gl_FragColor=vec4(h,b.z,c.z,hole*pit*.6); }`;
const FRAME = /* glsl */`
void axes(vec3 d, out vec3 t, out vec3 b){ t=normalize(abs(d.y)<.9?cross(vec3(0.,1.,0.),d):cross(vec3(1.,0.,0.),d)); b=cross(d,t); }
float H(vec3 d){ return textureLod(uH,d,0.).r; }
`;
const SLOPES = FRAME + /* glsl */`
void main(){ vec3 d=dirOf(),t,b; axes(d,t,b); float e=uPx*1.1; vec3 g=(t*(H(d+t*e)-H(d-t*e))+b*(H(d+b*e)-H(d-b*e)))/(2.*e); gl_FragColor=vec4(clamp(g/${(SLOPE * 2).toFixed(2)}+.5,0.,1.),clamp(H(d)/${(HI * 2).toFixed(3)}+.5,0.,1.)); }`;
const COLOUR = FRAME + /* glsl */`
void main(){ vec3 d=dirOf(),t,b; axes(d,t,b); vec4 m=textureLod(uH,d,0.); float occ=0., pk=0.; 
  for(int r=0;r<3;r++){ float R=r==0?.0055:r==1?.015:.038, s=0.,u=0.; for(int k=0;k<10;k++){ float a=(float(k)+float(r)*.33)*.6283; float q=(H(d+(t*cos(a)+b*sin(a))*R)-m.r)/R; s+=max(q,0.); u+=max(-q,0.); } occ+=s*.1*(r==0?.8:1.1); pk+=u*.1; }
  float ao=1./(1.+occ*3.2), j1=(m.g-.5), j2=(m.b-.5), jit=j1*.16+j2*.11, e=gloss(d);
  float th=acos(clamp(d.y,-1.,1.)), ph=atan(d.z,d.x); vec4 n=texture(uNoise,d*.22+.1), n2=texture(uNoise,d*.55+n.rar*.35); n+=gn(d*13.)*.05+jit; n2+=gn(d*17.)*.06+jit*1.1; vec3 c=uA; // powders meet grain by grain, never in a blur
  if (uMode==0){ n-=jit*.8; n2-=jit*.8; c=mix(uA,uC,smoothstep(.42,.68,n.r+(n2.a-.5)*.25)*.75); c=mix(c,uB,smoothstep(.62,.34,th+(n2.r-.5)*.5)*.75); }
  else if (uMode==1){ c=mix(uA,uB,smoothstep(.46,.56,n2.r)); c=mix(c,uC,smoothstep(.69,.76,n2.a)*.55); }
  else if (uMode==2){ c=mix(uA,uB,smoothstep(-.09,.09,d.y*.9+(n.r-.5)*1.1)); }
  else if (uMode==3){ c=mix(uA,uB,smoothstep(.44,.6,n2.r)); c=mix(c,mix(vec3(.93,.46,.03),vec3(.70,.22,.008),smoothstep(.25,.75,texture(uNoise,d*.3).r+gn(d*3.)*.3)),e); }
  else if (uMode==4){ float v=sin((d.x*1.5+(n.r-jit*.8)*6.)*2.6)+jit*1.6; c=mix(uA,uB,smoothstep(.35,.7,v)); c=mix(c,uA*.55,smoothstep(.55,.9,-v)*.6); }
  else if (uMode==5){ float v=sin((d.y*1.3-d.x*.8+(n.r-jit*.85)*7.5+(n2.r-jit)*1.4)*2.2)+jit*1.5; c=mix(uA,uB,smoothstep(.45,.7,v)*.94); c=mix(c,uC,smoothstep(.4,.9,-v)*.8); }
  else if (uMode==6){ float y=d.y+(n.r-.5-jit)*.34+(n2.a-.5-jit)*.05+jit*.12+gn(d*28.)*.012, s=.008; c=mix(uB,uC,smoothstep(.13+s,.13-s,y)); c=mix(c,uA,smoothstep(.42-s,.42+s,y)); c=mix(c,mix(uA,uB,.35),smoothstep(-.16+s,-.16-s,y)); c=mix(c,uB,smoothstep(-.46+s,-.46-s,y)); }
  else if (uMode==7){ c=mix(uA,uC,smoothstep(.42,.66,n2.r)); c=mix(c,mix(uB,vec3(1.,.93,.84),clamp(n2.a,0.,1.)),e); }
  else { c=mix(uA,uB,smoothstep(.5,.7,n.a)*.7); c=mix(c,vec3(1.,.72,.27),e); }
  float pw=(1.-e)*(uMode==0?.3:uMode==2?.6:1.); if (uMode==7) pw=max(pw,.35);
  c*=1.+pw*(j1*.20+j2*.14); // no two grains took the dye the same way
  c=mix(c,mix(c,vec3(1.,.98,.95),.62),pw*(uMode==7?.2:uMode==5||uMode==6?.4:.65)*(step(.955,m.b)*.8+step(.93,m.g)*.4)); c*=1.-pw*step(m.b,.045)*.35; // soda and citric acid crystals
  c=mix(c,mix(c,vec3(1.),.35),pw*smoothstep(.06,.5,pk)*.22); // rubbed edges turn paler
  float mx=max(c.r,max(c.g,max(c.b,.02))); c*=mix(pow(c/mx,vec3(.8)),vec3(1.),ao)*mix(.34,1.,ao); c*=1.-.3*m.a;
  gl_FragColor=vec4(sqrt(clamp(c,0.,1.)),e); }`;
export class Bake {
  constructor(R, noise, size) {
    const mk = (type, mip) => { const t = new THREE.WebGLCubeRenderTarget(size, { type, depthBuffer: false, generateMipmaps: mip, minFilter: mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter }); t.texture.anisotropy = mip ? 3 : 1; return t; };
    const mat = (f) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: this.u, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: PARS + f });
    this.R = R; this.mk = mk; this.u = { uFace: { value: 0 }, uMode: { value: 0 }, uNoise: { value: noise }, uH: { value: null }, uA: { value: null }, uB: { value: null }, uC: { value: null }, uPx: { value: 1.5708 / size } };
    this.tmp = mk(THREE.HalfFloatType, false); this.m = [HEIGHT, SLOPES, COLOUR].map(mat); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.cam = new THREE.Camera();
  }
  // one face at a time with a breath in between, so a weak GPU is never asked for too much at once
  async run(i, s, rest) {
    const { R, u, q } = this, C = (h) => new THREE.Color(h), A = this.mk(THREE.UnsignedByteType, true), B = this.mk(THREE.UnsignedByteType, true); u.uMode.value = i; u.uA.value = C(s.a); u.uB.value = C(s.b); u.uC.value = C(s.c);
    for (const [k, t] of [this.tmp, B, A].entries()) { u.uH.value = k ? this.tmp.texture : null; q.material = this.m[k]; const gm = t.texture.generateMipmaps; for (let f = 0; f < 6; f++) { u.uFace.value = f; t.texture.generateMipmaps = gm && f === 5; R.setRenderTarget(t, f); R.render(q, this.cam); if (f & 1) await rest(); } t.texture.generateMipmaps = gm; }
    R.setRenderTarget(null); return [A.texture, B.texture];
  }
  done() { this.tmp.dispose(); for (const m of this.m) m.dispose(); }
}
