import * as THREE from 'three';
// Window light instead of a point in the sky: shadows are crisp where things touch and melt with distance (percentage-closer soft shadows).
// Replaces the hard lookup of BasicShadowMap. Lengths are in scene units, the shadow camera is WIDTH across and DEPTH deep.
export function softShadows({ width, depth, search, filter, spread = 0.2 }) {
  const a = 'float depth = texture2D( shadowMap, shadowCoord.xy ).r;', b = 'shadow = step( shadowCoord.z, depth );', C = THREE.ShaderChunk, k = 'shadowmap_pars_fragment'; let s = C[k]; const i = s.lastIndexOf('#else // SHADOWMAP_TYPE_BASIC'), t = s.slice(i);
  if (i < 0 || !t.includes(a) || !t.includes(b)) return false;
  s = s.slice(0, i) + t.replace(a, `float depth = 1.; float ph = 6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), sum = 0., cnt = 0.; const float W = ${width.toFixed(2)}, D = ${depth.toFixed(2)}, MAXR = .42;
    for (int i=0;i<${search};i++){ float r = sqrt((float(i)+.5)/${search}.)*MAXR, th = float(i)*2.39996+ph, z = textureLod(shadowMap, shadowCoord.xy+vec2(cos(th),sin(th))*r/W, 0.).r; if ((shadowCoord.z-z)*D > r*.75+.004){ sum += z; cnt += 1.; } }
    { float z = textureLod(shadowMap, shadowCoord.xy, 0.).r; if (z < shadowCoord.z){ sum += z*2.; cnt += 2.; } }
    if (cnt > 0.){ float pen = clamp((shadowCoord.z-sum/cnt)*D*${spread.toFixed(2)}, .007, MAXR); shadow = 0.;
      for (int i=0;i<${filter};i++){ float r = sqrt((float(i)+.5)/${filter}.)*pen, th = float(i)*2.39996+ph; shadow += step((shadowCoord.z*D-r*.45), textureLod(shadowMap, shadowCoord.xy+vec2(cos(th),sin(th))*r/W, 0.).r*D); } shadow /= ${filter}.; }`).replace(b, '');
  C[k] = s; return true;
}
