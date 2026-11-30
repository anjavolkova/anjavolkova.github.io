/* Gradient renderer: one WebGL2 fragment shader, six modes, seamless loops.
   Shared by the web app (index.html) and the Figma plugin (figma-plugin/ui.html). */
(function (global) {
  'use strict';

  // Every mode shares the same generic parameters; each mode renames the ones it uses
  // (`labels`), hides the rest (`hide`), may offer a `variants` dropdown, and brings
  // `defaults` that are applied when you switch to it (colours and finish stay).
  const ALL_SHAPE = ['count', 'thick', 'shape', 'aux', 'rib', 'variation', 'cx', 'cy', 'colorMix', 'seamPos', 'seamBlur', 'rowB'];
  const hideExcept = keep => ALL_SHAPE.filter(k => !keep.includes(k));
  const MODES = [
    { id: 'bars', name: 'Bars', usesBg: true,
      labels: { count: 'Bars', thick: 'Bar width (1 = no gaps)', shape: 'Shortest bar', aux: 'Tallest bar', variation: 'Randomness', rib: 'Ribbing', soft: 'Fade length', colorMix: 'Color across bars' },
      hide: hideExcept(['count', 'thick', 'shape', 'aux', 'rib', 'variation', 'colorMix', 'seamPos', 'seamBlur', 'rowB']),
      layouts: ['One row', 'Split: grow from the edges', 'Split: grow from the middle', 'Split: stacked (both grow up)'],
      variants: { label: 'Height pattern', options: ['Random', 'Rising', 'Falling', 'Peak', 'Valley', 'Wave'] },
      defaults: { count: 9, thick: 1, shape: 0.35, aux: 1, rib: 0, variation: 0.7, soft: 0.5, colorMix: 0.15, variant: 0, angle: 0 } },
    { id: 'stripes', name: 'Stripes', usesBg: true,
      labels: { count: 'Stripes', thick: 'Stripe width', shape: 'Fade', variation: 'Color jitter', soft: 'Edge softness', colorMix: 'Color per stripe' },
      hide: hideExcept(['count', 'thick', 'shape', 'variation', 'colorMix']),
      defaults: { count: 11, thick: 0.45, shape: 0.6, variation: 0.3, soft: 0.08, colorMix: 0, angle: 0 } },
    { id: 'rings', name: 'Rings', usesBg: true,
      labels: { count: 'Rings', thick: 'Ring width', shape: 'Inner radius', variation: 'Gaps', soft: 'Tail fade', colorMix: 'Color along arc' },
      hide: hideExcept(['count', 'thick', 'shape', 'variation', 'cx', 'cy', 'colorMix']),
      defaults: { count: 6, thick: 0.82, shape: 0.55, variation: 0.75, soft: 0.65, colorMix: 0.85, angle: 0 } },
    { id: 'burst', name: 'Burst', usesBg: true,
      labels: { count: 'Segments', thick: 'Segment width', shape: 'Inner radius', variation: 'Length spread', soft: 'Edge softness', colorMix: 'Color per segment' },
      hide: hideExcept(['count', 'thick', 'shape', 'variation', 'cx', 'cy', 'colorMix']),
      defaults: { count: 18, thick: 0.78, shape: 0.25, variation: 0.85, soft: 0.1, colorMix: 0.75, angle: 0 } },
    { id: 'mesh', name: 'Mesh',
      labels: { shape: 'Blob size', variation: 'Turbulence', soft: 'Softness', colorMix: 'Banding' },
      hide: hideExcept(['shape', 'variation', 'cx', 'cy', 'colorMix']),
      defaults: { shape: 0.5, variation: 0.5, soft: 0.6, colorMix: 0, count: 8 } },
    { id: 'halo', name: 'Halo',
      labels: { count: 'Steps', shape: 'Falloff', variation: 'Stretch', soft: 'Smooth steps', colorMix: 'Invert' },
      hide: hideExcept(['count', 'shape', 'variation', 'cx', 'cy', 'colorMix']),
      defaults: { count: 9, shape: 0.6, variation: 0, soft: 0.12, colorMix: 0, angle: 0 } },
    { id: 'beam', name: 'Beam',
      labels: { thick: 'Beam width', shape: 'Curve', aux: 'Hot spot', variation: 'Streaks', soft: 'Softness', angle: 'Angle', cx: 'Position X', cy: 'Position Y' },
      hide: hideExcept(['thick', 'shape', 'aux', 'variation', 'cx', 'cy']),
      defaults: { thick: 0.45, shape: 0.25, aux: 0.5, variation: 0.6, soft: 0.6, angle: 0, cx: 0, cy: 0 } },
    { id: 'flow', name: 'Flow',
      labels: { count: 'Color points', thick: 'Stretch', shape: 'Silk folds', variation: 'Spread', soft: 'Softness', angle: 'Flow angle' },
      hide: hideExcept(['count', 'thick', 'shape', 'variation']),
      defaults: { count: 5, thick: 0.4, shape: 0.1, variation: 0.7, soft: 0.7, angle: 20, warp: 0 } },
    { id: 'curtains', name: 'Curtains',
      labels: { count: 'Rays', thick: 'Ray width', shape: 'Ray length', aux: 'Base glow', variation: 'Ray brightness spread', soft: 'Softness', angle: 'Light from (angle)' },
      hide: hideExcept(['count', 'thick', 'shape', 'aux', 'variation']),
      variants: { label: 'Style', options: ['Columns', 'Arcs'] },
      defaults: { count: 14, thick: 0.5, shape: 0.6, aux: 0.7, variation: 0.6, soft: 0.5, angle: 0, variant: 0 } },
    { id: 'fluted', name: 'Fluted',
      labels: { count: 'Ribs', rib: 'Refraction', aux: 'Dispersion', shape: 'Glow height', thick: 'Plume width', variation: 'Side lobes', soft: 'Rib edge softness' },
      hide: hideExcept(['count', 'rib', 'aux', 'shape', 'thick', 'variation']),
      variants: { label: 'Glow from', options: ['Bottom', 'Center'] },
      defaults: { count: 28, rib: 0.6, aux: 0.5, shape: 0.55, thick: 0.35, variation: 0.4, soft: 0.4, angle: 0, variant: 0 } },
  ];

  // Generic slider definitions; labels are overridden per mode.
  const PARAMS = [
    { key: 'count',     label: 'Count',            min: 1,    max: 40,  step: 1,     group: 'Shape' },
    { key: 'thick',     label: 'Width',            min: 0.05, max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'shape',     label: 'Shape',            min: 0,    max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'aux',       label: 'Extra',            min: 0,    max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'rib',       label: 'Ribs',             min: 0,    max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'seamPos',   label: 'Split position',   min: 0.05, max: 0.95, step: 0.01, group: 'Shape' },
    { key: 'seamBlur',  label: 'Seam blur',        min: 0,    max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'rowB',      label: 'Top row height (over 1 runs past the edge)', min: 0.3, max: 3, step: 0.01, group: 'Shape' },
    { key: 'variation', label: 'Randomness',       min: 0,    max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'soft',      label: 'Softness',         min: 0,    max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'scale',     label: 'Scale',            min: 0.3,  max: 3,   step: 0.01,  group: 'Shape' },
    { key: 'angle',     label: 'Angle',            min: 0,    max: 360, step: 1,     group: 'Shape' },
    { key: 'cx',        label: 'Center X',         min: -1,   max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'cy',        label: 'Center Y',         min: -1,   max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'colorMix',  label: 'Color direction',  min: 0,    max: 1,   step: 0.01,  group: 'Color' },
    { key: 'colorShift',label: 'Color offset',     min: -1,   max: 1,   step: 0.01,  group: 'Color' },
    { key: 'grain',     label: 'Amount',           min: 0,    max: 0.5, step: 0.005, group: 'Grain' },
    { key: 'grainSize', label: 'Size (px)',        min: 1,    max: 6,   step: 0.5,   group: 'Grain' },
    { key: 'grainColor',label: 'Color noise',      min: 0,    max: 1,   step: 0.01,  group: 'Grain' },
    { key: 'cycles',    label: 'Speed (cycles per loop)', min: 0, max: 6, step: 1,   group: 'Motion' },
    { key: 'loop',      label: 'Loop length (s)',  min: 2,    max: 30,  step: 0.5,   group: 'Motion' },
    { key: 'warp',      label: 'Warp',             min: 0,    max: 1,   step: 0.01,  group: 'Motion' },
    { key: 'warpScale', label: 'Warp scale',       min: 0.2,  max: 6,   step: 0.01,  group: 'Motion' },
    { key: 'glow',      label: 'Glow',             min: 0,    max: 1,   step: 0.01,  group: 'Finish' },
    { key: 'vignette',  label: 'Vignette',         min: 0,    max: 1,   step: 0.01,  group: 'Finish' },
    { key: 'bright',    label: 'Brightness',       min: 0.3,  max: 2,   step: 0.01,  group: 'Finish' },
    { key: 'contrast',  label: 'Contrast',         min: 0.5,  max: 2,   step: 0.01,  group: 'Finish' },
    { key: 'sat',       label: 'Saturation',       min: 0,    max: 2,   step: 0.01,  group: 'Finish' },
  ];

  const DEFAULTS = {
    mode: 'bars', variant: 0, layout: 0, seamPos: 0.5, seamBlur: 0.15, rowB: 1, count: 9, thick: 1, shape: 0.35, aux: 1, rib: 0, scale: 1, angle: 0, cx: 0, cy: 0,
    variation: 0.7, soft: 0.5, colorMix: 0.15, colorShift: 0, cycles: 1, loop: 8,
    warp: 0, warpScale: 1.5, glow: 0.2, grain: 0.06, grainSize: 1, grainColor: 0, vignette: 0.2, bright: 1, contrast: 1, sat: 1,
    seed: 7, bg: '#000000', colors: ['#f6a6c8', '#7b8cff', '#2b3cff', '#0a0f6b'],
  };

  const VERT = `#version 300 es
in vec2 aPos; void main(){ gl_Position = vec4(aPos,0.,1.); }`;

  const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uRes; uniform float uPhase; uniform int uMode;
uniform vec3 uCols[8]; uniform int uNCols; uniform vec3 uBg;
uniform float uCount, uThick, uShape, uScale, uAngle, uVar, uSoft, uMix, uShift;
uniform float uCycles, uWarp, uWarpScale, uGlow, uGrain, uVig, uBright, uContrast, uSat, uSeed;
uniform vec2 uCenter;
uniform float uAux, uRib, uGrainSize, uGrainColor, uPxScale, uSeamBlur, uSeamPos, uRowB; uniform int uVariant, uLayout;

// ---- grain: PCG integer hash -> Box-Muller Gaussian, smooth-interpolated for larger sizes
uint pcg(uint v){ uint s = v*747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s)*277803737u; return (w >> 22u) ^ w; }
float u01(uvec3 p){ return (float(pcg(p.x + pcg(p.y + pcg(p.z)))) + .5)/4294967296.; }
float gauss(ivec2 c, uint frame, uint ch){
  uvec3 k = uvec3(uint(c.x + 65536), uint(c.y + 65536), frame*7u + ch*1013u);
  float a = u01(k), b = u01(k + uvec3(0u, 0u, 50021u));
  return sqrt(-2.*log(a))*cos(6.28318530718*b);
}
float grainAt(vec2 frag, float cell, uint frame, uint ch){
  if (cell <= 1.) return gauss(ivec2(floor(frag)), frame, ch);
  vec2 g = frag/cell - .5; vec2 i = floor(g), f = g - i;
  f = f*f*(3. - 2.*f);
  ivec2 c = ivec2(i);
  float v = mix(mix(gauss(c, frame, ch), gauss(c + ivec2(1,0), frame, ch), f.x),
                mix(gauss(c + ivec2(0,1), frame, ch), gauss(c + ivec2(1,1), frame, ch), f.x), f.y);
  return v*1.6;   // bilinear blending lowers the spread; bring it back to roughly unit sigma
}
const float TAU = 6.28318530718;

float h11(float n){ return fract(sin(n*127.1 + uSeed*311.7)*43758.5453); }
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)) + uSeed*17.3)*43758.5453); }
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y);
}
float snoise(vec2 p){   // value noise with quintic fade: C2-smooth, no grid creases
  vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
// noise that loops in time: sample along a circle in noise space
vec2 loopOff(float r, float k){ float a = TAU*uPhase*k; return r*vec2(cos(a), sin(a)); }

// sRGB <-> linear and OKLab, so palette blends stay vivid
vec3 toLin(vec3 c){ return pow(c, vec3(2.2)); }
vec3 toSrgb(vec3 c){ return pow(max(c,0.), vec3(1./2.2)); }
vec3 lin2ok(vec3 c){
  float l=.4122214708*c.r+.5363325363*c.g+.0514459929*c.b;
  float m=.2119034982*c.r+.6806995451*c.g+.1073969566*c.b;
  float s=.0883024619*c.r+.2817188376*c.g+.6299787005*c.b;
  l=pow(l,1./3.); m=pow(m,1./3.); s=pow(s,1./3.);
  return vec3(.2104542553*l+.7936177850*m-.0040720468*s, 1.9779984951*l-2.4285922050*m+.4505937099*s, .0259040371*l+.7827717662*m-.8086757660*s);
}
vec3 ok2lin(vec3 c){
  float l=c.x+.3963377774*c.y+.2158037573*c.z, m=c.x-.1055613458*c.y-.0638541728*c.z, s=c.x-.0894841775*c.y-1.2914855480*c.z;
  l=l*l*l; m=m*m*m; s=s*s*s;
  return vec3(4.0767416621*l-3.3077115913*m+.2309699292*s, -1.2684380046*l+2.6097574011*m-.3413193965*s, -.0041960863*l-.7034186147*m+1.7076147010*s);
}
vec3 pal(float t){
  t = clamp(t, 0., 1.);
  if (uNCols < 2) return toLin(uCols[0]);
  float x = t*float(uNCols-1);
  int i = int(min(floor(x), float(uNCols-2)));
  vec3 a=uCols[0], b=uCols[1];
  for(int k=0;k<7;k++){ if(k==i){ a=uCols[k]; b=uCols[k+1]; } }
  return ok2lin(mix(lin2ok(toLin(a)), lin2ok(toLin(b)), smoothstep(0.,1.,x-float(i))));
}
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float aa(float d, float w){ return clamp(.5 - d/max(w,1e-4), 0., 1.); }

// One row of bars. y runs 0 at the bars' base to 1 at the far edge; salt gives a different random row.
vec4 barLayer(vec2 r, float y, float salt, float px, float ph, float hmul){
  float N = uCount;
  float spanX = uRes.x/min(uRes.x, uRes.y)/uScale;
  float x = (r.x + .5*spanX) * N / spanX;
  float i = floor(x), u = fract(x);
  float rnd = h11(i + salt), rnd2 = h11(i + 41. + salt);
  float c01 = (i + .5)/N;
  float prof = rnd;                                               // 0 random
  if (uVariant == 1) prof = c01;                                  // rising
  else if (uVariant == 2) prof = 1. - c01;                        // falling
  else if (uVariant == 3) prof = 1. - abs(2.*c01 - 1.);           // peak
  else if (uVariant == 4) prof = abs(2.*c01 - 1.);                // valley
  else if (uVariant == 5) prof = .5 + .5*sin(TAU*c01*1.5);        // wave
  float h01 = uVariant == 0 ? mix(1., rnd, uVar) : clamp(prof + (rnd - .5)*uVar, 0., 1.);
  float k = floor(rnd2*2.) + 1.;
  float top = (mix(uShape, uAux, h01) + .06*sin(TAU*(ph*k + rnd))*step(.001, uCycles))*hmul;   // >1 runs past the edge
  float s = max(uSoft*.8, .005)*max(hmul, .3);
  float a = 1. - smoothstep(top - s, top, y);
  if (uThick < .999) {                                            // gaps only when Bar width < 1
    float w = max(uThick, .02);
    a *= aa(abs(u - .5) - w*.5, px*N*1.5/max(spanX, .01));
  }
  float t = mix(clamp(y, 0., 1.)/max(top - s*.6, .05), c01, uMix*.6) + uShift;   // full colour where the fade starts
  vec3 col = pal(t) * mix(1., .55 + .45*sin(3.14159*u), uRib);    // fluted shading, 0 = flat
  return vec4(col, a);
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  float mn = min(uRes.x, uRes.y);
  vec2 p = (frag - .5*uRes)/mn;            // short side = 1
  float px = 1./mn;
  vec2 q = p - uCenter*.5;
  // domain warp (loops)
  if (uWarp > 0.) {
    vec2 o = loopOff(.6, uCycles);
    vec2 qa = q*uWarpScale;
    vec2 w = vec2(snoise(qa + o + 3.1)*.65 + snoise(qa*2.03 + o + 1.7)*.35, snoise(qa - o + 9.7)*.65 + snoise(qa*2.03 - o + 5.3)*.35) - .5;
    q += w*uWarp*.6;
  }
  vec3 bg = toLin(uBg);
  vec3 col = bg; float a = 0.; float t = 0.;
  float soft = uSoft;
  float ph = uPhase*uCycles;

  if (uMode == 0) { // BARS: columns, each a vertical palette run fading out at its own height
    vec2 r = rot(radians(uAngle)) * q / uScale;
    float y = r.y*uScale/(uRes.y/mn) + .5;                        // 0 bottom .. 1 top
    if (uLayout == 0) {
      vec4 L = barLayer(r, y, 0., px, ph, 1.);
      col = L.rgb; a = L.a;
    } else {
      // two rows of bars split at uSeamPos; the upper row has its own random heights
      float sp = clamp(uSeamPos, .05, .95);
      float yl = y/sp, yu = (y - sp)/(1. - sp);                   // 0..1 inside each half
      float lo = uLayout == 2 ? 1. - yl : yl;                     // 1 edges, 2 center, 3 stacked
      float up = uLayout == 1 ? 1. - yu : yu;
      vec4 A = barLayer(r, lo, 0., px, ph, 1.), B = barLayer(r, up, 101., px, ph, uRowB);
      vec3 ca = mix(bg, A.rgb, A.a), cb = mix(bg, B.rgb, B.a);
      float bw = max(uSeamBlur*.25, px*.5);
      float m = smoothstep(sp - bw, sp + bw, y);
      col = mix(ca, cb, m); a = 1.;
    }
  }
  else if (uMode == 1) { // STRIPES — diagonal bands over a palette sweep
    vec2 r = rot(radians(uAngle + 45.)) * q / uScale;
    float s = r.x*uCount + ph;
    float f = fract(s), i = floor(s);
    float w = clamp(uThick, .03, .97);
    float edgeW = px*uCount/uScale*1.5 + soft*.25;
    a = aa(abs(f - w*.5) - w*.5, edgeW);
    vec2 ru = rot(radians(uAngle)) * q;
    float along = ru.y*.8 + .5;
    t = mix(along, 1. - fract(i/uCount*.37 + h11(i)*uVar), uMix*.5) + uShift;
    a *= mix(1., smoothstep(-.1, .9, along), uShape);
    col = pal(t);
  }
  else if (uMode == 2 || uMode == 3) { // RINGS / BURST — polar
    vec2 r = rot(radians(uAngle)) * q / uScale;
    float rad = length(r) * 2.;
    float ang = atan(r.y, r.x)/TAU + .5;
    float inner = mix(.05, .85, uShape), outer = 1.;
    if (uMode == 2) {
      float N = uCount;
      float x = (rad - inner)/(outer - inner) * N;
      float i = floor(x), u = fract(x);
      float rnd = h11(i), rnd2 = h11(i+7.);
      float dir = rnd2 > .5 ? 1. : -1.;
      float k = dir*(floor(h11(i+13.)*2.)+1.);
      float cov = mix(1., mix(.25, .95, rnd), uVar);
      float local = fract(ang + rnd + ph*k);          // whole turns per loop: seamless
      float inside = step(0., x) * step(x, N);
      float w = max(uThick, .05);
      float radial = aa(abs(u - w*.5) - w*.5, px*2.*N/(outer-inner)/uScale + soft*.15);
      float arcd = (local - cov) ;
      float arc = cov >= .999 ? 1. : aa(max(-local, arcd), px*4./max(rad,.05) + .002);
      float tail = cov >= .999 ? 1. : mix(1., smoothstep(0., cov, local), soft);
      a = inside*radial*arc*tail;
      t = mix(i/max(N-1.,1.), local/cov, uMix) + uShift;
      col = pal(t) * mix(.8, 1.1, u);
    } else {
      float N = max(uCount, 3.);
      float aRot = fract(ang + ph);   // one full turn per cycle: seamless
      float x = aRot*N;
      float j = floor(x), u = fract(x);
      float rnd = h11(j);
      float len = mix(outer, mix(inner+.1, outer, rnd), uVar) + .08*uVar*sin(TAU*(ph + rnd));
      float w = max(uThick, .05);
      float seg = aa(abs(u - w*.5) - w*.5, px*N/max(rad,.05)*1.5);
      float s = max(soft*.25, px*2.);
      float rr = smoothstep(inner - s, inner, rad) * (1. - smoothstep(len - s, len, rad));
      a = seg*rr;
      t = mix((rad-inner)/(outer-inner), j/N, uMix) + uShift;
      col = pal(t);
    }
  }
  else if (uMode == 4) { // MESH — domain-warped liquid blobs
    vec2 r = rot(radians(uAngle)) * q / uScale;
    float z = mix(3., .7, uShape);
    vec2 o1 = loopOff(1.2, uCycles), o2 = loopOff(.9, -uCycles);
    vec2 w = vec2(fbm(r*z + o1), fbm(r*z + o2 + 5.2));
    float n = fbm(r*z + w*(1.5 + uVar*2.) + o1*.5);
    float sharp = mix(.5, .02, soft);
    n = smoothstep(.5 - sharp - .15, .5 + sharp + .15, n);
    t = n*(1.+uCount*.0) + uShift;
    t = mix(t, fract(t*max(1., floor(uCount/4.))), uMix*.5);
    a = 1.;
    col = pal(t);
  }
  else if (uMode == 6) { // BEAM: a soft sheet of light with long streaks and a hot spot
    vec2 r = rot(radians(uAngle - 20.)) * q / uScale;
    float d = r.y - uShape*1.2*r.x*r.x;
    float w = mix(.04, .7, uThick);
    float beam = exp(-pow(abs(d)/w, mix(3., 1.2, soft)) * 2.);
    vec2 o = loopOff(.7, uCycles);
    float streak = fbm(vec2(r.x*.35 + o.x, d/w*6. + o.y));
    beam *= 1. + uVar*1.6*(streak - .5)*2.;
    float hot = uAux*1.4*exp(-(r.x*r.x)*4. - (d/w)*(d/w)*3.);
    float v = max(beam, 0.)*.9 + hot;
    t = 1. - exp(-v*1.8) + uShift;
    a = 1.; col = pal(t);
  }
  else if (uMode == 7) { // FLOW: colour points blended with wide Gaussian falloffs (no creases), gentle silk
    vec2 r = rot(radians(uAngle)) * q / uScale;
    // low-frequency, quintic-smooth drift so the field bends without ripples
    vec2 lo = loopOff(.45, uCycles);
    r += .22*vec2(snoise(r*.9 + lo + 4.1), snoise(r*.9 - lo + 8.3)) - .11;
    float st = mix(1., 3., uThick);
    r.x /= st;
    vec2 ext = .5*uRes/mn;
    int n = int(clamp(uCount, 2., 8.));
    float sig = mix(.07, .42, soft);
    float d2s[8]; float dmin = 1e9;
    for (int k = 0; k < 8; k++) {
      if (k >= n) break;
      float fk = float(k);
      vec2 base = (vec2(h11(fk*3.1), h11(fk*7.7)) - .5) * ext * 2. * mix(.4, 1.2, uVar);
      float dir = h11(fk + 2.) > .5 ? 1. : -1.;
      base += .18*vec2(cos(TAU*(ph*dir + h11(fk))), sin(TAU*(ph*dir + h11(fk+5.))));
      vec2 dd = r - vec2(base.x/st, base.y);
      d2s[k] = dot(dd, dd); dmin = min(dmin, d2s[k]);
    }
    vec3 acc = vec3(0.); float ws = 0.;
    for (int k = 0; k < 8; k++) {
      if (k >= n) break;
      float wk = exp(-(d2s[k] - dmin)/(2.*sig*sig));      // subtract the nearest to stay in range
      int ci = k - (k/uNCols)*uNCols;
      acc += lin2ok(toLin(uCols[ci]))*wk; ws += wk;
    }
    col = ok2lin(acc/ws);
    float fold = sin(dot(r, vec2(.8, .6))*7. + snoise(r*1.2 + lo)*3.);
    col *= 1. + uShape*.22*fold;
    a = 1.;
  }
  else if (uMode == 8) { // CURTAINS: columns (or arcs) of light rising from a glowing base
    vec2 r = rot(radians(uAngle)) * q / uScale;
    vec2 ext = .5*uRes/mn/uScale;
    float yb = r.y + ext.y;                       // 0 at the bottom edge
    float len = mix(.15, 1.6, uShape);
    float L = uAux*1.2*exp(-yb/(len*.2));
    int n = int(uCount);
    for (int k = 0; k < 40; k++) {
      if (k >= n) break;
      float fk = float(k), rk = h11(fk), rk2 = h11(fk + 19.);
      float li = mix(1., rk2*1.6, uVar);
      float wk = mix(.01, .12, uThick)*(.5 + rk);
      if (uVariant == 1) {                        // arcs from below the frame
        float rr = length(r - vec2(0., -ext.y - .35));
        float rad = .35 + (fk + .5)/float(n)*(ext.y*2. + .2) + .02*sin(TAU*(ph + rk));
        L += li*exp(-pow((rr - rad)/wk, 2.))*exp(-yb/len)*.8;
      } else {
        float xk = (rk - .5)*2.*ext.x + .04*sin(TAU*(ph + rk2));
        L += li*exp(-pow((r.x - xk)/wk, 2.))*exp(-yb/(len*(.5 + rk2)));
      }
    }
    t = 1. - exp(-L*mix(1.1, .45, soft)) + uShift;
    a = 1.; col = pal(t);
  }
  else if (uMode == 9) { // FLUTED: a glow seen through ribbed glass
    vec2 r = rot(radians(uAngle)) * q / uScale;
    vec2 ext = .5*uRes/mn/uScale;
    float N = uCount;
    float rw = 2.*ext.x/N;
    float x = (r.x + ext.x)/rw;
    float u = fract(x);
    float bend = (u - .5)*rw*uRib*-2.5;           // each rib acts as a small lens
    float disp = uAux*.06*(u - .5);
    float sway = .05*sin(TAU*ph);
    float yb = uVariant == 1 ? abs(r.y) : r.y + ext.y;
    float w = mix(.06, .9, uThick), h = mix(.15, 1.8, uShape);
    float gr = 0., gg = 0., gb = 0.;
    for (int c = 0; c < 3; c++) {
      float xs = r.x + bend + sway + (float(c) - 1.)*disp;
      float wy = w*(1. + yb*.6);
      float g = exp(-pow(xs/wy, 2.))*exp(-yb/h);
      g += uVar*.7*exp(-pow((abs(xs) - wy*1.9)/(wy*.5), 2.))*exp(-yb/(h*.55));
      g = 1. - exp(-g*2.2);
      if (c == 0) gr = g; else if (c == 1) gg = g; else gb = g;
    }
    col = vec3(pal(gr + uShift).r, pal(gg + uShift).g, pal(gb + uShift).b);
    float edge = smoothstep(0., mix(.02, .25, soft), u)*smoothstep(1., 1. - mix(.02, .25, soft), u);
    col *= mix(1., .7 + .3*edge + .25*smoothstep(.75, 1., u)*edge, clamp(uRib*1.5, 0., 1.));
    a = 1.;
  }
  else { // HALO — soft radial glow, optional posterised steps
    vec2 r = rot(radians(uAngle)) * q / uScale;
    r.x *= mix(1., .55, uVar);
    float d = length(r)*2.;
    d += .05*sin(TAU*(ph + d*.5));
    float g = pow(clamp(d, 0., 1.5), mix(.5, 2.5, uShape));
    float steps = uCount;
    float gs = floor(g*steps)/steps;
    float stepped = mix(gs, g, soft);
    t = mix(stepped, 1. - stepped, uMix) + uShift;
    a = 1. - smoothstep(.75, 1.4, g);
    col = pal(t);
  }

  // glow: brighten the lit parts and bleed a little colour into the dark
  col *= 1. + uGlow*.6*a;
  vec3 c = mix(bg, col, a);
  c += pal(.5+uShift)*uGlow*.03*max(0., 1. - length(p)*.9);

  // grade (in linear-ish space)
  c *= uBright;
  vec3 sr = toSrgb(c);
  float lum = dot(sr, vec3(.2126,.7152,.0722));
  sr = mix(vec3(lum), sr, uSat);
  sr = (sr - .5)*uContrast + .5;
  // vignette
  vec2 vp = (frag/uRes - .5);
  sr *= 1. - uVig*smoothstep(.2, .85, length(vp)*1.25);
  // grain: changes every frame of the loop, deterministic per frame
  if (uGrain > 0.) {
    uint frame = uint(floor(uPhase*4096.));
    float cell = max(uGrainSize, 1.)*uPxScale;           // grain size in output pixels, kept in preview
    float amp = uGrain*.3*min(cell, 1.);                  // sub-pixel grain averages out in a downscaled preview
    float gm = grainAt(frag, cell, frame, 0u);
    vec3 gc = vec3(gm, grainAt(frag, cell, frame, 1u), grainAt(frag, cell, frame, 2u));
    vec3 n = mix(vec3(gm), gc, uGrainColor);
    float lum2 = dot(sr, vec3(.2126,.7152,.0722));
    float film = .55 + .45*(1. - pow(abs(lum2*2. - 1.), 2.));  // a little less in deep shadows and highlights
    sr += n*amp*film;
  }
  // triangular dither of about one 8-bit step: removes banding in smooth gradients
  uvec3 dk = uvec3(uint(frag.x), uint(frag.y), uint(floor(uPhase*4096.)) + 911u);
  sr += (u01(dk) + u01(dk + uvec3(0u, 0u, 7919u)) - 1.)/255.;
  outColor = vec4(clamp(sr, 0., 1.), 1.);
}`;

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return [0, 0, 0];
    const n = parseInt(m[1], 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }

  class GradientRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, premultipliedAlpha: false });
      if (!gl) throw new Error('WebGL2 is not available in this browser.');
      this.gl = gl;
      const sh = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      this.prog = prog;
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      this.u = {};
      const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const info = gl.getActiveUniform(prog, i);
        const name = info.name.replace(/\[0\]$/, '');
        this.u[name] = gl.getUniformLocation(prog, info.name);
      }
    }

    /** Draw one frame. phase is 0..1 through the loop. */
    render(state, width, height, phase, pxScale) {
      const { gl, canvas, u } = this;
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.prog);
      const s = Object.assign({}, DEFAULTS, state);
      const cols = (s.colors && s.colors.length ? s.colors : DEFAULTS.colors).slice(0, 8);
      const flat = new Float32Array(24);
      cols.forEach((c, i) => flat.set(hexToRgb(c), i * 3));
      gl.uniform3fv(u.uCols, flat);
      gl.uniform1i(u.uNCols, cols.length);
      gl.uniform3fv(u.uBg, hexToRgb(s.bg));
      gl.uniform2f(u.uRes, width, height);
      gl.uniform1f(u.uPhase, ((phase % 1) + 1) % 1);
      gl.uniform1i(u.uMode, Math.max(0, MODES.findIndex(m => m.id === s.mode)));
      const f = (name, v) => { if (u[name]) gl.uniform1f(u[name], v); };
      f('uCount', s.count); f('uThick', s.thick); f('uShape', s.shape); f('uScale', s.scale);
      f('uAngle', s.angle); f('uVar', s.variation); f('uSoft', s.soft); f('uMix', s.colorMix);
      f('uShift', s.colorShift); f('uCycles', s.cycles); f('uWarp', s.warp); f('uWarpScale', s.warpScale);
      f('uGlow', s.glow); f('uGrain', s.grain); f('uVig', s.vignette); f('uBright', s.bright);
      f('uContrast', s.contrast); f('uSat', s.sat); f('uSeed', s.seed);
      f('uPxScale', pxScale > 0 ? pxScale : 1);
      f('uAux', s.aux); f('uRib', s.rib); f('uGrainSize', s.grainSize); f('uGrainColor', s.grainColor);
      if (u.uVariant) gl.uniform1i(u.uVariant, s.variant | 0);
      if (u.uLayout) gl.uniform1i(u.uLayout, s.layout | 0);
      f('uSeamBlur', s.seamBlur); f('uSeamPos', s.seamPos); f('uRowB', s.rowB);
      gl.uniform2f(u.uCenter, s.cx, s.cy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  global.GradientLab = { GradientRenderer, MODES, PARAMS, DEFAULTS, hexToRgb };
})(typeof window !== 'undefined' ? window : globalThis);
