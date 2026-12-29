import {
  CanvasTexture,
  Color,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshPhysicalMaterial,
  PlaneGeometry,
  BufferAttribute,
  Vector4,
} from "three";
import type { Words as Printed } from "../api";
import { aquaMaterial } from "../gl/material";
import type { Shared } from "../gl/shared";
import type { Waves } from "../water/waves";

/** How far behind the front glass the letters stand, m: before all that grows, with room for a fish to pass in front. */
export const BEHIND_GLASS = 0.05;
/** Share of a capital that is under water. */
const SINK = 0.36;
/** From how high they fall in, m. */
const HEIGHT = 0.075;
const GRAVITY = 1.5;
const SPRING = { stiffness: 95, damping: 6.5 };
const GONE_S = 0.5;
/** They come once the tank can be seen. */
const FIRST_S = 0.45;

/** Letters that float in the tank. Everything about them is real: the glass, the light on them and what swims past. */
export class Words {
  readonly mesh: Mesh<PlaneGeometry, MeshPhysicalMaterial>;
  private print: Printed | null = null;
  private shown = { value: 0 };
  private picture: { value: CanvasTexture | null } = { value: null };
  /** Middle and size of the picture, m. */
  private place = { value: new Vector4(0, 0, 1, 1) };
  /** Height of the middle of the picture when they rest, and how far above that they are now, m. */
  private rest = 0;
  private up = 0;
  private speed = 0;
  private wait = 0;
  private falls = false;
  private leaves = false;
  private seen = false;

  constructor(shared: Shared) {
    const geometry = new PlaneGeometry(1, 1);
    geometry.setAttribute("aData", new BufferAttribute(new Float32Array(16), 4));
    const material = aquaMaterial(
      new MeshPhysicalMaterial({
        color: new Color("#eef6e8"),
        roughness: 0.7,
        specularIntensity: 0.3,
        transparent: true,
      }),
      shared,
      {
        key: "words",
        fragmentPars:
          "uniform float uWords; uniform sampler2D tWords; uniform vec4 uPlace; uniform sampler2D uWaves;",
        // Every wave bends what is under it. They have to be read in any light, so much of it is their own, and less
        // of that under water, where the light of the lamp plays on them.
        surface: `vec2 wordsAt = (vTank.xy - uPlace.xy) / uPlace.zw + .5;
float wordsDeep = clamp((uTank.y - vTank.y) / .012, 0., 1.);
wordsAt.x += wordsDeep * clamp(texture2D(uWaves, vTank.xz / (2. * uTank.xz) + .5).y * .02, -.004, .004) / uPlace.z;
diffuseColor.a = texture2D(tWords, wordsAt).a * uWords;
if (diffuseColor.a < .03) discard;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .86, .78), wordsDeep);
totalEmissiveRadiance += diffuseColor.rgb * mix(.5, .2, wordsDeep);`,
        uniforms: { uWords: this.shown, tWords: this.picture, uPlace: this.place },
      },
    );
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** `perM` is how many px a metre has where they stand, and `left` where the middle of the tank is in the window. */
  set(
    print: Printed | null,
    perM: number,
    middle: number,
    z: number,
    water: number,
    still: boolean,
  ) {
    if (!print) {
      this.leaves = true;
      return;
    }
    if (print.picture !== this.print?.picture) {
      const map = new CanvasTexture(print.picture);
      map.anisotropy = 4;
      map.minFilter = LinearMipmapLinearFilter;
      map.magFilter = LinearFilter;
      this.picture.value?.dispose();
      this.picture.value = map;
    }
    const { left, width, height, baseline, capital } = print;
    this.mesh.scale.set(width / perM, height / perM, 1);
    this.rest = water + (baseline - SINK * capital - height / 2) / perM;
    this.mesh.position.set((left + width / 2 - middle) / perM, 0, z);
    if (!this.print || this.leaves) {
      this.up = still ? 0 : HEIGHT;
      this.speed = 0;
      this.falls = !still;
      this.shown.value = still ? 1 : 0;
      this.wait = still ? 0 : FIRST_S;
    }
    this.leaves = false;
    this.print = print;
    this.seen = true;
    this.mesh.visible = true;
  }

  /** 0 when there are none, 1 when they can be read. */
  get presence(): number {
    return this.seen ? this.shown.value : 0;
  }

  /** Gone at once. Says whether there were any. */
  sink(): boolean {
    const were = this.seen;
    this.shown.value = 0;
    this.mesh.visible = this.seen = false;
    this.print = null;
    return were;
  }

  /** The reflections do without them. */
  setFar(on: boolean) {
    this.mesh.visible = this.seen && !on;
  }

  /** `spray` throws up a few drops where they meet the water. */
  step(dt: number, waves: Waves, still: boolean, spray: (x: number, z: number) => void) {
    if (!this.seen) return;
    if (this.leaves) {
      this.shown.value -= still ? 1 : dt / GONE_S;
      this.speed -= dt * 0.35;
      this.up += this.speed * dt;
      if (this.shown.value <= 0) this.sink();
    } else if ((this.wait -= dt) <= 0) {
      this.shown.value = Math.min(1, this.shown.value + dt / 0.16);
      if (this.falls) {
        this.speed -= GRAVITY * dt;
        if (this.up <= 0.004) {
          this.falls = false;
          this.splash(waves, 0.5);
          const { position, scale } = this.mesh;
          for (let n = 0; n < 12; n++)
            spray(position.x + ((n + Math.random()) / 12 - 0.5) * scale.x, position.z + 0.004);
          this.speed *= 0.42;
        }
      } else {
        const { stiffness, damping } = SPRING;
        this.speed -= (this.up * stiffness + this.speed * damping) * dt;
        if (Math.abs(this.speed) > 0.012) this.splash(waves, this.speed * dt * 14);
      }
      this.up += this.speed * dt;
    }
    const { position, scale } = this.mesh;
    position.y = this.rest + this.up;
    this.place.value.set(position.x, position.y, scale.x, scale.y);
  }

  /** Pushes the water along the foot of the letters. */
  private splash(waves: Waves, strength: number) {
    const { position, scale } = this.mesh;
    for (let i = 0; i < 14; i++)
      waves.splat(
        position.x + (Math.random() - 0.5) * scale.x,
        position.z,
        0.012 + Math.random() * 0.01,
        -strength * 0.4,
      );
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.picture.value?.dispose();
    this.mesh.material.dispose();
  }
}
