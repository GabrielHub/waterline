import { DoubleSide, ShaderMaterial } from "three";
import type { Material, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Texture } from "three";
import {
  AQ_COMMON,
  AQ_LIGHT_FRAGMENT,
  AQ_REFRACT_VERTEX,
  type Shared,
  type Uniforms,
} from "./shared";

export interface AquaOptions {
  /** Declarations for the deformation code. */
  vertexPars?: string;
  /**
   * GLSL run in local space before instancing. May change `aqP` (position) and `aqN` (normal).
   * `aqBase` is the tank-space position of the undeformed vertex.
   */
  deform?: string;
  fragmentPars?: string;
  /** GLSL run after the maps are read. May change `diffuseColor`, `roughnessFactor`, `normal`. */
  surface?: string;
  /** Light carried through thin tissue, 0..1. */
  translucency?: number;
  /** Tint of transmitted light. */
  transmitTint?: [number, number, number];
  uniforms?: Uniforms;
  shadowTaps?: number;
  /** Seen in cross-section: no pattern of light and no cast shadow reaches it. */
  buried?: boolean;
  /** An upright pane. */
  pane?: boolean;
  /** Stable key describing the injected code. */
  key: string;
  castShadow?: boolean;
}

const BASE_POSITION = /* glsl */ `
vec4 aqW0 = vec4(position, 1.);
#ifdef USE_INSTANCING
aqW0 = instanceMatrix * aqW0;
#endif
vec3 aqBase = (uW2T * (modelMatrix * aqW0)).xyz;
vec3 aqP = position;
vec3 aqN = normal;
`;

/** Turn a standard material into one that is lit, refracted and tinted by the tank. */
export function aquaMaterial<T extends MeshStandardMaterial | MeshPhysicalMaterial>(
  mat: T,
  shared: Shared,
  opts: AquaOptions,
): T {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, opts.uniforms ?? {});
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\n${AQ_COMMON}\n${AQ_REFRACT_VERTEX}\nattribute vec4 aData;\n${opts.vertexPars ?? ""}\nvarying vec3 vTank;\nvarying vec3 vToEye;\nvarying float vPath;`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `${BASE_POSITION}\n${opts.deform ?? ""}\nvec3 objectNormal = aqN;\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif`,
      )
      .replace(
        "#include <begin_vertex>",
        "vec3 transformed = aqP;\n#ifdef USE_ALPHAHASH\nvPosition = position;\n#endif",
      )
      .replace(
        "vViewPosition = - mvPosition.xyz;",
        /* glsl */ `vViewPosition = - mvPosition.xyz;
        vec4 aqW = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
        aqW = instanceMatrix * aqW;
        #endif
        aqW = modelMatrix * aqW;
        vTank = (uW2T * aqW).xyz;
        vec3 aqC; vec3 aqA = aqApparent(aqW.xyz, cameraPosition, aqC, vPath);
        vToEye = mat3(viewMatrix) * (aqC - aqW.xyz);
        gl_Position = projectionMatrix * viewMatrix * vec4(aqA, 1.);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\n#define AQ_SHADOW_TAPS ${opts.shadowTaps ?? 12}\n${AQ_COMMON}\n${AQ_LIGHT_FRAGMENT}\n${opts.fragmentPars ?? ""}\nvarying vec3 vTank;\nvarying vec3 vToEye;\nvarying float vPath;`,
      )
      .replace(
        "#include <clipping_planes_fragment>",
        "#include <clipping_planes_fragment>\nif (uClip * (vTank.y - uTank.y) > 0.) discard;",
      )
      .replace(
        "#include <clearcoat_normal_fragment_begin>",
        `${opts.surface ?? ""}
        // Broaden specular highlights where the normal map changes within a pixel.
        // Three already accounts for changes of the underlying geometric normal.
        #ifdef USE_NORMALMAP
          vec3 aqDetail = normal - nonPerturbedNormal;
          vec3 aqDx = dFdx(aqDetail), aqDy = dFdy(aqDetail);
          float aqVariance = min(.08, .12 * (dot(aqDx, aqDx) + dot(aqDy, aqDy)));
          roughnessFactor = sqrt(roughnessFactor * roughnessFactor + aqVariance);
        #endif
        #include <clearcoat_normal_fragment_begin>`,
      )
      .replace(
        "#include <lights_fragment_maps>",
        /* glsl */ `#include <lights_fragment_maps>
        // The room is outside the glass. Its diffuse light cannot reach a pocket
        // beneath the wood as easily as it reaches an exposed leaf or fish.
        float aqOpen = aqOpenness(aqShadowUv(vTank), vTank.y);
        vec3 aqTr = exp(-uAbsorb * max(uTank.y - vTank.y, 0.));
        irradiance *= aqTr * mix(.18, .92, aqOpen);
        irradiance += aqAmbientAt(vTank, aqNt, aqOpen);
        #ifdef AQ_AO
          irradiance *= AQ_AO;
        #endif
        radiance *= aqTr * mix(.42, 1., aqOpen);`,
      )
      .replace("#include <lights_fragment_begin>", "#AQ_LIGHTS");
    shader.fragmentShader = shader.fragmentShader.replace("#AQ_LIGHTS", () => aquaLights(opts));
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      "if (uClip > -.5) outgoingLight = aqThroughWater(outgoingLight, vPath);\n#include <opaque_fragment>",
    );
  };
  mat.customProgramCacheKey = () =>
    `aqua:${opts.key}:${opts.shadowTaps ?? 12}:${opts.translucency ?? 0}`;
  return mat;
}

