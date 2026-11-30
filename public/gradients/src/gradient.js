/* Gradient renderer: one WebGL2 fragment shader, six modes, seamless loops.
   Shared by the web app (index.html) and the Figma plugin (figma-plugin/ui.html). */
(function (global) {
  'use strict';

  const MODES = [
    { id: 'bars',    name: 'Bars',    shape: 'Height spread' },
    { id: 'stripes', name: 'Stripes', shape: 'Fade' },
    { id: 'rings',   name: 'Rings',   shape: 'Inner radius' },
    { id: 'burst',   name: 'Burst',   shape: 'Inner radius' },
    { id: 'mesh',    name: 'Mesh',    shape: 'Blob size' },
    { id: 'halo',    name: 'Halo',    shape: 'Falloff' },
  ];

  // Slider definitions. `shape` label changes per mode (see MODES).
  const PARAMS = [
    { key: 'count',     label: 'Count',            min: 1,    max: 40,  step: 1,     group: 'Shape' },
    { key: 'thick',     label: 'Fill',             min: 0.05, max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'shape',     label: 'Shape',            min: 0,    max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'scale',     label: 'Scale',            min: 0.3,  max: 3,   step: 0.01,  group: 'Shape' },
    { key: 'angle',     label: 'Angle',            min: 0,    max: 360, step: 1,     group: 'Shape' },
    { key: 'cx',        label: 'Center X',         min: -1,   max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'cy',        label: 'Center Y',         min: -1,   max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'variation', label: 'Randomness',       min: 0,    max: 1,   step: 0.01,  group: 'Shape' },
    { key: 'soft',      label: 'Softness',         min: 0,    max: 1,   step: 0.01,  group: 'Color' },
    { key: 'colorMix',  label: 'Color direction',  min: 0,    max: 1,   step: 0.01,  group: 'Color' },
    { key: 'colorShift',label: 'Color offset',     min: -1,   max: 1,   step: 0.01,  group: 'Color' },
    { key: 'cycles',    label: 'Speed (cycles per loop)', min: 0, max: 6, step: 1,   group: 'Motion' },
    { key: 'loop',      label: 'Loop length (s)',  min: 2,    max: 30,  step: 0.5,   group: 'Motion' },
    { key: 'warp',      label: 'Warp',             min: 0,    max: 1,   step: 0.01,  group: 'Motion' },
    { key: 'warpScale', label: 'Warp scale',       min: 0.2,  max: 6,   step: 0.01,  group: 'Motion' },
    { key: 'glow',      label: 'Glow',             min: 0,    max: 1,   step: 0.01,  group: 'Finish' },
    { key: 'grain',     label: 'Grain',            min: 0,    max: 0.3, step: 0.005, group: 'Finish' },
    { key: 'vignette',  label: 'Vignette',         min: 0,    max: 1,   step: 0.01,  group: 'Finish' },
    { key: 'bright',    label: 'Brightness',       min: 0.3,  max: 2,   step: 0.01,  group: 'Finish' },
    { key: 'contrast',  label: 'Contrast',         min: 0.5,  max: 2,   step: 0.01,  group: 'Finish' },
    { key: 'sat',       label: 'Saturation',       min: 0,    max: 2,   step: 0.01,  group: 'Finish' },
  ];

  const DEFAULTS = {
    mode: 'bars', count: 9, thick: 1, shape: 0.5, scale: 1, angle: 0, cx: 0, cy: 0,
    variation: 0.6, soft: 0.5, colorMix: 0.5, colorShift: 0, cycles: 1, loop: 8,
    warp: 0, warpScale: 1.5, glow: 0.2, grain: 0.06, vignette: 0.2, bright: 1, contrast: 1, sat: 1,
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
const float TAU = 6.28318530718;

float h11(float n){ return fract(sin(n*127.1 + uSeed*311.7)*43758.5453); }
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)) + uSeed*17.3)*43758.5453); }
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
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

void main(){
  vec2 frag = gl_FragCoord.xy;
  float mn = min(uRes.x, uRes.y);
  vec2 p = (frag - .5*uRes)/mn;            // short side = 1
  float px = 1./mn;
  vec2 q = p - uCenter*.5;
  // domain warp (loops)
  if (uWarp > 0.) {
    vec2 o = loopOff(.6, uCycles);
    vec2 w = vec2(fbm(q*uWarpScale + o + 3.1), fbm(q*uWarpScale - o + 9.7)) - .5;
    q += w*uWarp*.6;
  }
  vec3 bg = toLin(uBg);
  vec3 col = bg; float a = 0.; float t = 0.;
  float soft = uSoft;
  float ph = uPhase*uCycles;

  if (uMode == 0) { // BARS — vertical columns, each a vertical palette run fading to dark
    vec2 r = rot(radians(uAngle)) * q / uScale;
    float N = uCount;
    float x = (r.x + .5*uRes.x/mn/uScale) * N / (uRes.x/mn/uScale);
    float i = floor(x), u = fract(x);
    float rnd = h11(i), rnd2 = h11(i+41.);
    float y = r.y*uScale/(uRes.y/mn) + .5;                       // 0 bottom .. 1 top
    float k = floor(rnd2*2.)+1.;
    float top = mix(1., mix(.35, 1., rnd), uShape*uVar*2.) + .12*uVar*sin(TAU*(ph*k + rnd));
    float s = max(soft*.8, .01);
    a = 1. - smoothstep(top - s, top, y);
    float w = max(uThick, .02);
    a *= aa(abs(u - w*.5) - w*.5, px*N*2.);
    t = mix(y/max(top,.05), (i+.5)/N, uMix*.6) + uShift + (rnd-.5)*uVar*.15;
    float edge = mix(.72, 1., smoothstep(0., 1., u/w));            // ribbed column shading
    col = pal(t) * edge;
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
  float gseed = floor(uPhase*1000.);
  float gn = h21(frag + gseed*1.37) - .5;
  sr += gn*uGrain;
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
    render(state, width, height, phase) {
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
      gl.uniform2f(u.uCenter, s.cx, s.cy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  global.GradientLab = { GradientRenderer, MODES, PARAMS, DEFAULTS, hexToRgb };
})(typeof window !== 'undefined' ? window : globalThis);
