import {
  HalfFloatType,
  LinearFilter,
  Vector2,
  type PerspectiveCamera,
  type ShaderMaterial,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { drawQuad, pass, target } from "./quad";

const LEVELS = 6;

/** Lens and film: depth of field, bloom, exposure, tone curve, grain. */
export class Post {
  private down: WebGLRenderTarget[] = [];
  private up: WebGLRenderTarget[] = [];
  private coc: WebGLRenderTarget;
  private dof: WebGLRenderTarget;
  private mDown: ShaderMaterial;
  private mUp: ShaderMaterial;
  private mCoc: ShaderMaterial;
  private mDof: ShaderMaterial;
  private mFinal: ShaderMaterial;
  focus = 1.2;
  aperture = 1;
  exposure = 1;
  bloom = 0.055;
  underwater = 0;
  dofOn = true;
  private w = 2;
  private h = 2;

  constructor() {
    const t = () => target(2, 2, { type: HalfFloatType });
    for (let i = 0; i < LEVELS; i++) {
      this.down.push(t());
      this.up.push(t());
    }
    this.coc = t();
    this.dof = t();
    this.mDown = pass(
      `uniform sampler2D tI; uniform vec2 uT; uniform float uFirst; varying vec2 vUv;
       vec3 s(vec2 o){ vec3 c = texture2D(tI, vUv + o * uT).rgb; return uFirst > .5 ? min(c, vec3(24.)) / (1. + dot(min(c, vec3(24.)), vec3(.2126,.7152,.0722)) * .1) : c; }
       void main(){ vec3 a = s(vec2(0.)) * .125; a += (s(vec2(-1.,-1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.)) + s(vec2(1.,1.))) * .125;
       a += (s(vec2(-2.,0.)) + s(vec2(2.,0.)) + s(vec2(0.,-2.)) + s(vec2(0.,2.))) * .0625; a += (s(vec2(-2.,-2.)) + s(vec2(2.,-2.)) + s(vec2(-2.,2.)) + s(vec2(2.,2.))) * .03125; gl_FragColor = vec4(max(a, 0.), 1.); }`,
      { tI: { value: null }, uT: { value: new Vector2() }, uFirst: { value: 0 } },
    );
    this.mUp = pass(
      `uniform sampler2D tI; uniform sampler2D tB; uniform vec2 uT; varying vec2 vUv; void main(){ vec3 a = texture2D(tI, vUv).rgb * 4.;
       a += (texture2D(tI, vUv + vec2(uT.x, 0.)).rgb + texture2D(tI, vUv - vec2(uT.x, 0.)).rgb + texture2D(tI, vUv + vec2(0., uT.y)).rgb + texture2D(tI, vUv - vec2(0., uT.y)).rgb) * 2.;
       a += texture2D(tI, vUv + uT).rgb + texture2D(tI, vUv - uT).rgb + texture2D(tI, vUv + vec2(uT.x, -uT.y)).rgb + texture2D(tI, vUv + vec2(-uT.x, uT.y)).rgb;
       gl_FragColor = vec4(mix(texture2D(tB, vUv).rgb, a / 16., .72), 1.); }`,
      { tI: { value: null }, tB: { value: null }, uT: { value: new Vector2() } },
    );
    // Half resolution colour with a signed circle of confusion in alpha (pixels at half resolution).
    this.mCoc = pass(
      `uniform sampler2D tI; uniform sampler2D tD; uniform vec2 uNF; uniform float uFocus; uniform float uK; varying vec2 vUv;
       float lin(float z){ return uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)); }
       void main(){ vec2 px = 1. / vec2(textureSize(tD, 0)); float d = 1.;
       for (int i = 0; i < 9; i++) d = min(d, textureLod(tD, vUv + (vec2(float(i % 3), float(i / 3)) - 1.) * px, 0.).r);
       float z = lin(d); float c = (z - uFocus) / max(z, .02); c = sign(c) * max(abs(c) - .2, 0.);
       vec4 scene = texture2D(tI, vUv);
       // Fin depth is correct for the rays, but clear tissue also transmits the
       // background. Estimate its blur from beyond the edge of the membrane.
       if (scene.a < 0. && abs(c) < .2) {
         float farZ = d;
         for (int i = 0; i < 8; i++) {
           float a = float(i) * .785398;
           farZ = max(farZ, textureLod(tD, vUv + vec2(cos(a), sin(a)) * px * (5. * uK), 0.).r);
         }
         c = max(c, max(0., .8 - uFocus / lin(farZ)) * (1. + scene.a));
       }
       gl_FragColor = vec4(min(scene.rgb, vec3(30.)), clamp(c * uK, -14., 22.)); }`,
      {
        tI: { value: null },
        tD: { value: null },
        uNF: { value: new Vector2() },
        uFocus: { value: 1 },
        uK: { value: 1 },
      },
    );
    this.mDof = pass(
      `uniform sampler2D tI; uniform vec2 uT; varying vec2 vUv;
       void main(){ vec4 c = texture2D(tI, vUv); float reach = abs(c.a);
       for (int i = 0; i < 8; i++) { float a = float(i) * .7854; reach = max(reach, abs(texture2D(tI, vUv + vec2(cos(a), sin(a)) * 9. * uT).a)); }
       reach = clamp(reach, 1., 20.); vec3 s = c.rgb; float w = 1.; float big = 0.;
       for (int i = 0; i < 44; i++) { float r = sqrt((float(i) + .5) / 44.) * reach; float a = float(i) * 2.3999632; vec4 q = textureLod(tI, vUv + vec2(cos(a), sin(a)) * r * uT, 0.);
         float qc = q.a > c.a ? clamp(abs(q.a), 0., abs(c.a) * 1.6 + .5) : abs(q.a); float m = smoothstep(r - 1., r + 1., qc); s += mix(s / w, q.rgb, m); w += 1.; big += -q.a > r ? 1. : 0.; }
       gl_FragColor = vec4(s / w, max(smoothstep(1.2, 3.2, abs(c.a)), smoothstep(.0, .5, big / 44. - .3))); }`,
      { tI: { value: null }, uT: { value: new Vector2() } },
    );
    this.mFinal = pass(
      `uniform sampler2D tI; uniform sampler2D tB; uniform sampler2D tDof; uniform float uDof; uniform float uBloom; uniform float uExp; uniform float uTime; uniform float uWet; uniform vec2 uRes; varying vec2 vUv;
       uniform sampler2D tDepth; uniform vec2 uNF; uniform float uFocus;
       // Uchimura's tone curve: a straight mid section with a soft toe and shoulder keeps fish colours saturated.
       vec3 tone(vec3 x){ const float P = 1., a = 1., m = .22, l = .4, c = 1.25, b = 0.; float l0 = ((P - m) * l) / a, S0 = m + l0, S1 = m + a * l0, C2 = (a * P) / (P - S1), CP = -C2 / P;
         vec3 w0 = 1. - smoothstep(vec3(0.), vec3(m), x), w2 = step(vec3(m + l0), x), w1 = 1. - w0 - w2; return (m * pow(x / m, vec3(c)) + b) * w0 + (m + a * (x - m)) * w1 + (P - (P - S1) * exp(CP * (x - S0))) * w2; }
       vec3 srgb(vec3 c){ return mix(1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, c * 12.92, step(c, vec3(.0031308))); }
       float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
       void main(){ vec2 q = vUv - .5; vec2 uv = vUv;
         if (uWet > 0.) uv += uWet * .0016 * vec2(sin(uv.y * 22. + uTime * .9), cos(uv.x * 19. + uTime * .7));
         vec4 scene = texture2D(tI, uv);
         vec3 c = scene.rgb;
         if (uDof > .5) {
           vec2 t = 2. / uRes;
           vec4 d = texture2D(tDof, uv) * .4 + (texture2D(tDof, uv + t * vec2(.7, .7)) + texture2D(tDof, uv + t * vec2(-.7, .7)) + texture2D(tDof, uv + t * vec2(.7, -.7)) + texture2D(tDof, uv + t * vec2(-.7, -.7))) * .15;
           float membrane = 0.;
           if (scene.a < 0.) {
             float invZ = mix(1. / uNF.x, 1. / uNF.y, textureLod(tDepth, uv, 0.).r);
             membrane = smoothstep(0., .52, -scene.a) * (1. - smoothstep(.2, .4, abs(1. - uFocus * invZ)));
           }
           c = mix(c, d.rgb, d.a * (1. - membrane));
         }
         vec3 spread = texture2D(tB, uv).rgb;
         c = mix(c, spread, uBloom);
         // Only the light above the shoulder blooms beyond the ordinary lens scatter.
         c += spread * (uBloom * 2.4 * smoothstep(.5, 1.65, dot(spread, vec3(.2126,.7152,.0722)) * uExp));
         c *= uExp * (1. - dot(q, q) * .42);
         c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.06);
         vec3 t = tone(max(c, 0.)); vec3 lum = vec3(max(max(c.r, c.g), c.b)); t = mix(t, c / max(lum, 1e-4) * tone(lum), .35);
         t = srgb(t); t += (hash(gl_FragCoord.xy) - .5) * (1.6 / 255.);
         gl_FragColor = vec4(t, 1.); }`,
      {
        tI: { value: null },
        tB: { value: null },
        tDof: { value: null },
        tDepth: this.mCoc.uniforms.tD,
        uNF: this.mCoc.uniforms.uNF,
        uFocus: this.mCoc.uniforms.uFocus,
        uDof: { value: 1 },
        uBloom: { value: 0.05 },
        uExp: { value: 1 },
        uTime: { value: 0 },
        uWet: { value: 0 },
        uRes: { value: new Vector2() },
      },
    );
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    let x = w,
      y = h;
    for (let i = 0; i < LEVELS; i++) {
      x = Math.max(2, x >> 1);
      y = Math.max(2, y >> 1);
      this.down[i].setSize(x, y);
      this.up[i].setSize(x, y);
    }
    this.coc.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
    this.dof.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
  }

  render(
    r: WebGLRenderer,
    scene: WebGLRenderTarget,
    cam: PerspectiveCamera,
    out: WebGLRenderTarget | null,
    time: number,
  ) {
    r.autoClear = false;
    let src = scene;
    for (let i = 0; i < LEVELS; i++) {
      this.mDown.uniforms.tI.value = src.texture;
      (this.mDown.uniforms.uT.value as Vector2).set(1 / src.width, 1 / src.height);
      this.mDown.uniforms.uFirst.value = i === 0 ? 1 : 0;
      drawQuad(r, this.mDown, this.down[i]);
      src = this.down[i];
    }
    let low = this.down[LEVELS - 1];
    for (let i = LEVELS - 2; i >= 0; i--) {
      this.mUp.uniforms.tI.value = low.texture;
      this.mUp.uniforms.tB.value = this.down[i].texture;
      (this.mUp.uniforms.uT.value as Vector2).set(1 / low.width, 1 / low.height);
      drawQuad(r, this.mUp, this.up[i]);
      low = this.up[i];
    }
    if (this.dofOn) {
      const c = this.mCoc.uniforms;
      c.tI.value = scene.texture;
      c.tD.value = scene.depthTexture;
      (c.uNF.value as Vector2).set(cam.near, cam.far);
      c.uFocus.value = this.focus;
      c.uK.value = this.aperture * this.h * 0.016;
      drawQuad(r, this.mCoc, this.coc);
      this.coc.texture.minFilter = LinearFilter;
      this.mDof.uniforms.tI.value = this.coc.texture;
      // The circle of confusion is already scaled to the capture height by uK.
      (this.mDof.uniforms.uT.value as Vector2).set(1 / this.coc.width, 1 / this.coc.height);
      drawQuad(r, this.mDof, this.dof);
    }
    const u = this.mFinal.uniforms;
    u.tI.value = scene.texture;
    u.tB.value = low.texture;
    u.tDof.value = this.dof.texture;
    u.uDof.value = this.dofOn ? 1 : 0;
    u.uBloom.value = this.bloom;
    u.uExp.value = this.exposure;
    u.uTime.value = time % (20 * Math.PI);
    u.uWet.value = this.underwater;
    (u.uRes.value as Vector2).set(this.w, this.h);
    drawQuad(r, this.mFinal, out);
  }

  dispose() {
    for (const t of [...this.down, ...this.up, this.coc, this.dof]) t.dispose();
    for (const m of [this.mDown, this.mUp, this.mCoc, this.mDof, this.mFinal]) m.dispose();
  }
}
