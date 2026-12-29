import type { Group, Material, Mesh, WebGLRenderer } from "three";
import type { AssetFolder } from "../../../ui/figures/assetIndex";

/**
 * Catalogue pictures taken from the models themselves, for assets that come without one.
 * One small renderer works through what is in view, so opening a long shelf never stalls the tank.
 */

const SIZE = 288;
const QUALITY = 0.86;
/** Models on their way at the same time. They are photographed one by one. */
const AT_ONCE = 3;

/** Files hold several variants and coarse versions of one thing. A mesh with two materials arrives as v0_1 and v0_2. */
const VARIANT = /^(v\d|lod\d)/;
const PICTURED = /^(v0|lod0)(_\d+)?$/;

interface Studio {
  load: (url: string) => Promise<Group>;
  shoot: (model: Group) => Promise<Blob>;
}

const materialsOf = (mesh: Mesh): Material[] => [mesh.material].flat();

async function openStudio(): Promise<Studio> {
  const [three, { GLTFLoader }, { MeshoptDecoder }, { RoomEnvironment }] = await Promise.all([
    import("three"),
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
    import("three/examples/jsm/environments/RoomEnvironment.js"),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const renderer: WebGLRenderer = new three.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = three.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const pmrem = new three.PMREMGenerator(renderer);
  const scene = new three.Scene();
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  const key = new three.DirectionalLight(0xfff4e2, 3.2);
  key.position.set(-1.2, 2.4, 1.8);
  scene.add(key);
  const camera = new three.PerspectiveCamera(20, 1, 0.01, 20);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

  const shoot: Studio["shoot"] = async (model) => {
    const meshes: Mesh[] = [];
    model.traverse((node) => {
      if (!(node instanceof three.Mesh)) return;
      node.visible = PICTURED.test(node.name) || !VARIANT.test(node.name);
      // Vertex colours carry animation data, not paint.
      for (const material of materialsOf(node)) material.vertexColors = false;
      meshes.push(node);
    });
    const box = new three.Box3();
    for (const mesh of meshes) if (mesh.visible) box.expandByObject(mesh);
    const ball = box.getBoundingSphere(new three.Sphere());
    const distance = ball.radius / Math.sin((camera.fov * Math.PI) / 360);
    camera.position
      .set(0.42, 0.34, 1)
      .normalize()
      .multiplyScalar(distance * 1.02)
      .add(ball.center);
    camera.lookAt(ball.center);
    scene.add(model);
    // Textures upload and shaders compile without blocking the frame of the tank.
    await renderer.compileAsync(scene, camera);
    renderer.render(scene, camera);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", QUALITY),
    );
    scene.remove(model);
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      for (const material of materialsOf(mesh)) {
        for (const value of Object.values(material))
          if (value instanceof three.Texture) value.dispose();
        material.dispose();
      }
    }
    if (!blob) throw new Error("The picture came out empty.");
    return blob;
  };
  return {
    load: async (url: string) => {
      const { scene: loaded } = await loader.loadAsync(url);
      loaded.updateMatrixWorld(true);
      return loaded;
    },
    shoot,
  };
}

type Listener = (address: string | null) => void;

/** Finished pictures by "folder/id". Null for a model that cannot be shown. */
const pictures = new Map<string, string | null>();
/** Who waits for which picture, in the order they asked. */
const waiting = new Map<string, Set<Listener>>();
const started = new Set<string>();
let studio: Promise<Studio> | null = null;
/** The renderer has one stage, so each model waits for the one before it. */
let stage: Promise<unknown> = Promise.resolve();

async function takePicture(key: string): Promise<string | null> {
  try {
    studio ??= openStudio();
    const { load, shoot } = await studio;
    const model = await load(`${import.meta.env.BASE_URL}assets/${key}.glb`);
    const picture = stage.then(() => shoot(model));
    stage = picture.catch(() => undefined);
    return URL.createObjectURL(await picture);
  } catch {
    return null;
  }
}

async function work(): Promise<void> {
  const key = [...waiting.keys()].find((candidate) => !started.has(candidate));
  if (key === undefined || started.size >= AT_ONCE) return;
  started.add(key);
  const address = await takePicture(key);
  pictures.set(key, address);
  started.delete(key);
  for (const tell of waiting.get(key) ?? []) tell(address);
  waiting.delete(key);
  void work();
}

/**
 * Asks for a square picture of a model with a clear background.
 * Call the returned function when nobody looks at it any more, and it makes way for others.
 */
export function requestPicture(folder: AssetFolder, id: string, onPicture: Listener): () => void {
  const key = `${folder}/${id}`;
  const known = pictures.get(key);
  if (known !== undefined) {
    onPicture(known);
    return () => {};
  }
  const listeners = waiting.get(key) ?? new Set();
  waiting.set(key, listeners.add(onPicture));
  void work();
  return () => {
    listeners.delete(onPicture);
    if (listeners.size === 0 && !started.has(key)) waiting.delete(key);
  };
}