/** Replaces three's light loop: one lamp shaped by the water, ambient from the tank, reflections from the room. */
function aquaLights(o: AquaOptions): string {
  const tint = (o.transmitTint ?? [1.05, 1.2, 0.5]).map((v) => v.toFixed(3)).join(",");
  return /* glsl */ `
// A mirrored pass draws the tank flipped, but it is lit as it stands: undo the flip before any light is added.
#define AQF(v) ((viewMatrix * vec4(mat3(uW2T) * (vec4(v, 0.) * viewMatrix).xyz, 0.)).xyz)
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = AQF(normal);
vec3 geometryViewDir = normalize(AQF(vToEye));
vec3 geometryClearcoatNormal = vec3(0.);
#ifdef USE_CLEARCOAT
geometryClearcoatNormal = AQF(clearcoatNormal);
#endif
#ifdef USE_IRIDESCENCE
float dotNVi = saturate(dot(geometryNormal, geometryViewDir));
material.iridescence = material.iridescenceThickness == 0. ? 0. : saturate(material.iridescence);
if (material.iridescence > 0.) {
  vec3 iriD = evalIridescence(AQ_IOR, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor);
  vec3 iriM = evalIridescence(AQ_IOR, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.diffuseColor);
  material.iridescenceFresnel = mix(iriD, iriM, material.metalness);
  material.iridescenceF0Dielectric = Schlick_to_F0(iriD, 1., dotNVi);
  material.iridescenceF0Metallic = Schlick_to_F0(iriM, 1., dotNVi);
}
#endif
float dotNVms = saturate(dot(geometryNormal, geometryViewDir));
material.dfg = textureLod(dfgLUT, vec2(material.roughness, dotNVms), 0.).rg;
material.multiScatteringCompensation = 1. + material.specularColorBlended * (1. / max(dot(material.dfg, vec2(1.)), .01) - 1.);
float aqRnd = aqIgn(gl_FragCoord.xy);
vec3 aqLampCol = ${o.buried ? "aqLampEven(vTank)" : o.pane ? "aqLampOnPane(vTank)" : "aqLampAt(vTank, aqRnd)"};
vec3 aqL = normalize(vec3(uSlope.x, 1., uSlope.y));
IncidentLight directLight;
directLight.direction = normalize((viewMatrix * vec4(aqL, 0.)).xyz);
directLight.color = aqLampCol;
directLight.visible = true;
#if NUM_RECT_AREA_LIGHTS > 0
// Integrate the actual strip or pendants in tank space. The reflected view
// shares the original lamp, even when the tank itself has been mirrored.
vec3 aqPosition = (viewMatrix * vec4(vTank, 1.)).xyz;
#ifdef USE_IRIDESCENCE
  material.specularColorBlended = mix(material.specularColorBlended,
    mix(material.iridescenceF0Dielectric, material.iridescenceF0Metallic, material.metalness), material.iridescence);
#endif
for (int i = 0; i < NUM_RECT_AREA_LIGHTS; i++) {
  RectAreaLight panel = rectAreaLights[i];
  panel.color *= aqLampCol;
  RE_Direct_RectArea(panel, aqPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
}
#else
// Approximate the finite source on smaller GPUs. Use the same reference
// exposure as the panels, including the falloff towards the front glass.
float aqDistance = uLampPath.x + max(0., uTank.y - vTank.y);
float aqSpread = .12 * uLampShape.x;
vec2 aqTilt = -vTank.xz * vec2(.24, 1.) / (aqDistance + uLampShape.xy);
float aqFalloff = pow2((uLampPath.y + aqSpread) / (aqDistance + aqSpread));
directLight.color *= clamp(aqFalloff / (1. + dot(aqTilt, aqTilt)), .45, 1.85);
directLight.direction = mat3(viewMatrix) * normalize(vec3(aqTilt.x, 1., aqTilt.y));
RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
#endif
${
  o.translucency
    ? `// Thin tissue scatters light through to the shaded face, strongest towards the lamp.
float aqCos = dot(normalize(AQF(nonPerturbedNormal)), directLight.direction);
float aqForward = saturate(dot(-geometryViewDir, directLight.direction));
float aqBack = saturate(-aqCos) + .28 * (1. - abs(aqCos));
float aqWrap = .85 + .65 * aqForward * aqForward;
reflectedLight.directDiffuse += aqLampCol * aqBack * aqWrap * ${o.translucency.toFixed(3)} * diffuseColor.rgb * vec3(${tint}) * RECIPROCAL_PI;`
    : ""
}
vec3 aqNt = normalize((vec4(geometryNormal, 0.) * viewMatrix).xyz);
vec3 irradiance = vec3(0.);
vec3 radiance = vec3(0.);
vec3 clearcoatRadiance = vec3(0.);
`;
}

