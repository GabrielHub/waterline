import {
  Color,
  DataUtils,
  EquirectangularReflectionMapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  PMREMGenerator,
  RepeatWrapping,
  type Texture,
  type WebGLCubeRenderTarget,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { drawQuad, pass, target } from "./quad";
import { solidTexture } from "./shared";

/** Shader lookup of the current room panorama in linear light. */
export const AQ_ENV = /* glsl */ `
uniform sampler2D uEnv;
uniform vec4 uLampRect; // y above the tank floor, half length, half width, brightness
uniform vec3 uLampTint;
#ifndef AQ_LIGHT
uniform float uBulbs;
#endif
vec3 aqEnv(vec3 d, float lod){ vec2 uv = vec2(atan(d.z, d.x) * .15915494 + .5, asin(clamp(d.y, -1., 1.)) * .31830989 + .5); return textureLod(uEnv, uv, lod).rgb; }
/** Room plus the lamp panel above the tank, for a ray leaving p. */
vec3 aqSky(vec3 p, vec3 d, float lod, float soft){
  vec3 c = aqEnv(d, lod);
  if (d.y > .02) {
    float t = (uLampRect.x - p.y) / d.y;
    vec2 hit = (p + d * t).xz;
    float a;
    if (uBulbs > 0.) {
      // Reflect each pendant at its actual centre. No light comes from between bulbs.
      float spacing = 2. * uLampRect.y / uBulbs;
      float i = clamp(floor((hit.x + uLampRect.y) / spacing), 0., uBulbs - 1.);
      hit.x -= (i + .5) * spacing - uLampRect.y;
      a = 1. - smoothstep(1. - soft, 1. + soft, length(hit) / uLampRect.z);
    } else {
      vec2 q = abs(hit) / uLampRect.yz;
      a = (1. - smoothstep(1. - soft, 1. + soft, q.x)) * (1. - smoothstep(1. - soft * 2., 1. + soft * 2., q.y));
    }
    c += uLampTint * uLampRect.w * a * step(0., t);
  }
  return c;
}`;

const panorama = () =>
  target(1024, 512, {
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    wrapS: RepeatWrapping,
  });

/** Blends the room's day and evening panoramas into one linear environment and prefilters it for materials. */
export class Environment {
  readonly map: WebGLRenderTarget;
  private pmrem: PMREMGenerator;
  private filtered: WebGLRenderTarget | null = null;
  private mix = pass(
    `uniform sampler2D tDay; uniform sampler2D tEve; uniform vec3 uDay; uniform vec3 uEve; varying vec2 vUv; vec3 dec(vec3 c){ return pow(c, vec3(2.2)) * 8.; }
     void main(){ gl_FragColor = vec4(dec(texture2D(tDay, vUv).rgb) * uDay + dec(texture2D(tEve, vUv).rgb) * uEve, 1.); }`,
    {
      tDay: { value: solidTexture(70, 72, 74) },
      tEve: { value: solidTexture(60, 48, 38) },
      uDay: { value: new Color(0, 0, 0) },
      uEve: { value: new Color(1, 1, 1) },
    },
  );

  constructor(r: WebGLRenderer) {
    this.map = panorama();
    this.map.texture.mapping = EquirectangularReflectionMapping;
    this.pmrem = new PMREMGenerator(r);
  }

  update(
    r: WebGLRenderer,
    day: Texture | null,
    evening: Texture | null,
    gainDay: Color,
    gainEvening: Color,
  ): Texture {
    if (day) this.mix.uniforms.tDay.value = day;
    if (evening) this.mix.uniforms.tEve.value = evening;
    (this.mix.uniforms.uDay.value as Color).copy(gainDay);
    (this.mix.uniforms.uEve.value as Color).copy(gainEvening);
    drawQuad(r, this.mix, this.map);
    r.setRenderTarget(null);
    // The type asks for a cube target, but the generator reuses the one it returned before.
    this.filtered = this.pmrem.fromEquirectangular(
      this.map.texture,
      this.filtered as unknown as WebGLCubeRenderTarget | null,
    );
    return this.filtered.texture;
  }

  /** Mean light of the room by day and in the evening. Reads pixels back, so call it only when the room changes. */
  async meter(
    r: WebGLRenderer,
    day: Texture | null,
    evening: Texture | null,
    outDay: Color,
    outEvening: Color,
  ) {
    if (day) this.mix.uniforms.tDay.value = day;
    if (evening) this.mix.uniforms.tEve.value = evening;
    // Not the map itself: that is in the picture meanwhile.
    const map = panorama();
    this.mean.uniforms.tI.value = map.texture;
    for (const out of [outDay, outEvening]) {
      (this.mix.uniforms.uDay.value as Color).setScalar(out === outDay ? 1 : 0);
      (this.mix.uniforms.uEve.value as Color).setScalar(out === outEvening ? 1 : 0);
      drawQuad(r, this.mix, map);
      drawQuad(r, this.mean, this.one);
      r.setRenderTarget(null);
      await r.readRenderTargetPixelsAsync(this.one, 0, 0, 1, 1, this.px);
      const v = (i: number) => DataUtils.fromHalfFloat(this.px[i]);
      out.setRGB(v(0), v(1), v(2));
    }
    map.dispose();
  }
  private one = target(1, 1);
  private px = new Uint16Array(4);
  private mean = pass(
    "uniform sampler2D tI; void main(){ vec3 s = vec3(0.); float w = 0.; for (int j = 0; j < 8; j++) for (int i = 0; i < 16; i++) { float k = sin((float(j) + .5) / 8. * 3.14159); s += textureLod(tI, vec2((float(i) + .5) / 16., (float(j) + .5) / 8.), 6.).rgb * k; w += k; } gl_FragColor = vec4(s / w, 1.); }",
    { tI: { value: null } },
  );

  dispose() {
    this.one.dispose();
    this.mean.dispose();
    this.map.dispose();
    this.filtered?.dispose();
    this.pmrem.dispose();
    this.mix.dispose();
  }
}