/** Height-from-above pass used for soft shadows. R = height of the highest surface seen by the lamp. */
export function shadowMaterial(
  source: Material,
  shared: Shared,
  opts: AquaOptions,
): ShaderMaterial {
  const std = source as MeshStandardMaterial;
  const map: Texture | null = std.map ?? null;
  const cut = std.alphaTest > 0 || std.transparent;
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...shared, ...(opts.uniforms ?? {}), tMap: { value: map } },
    defines: cut && map ? { CUT: 1 } : {},
    vertexShader: /* glsl */ `
      ${AQ_COMMON}
      attribute vec4 aData;
      ${opts.vertexPars ?? ""}
      varying vec2 vUvS; varying float vY;
      void main(){
        ${BASE_POSITION}
        ${opts.deform ?? ""}
        vec4 w = vec4(aqP, 1.);
        #ifdef USE_INSTANCING
        w = instanceMatrix * w;
        #endif
        vec3 p = (uW2T * (modelMatrix * w)).xyz;
        vec2 e = (p.xz + uSlope * max(uTank.y - p.y, 0.)) / (uTank.xz + uSlope * uTank.y);
        vUvS = uv; vY = p.y;
        gl_Position = vec4(e, 1. - 2. * clamp(p.y / (uTank.y * 1.2), 0., 1.), 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUvS; varying float vY; uniform sampler2D tMap;
      void main(){
        #ifdef CUT
        if (texture2D(tMap, vUvS).a < .4) discard;
        #endif
        gl_FragColor = vec4(vY, 0., 0., 1.);
      }`,
  });
}

/** A mesh in the water together with its shadow-pass material. */
export interface AquaMesh {
  mesh: Mesh;
  main: Material;
  shadow: ShaderMaterial | null;
}
