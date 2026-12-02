import {
  Camera,
  Geometry,
  Mesh,
  Program,
  RenderTarget,
  Renderer,
  Texture,
  Transform,
  Vec3,
  type OGLRenderingContext
} from 'ogl';

import type { ClipSides } from '../clip-canvas';
import { pitchLength, pitchWidth, type ClipFrame } from '../clips';
import type { MatchGround } from '../match-ground';
import { createAtlas, createLayers } from './billboards';
import { boardCanvases, boardSolids } from './boards';
import { createFrameSprites, type Billboard } from './frame-sprites';
import { goalPieces, netCanvas } from './goals';
import type { GroundPlan } from './grounds';
import {
  cameraDistance,
  fieldOfView,
  shear as lean,
  projection,
  tilt,
  type PictureView,
  type Projection
} from './picture';
import { markings, mowPitch, surround, type GrassPattern } from './pitch';
import { towardsSun, type Solid } from './solid';
import { shownStands, standsSolid } from './stands';

// The ground's painter (#263, ADR 0018): a clip's frame drawn over a 3D
// ground with OGL. The ground, the stands, the boards and the goals are
// geometry, lit by a sun that casts their shadows across the pitch; the
// players, the ball and the fans are sprites, standing on their points. The
// scene is rendered at one pixel to an art pixel, for the clip's canvas to
// scale up in whole pixels, so it reads as pixel art.

/** The ground beyond the lines that the pitch texture covers, in metres. */
const beyond = 40;
const texelsPerMetre = 10;
/** How much of the light a shadow takes from the ground. */
const shadowStrength = 0.32;
/** The shadow map's size, in texels, and the ground it covers, in metres. */
const shadowTexels = 2048;
const shadowReach = 95;
/** Per-layer capacity for moving pitch sprites (players, shadows, icons, ball, cup, confetti). */
const pitchCapacity = 256;

/** The pitch, mown in `pattern` and marked as today's, on `canvas`. */
const paintPitch = (canvas: HTMLCanvasElement, pattern: GrassPattern) => {
  canvas.width = (pitchWidth + 2 * beyond) * texelsPerMetre;
  canvas.height = (pitchLength + 2 * beyond) * texelsPerMetre;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = surround;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const { data, height, width } = mowPitch(pattern, texelsPerMetre);
  ctx.putImageData(
    new ImageData(data, width, height),
    beyond * texelsPerMetre,
    beyond * texelsPerMetre
  );
  ctx.scale(texelsPerMetre, texelsPerMetre);
  ctx.translate(beyond, beyond);
  markings(ctx);
  return canvas;
};

const whiteCanvas = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1, 1);
  return canvas;
};

/** Pixel art: never smoothed, never shrunk into mipmaps. */
const artTexture = (
  gl: OGLRenderingContext,
  image: HTMLCanvasElement,
  repeat = false
) =>
  new Texture(gl, {
    flipY: true,
    generateMipmaps: false,
    image,
    magFilter: gl.NEAREST,
    minFilter: gl.NEAREST,
    wrapS: repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE,
    wrapT: repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE
  });

/** The ground, flat at the foot of everything, with the pitch on it. */
const groundGeometry = (gl: OGLRenderingContext) => {
  const [x0, x1] = [-beyond, pitchWidth + beyond];
  const [z0, z1] = [-beyond, pitchLength + beyond];
  return new Geometry(gl, {
    index: { data: new Uint16Array([0, 1, 2, 0, 2, 3]) },
    position: {
      data: new Float32Array([x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1]),
      size: 3
    },
    // The canvas's top row is the far end of the ground.
    uv: { data: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), size: 2 }
  });
};

const solidGeometry = (gl: OGLRenderingContext, solid: Solid) =>
  new Geometry(gl, {
    colour: { data: new Float32Array(solid.colour), size: 3 },
    position: { data: new Float32Array(solid.position), size: 3 },
    uv: { data: new Float32Array(solid.uv), size: 2 }
  });

const solidVertex = /* glsl */ `
  attribute vec3 position;
  attribute vec3 colour;
  attribute vec2 uv;
  uniform mat4 viewMatrix;
  uniform mat4 projectionMatrix;
  uniform float shear;
  varying vec3 vColour;
  varying vec2 vUv;
  void main() {
    vColour = colour;
    vUv = uv;
    // Heights drawn up the screen as well, as the sprites draw them.
    vec3 at = vec3(position.xy, position.z - shear * position.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }
`;

const solidFragment = /* glsl */ `
  precision highp float;
  uniform sampler2D map;
  uniform float alphaTest;
  varying vec3 vColour;
  varying vec2 vUv;
  void main() {
    vec4 colour = texture2D(map, vUv) * vec4(vColour, 1.0);
    if (colour.a < alphaTest) discard;
    gl_FragColor = colour;
  }
`;

/** The sun's view: how far each texel's nearest solid is from it. */
const depthVertex = /* glsl */ `
  attribute vec3 position;
  attribute vec2 uv;
  uniform mat4 viewMatrix;
  uniform mat4 projectionMatrix;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;

const depthFragment = /* glsl */ `
  precision highp float;
  uniform sampler2D map;
  uniform float alphaTest;
  varying vec2 vUv;
  void main() {
    if (texture2D(map, vUv).a < alphaTest) discard;
    gl_FragColor = vec4(1.0);
  }
`;

const groundVertex = /* glsl */ `
  attribute vec3 position;
  attribute vec2 uv;
  uniform mat4 viewMatrix;
  uniform mat4 projectionMatrix;
  uniform mat4 sunMatrix;
  varying vec2 vUv;
  varying vec4 vSun;
  void main() {
    vUv = uv;
    vSun = sunMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;

const groundFragment = /* glsl */ `
  precision highp float;
  uniform sampler2D map;
  uniform sampler2D shadowMap;
  uniform float shadowStrength;
  varying vec2 vUv;
  varying vec4 vSun;
  void main() {
    vec3 colour = texture2D(map, vUv).rgb;
    vec3 sun = vSun.xyz / vSun.w * 0.5 + 0.5;
    bool inside = all(greaterThan(sun, vec3(0.0))) && all(lessThan(sun, vec3(1.0)));
    if (inside && sun.z - 0.001 > texture2D(shadowMap, sun.xy).r) {
      colour *= 1.0 - shadowStrength;
    }
    gl_FragColor = vec4(colour, 1.0);
  }
`;

/** How a frame is seen: at which ground, where, and at what size. */
export type GroundView = PictureView &
  Readonly<{
    /** The ground the frame is played at, and its crowd. */
    ground: MatchGround;
  }>;

/** A point on the pitch, `up` metres above it, in the render's pixels from its top left. */
export type GroundProjection = Projection;

/** The camera, looking down the pitch with the screen's top to the far end. */
export const groundCamera = (gl: OGLRenderingContext) => {
  const camera = new Camera(gl, { far: 1000, fov: fieldOfView, near: 1 });
  camera.up.set(0, 0, -1);
  return camera;
};

/**
 * Points `camera` at the patch `view` shows, from the picture's tilt.
 * Returns where the pitch's points fall in the picture, kept apart from
 * the camera, which the next frame moves.
 */
export const aimCamera = (camera: Camera, view: PictureView) => {
  const { high, wide } = view;
  const distance = cameraDistance(high * view.metresPerPixel);
  const angle = (tilt * Math.PI) / 180;
  const target = new Vec3(view.x, 0, view.y);
  camera.perspective({
    aspect: wide / high,
    far: distance + 400,
    near: Math.max(1, distance - 150)
  });
  camera.position
    .copy(target)
    .add(new Vec3(0, Math.cos(angle), Math.sin(angle)).scale(distance));
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return projection(view);
};

export type GroundPainter = ReturnType<typeof createGroundPainter>;

/** A painter on `canvas`, a WebGL canvas the picture is rendered into. */
export const createGroundPainter = (
  canvas: HTMLCanvasElement,
  atlasSize?: number
) => {
  const renderer = new Renderer({ antialias: false, canvas, dpr: 1 });
  const { gl } = renderer;
  const [r, g, b] = [1, 3, 5].map(
    i => Number.parseInt(surround.slice(i, i + 2), 16) / 255
  );
  gl.clearColor(r!, g!, b!, 1);

  const shear = { value: lean };
  const white = artTexture(gl, whiteCanvas());

  // The sun, looking down at the middle of the pitch from far off, and
  // what it sees of the solids, to tell the ground where it is shaded.
  const sun = new Camera(gl, {
    bottom: -shadowReach,
    far: 320,
    left: -shadowReach,
    near: 1,
    right: shadowReach,
    top: shadowReach
  });
  const centre = new Vec3(pitchWidth / 2, 0, pitchLength / 2);
  sun.position.copy(centre).add(new Vec3(...towardsSun).scale(150));
  sun.lookAt(centre);
  sun.updateMatrixWorld();
  const shadowMap = new RenderTarget(gl, {
    depthTexture: true,
    height: shadowTexels,
    width: shadowTexels
  });
  const castsShadow = new Transform();

  const scene = new Transform();
  // The pitch is mown for the first ground built, before it is drawn.
  let mown: GrassPattern | undefined;
  const pitch = document.createElement('canvas');
  const pitchTexture = artTexture(gl, pitch);
  const ground = new Mesh(gl, {
    frustumCulled: false,
    geometry: groundGeometry(gl),
    program: new Program(gl, {
      cullFace: false,
      fragment: groundFragment,
      uniforms: {
        map: { value: pitchTexture },
        shadowMap: { value: shadowMap.depthTexture },
        shadowStrength: { value: shadowStrength },
        sunMatrix: { value: sun.projectionViewMatrix }
      },
      vertex: groundVertex
    })
  });
  ground.setParent(scene);

  /**
   * A solid piece in the scene and in the sun's view. A see-through one
   * is drawn among the sprites, after what is behind it.
   */
  const addSolid = (
    solid: Solid,
    map = white,
    options: Readonly<{ alphaTest?: number; seeThrough?: boolean }> = {}
  ) => {
    const geometry = solidGeometry(gl, solid);
    const alphaTest = { value: options.alphaTest ?? 0 };
    const mesh = new Mesh(gl, {
      frustumCulled: false,
      geometry,
      program: new Program(gl, {
        cullFace: false,
        depthWrite: !options.seeThrough,
        fragment: solidFragment,
        transparent: options.seeThrough ?? false,
        uniforms: { alphaTest, map: { value: map }, shear },
        vertex: solidVertex
      })
    });
    const shadow = new Mesh(gl, {
      frustumCulled: false,
      geometry,
      program: new Program(gl, {
        cullFace: false,
        fragment: depthFragment,
        uniforms: { alphaTest, map: { value: map } },
        vertex: depthVertex
      })
    });
    shadow.setParent(castsShadow);
    return { mesh, shadow };
  };

  // The stands, built for each ground in their place among the pieces.
  // They are made with the first ground, and each ground after it gives
  // them its own geometry, keeping their programs.
  const standsHolder = new Transform();
  standsHolder.setParent(scene);
  let stands: ReturnType<typeof addSolid> | undefined;
  // A ground's plan is made once, so another plan is another ground.
  let built: GroundPlan | undefined;
  const build = (plan: GroundPlan) => {
    if (plan === built) {
      return;
    }
    built = plan;
    const solid = standsSolid({ ...plan, stands: shownStands(plan.stands) });
    if (stands) {
      const old = stands.mesh.geometry;
      const geometry = solidGeometry(gl, solid);
      stands.mesh.geometry = geometry;
      stands.shadow.geometry = geometry;
      old.remove();
    } else {
      stands = addSolid(solid);
      stands.mesh.setParent(standsHolder);
    }
    if (plan.grass !== mown) {
      mown = plan.grass;
      paintPitch(pitch, mown);
      pitchTexture.needsUpdate = true;
    }
    renderer.render({ camera: sun, scene: castsShadow, target: shadowMap });
  };

  const boardArt = boardCanvases();
  const boards = boardSolids();
  addSolid(boards.faces, artTexture(gl, boardArt.faces, true)).mesh.setParent(
    scene
  );
  addSolid(boards.backs, artTexture(gl, boardArt.backs, true)).mesh.setParent(
    scene
  );

  // The sprites, drawn in layers between the goals' nets and frames. Two
  // static crowd layer sets (seated and cheering) stay resident so goal wipes
  // alternating between them need no re-uploads; moving pitch sprites use
  // smaller layers filled each frame.
  const atlas = createAtlas(gl, atlasSize);
  const net = artTexture(gl, netCanvas(), true);
  const frameSprites = createFrameSprites();
  const goals = goalPieces();
  const layerCount = frameSprites.bounds.length + 1;
  type CrowdSlot = {
    billboards: ReturnType<typeof createLayers>;
    generation: number;
    uploaded: readonly (readonly Billboard[])[] | undefined;
  };
  const makeCrowdSlot = (): CrowdSlot => {
    const billboards = createLayers(gl, atlas, layerCount);
    billboards.setShear(lean);
    billboards.setActive(false);
    return { billboards, generation: -1, uploaded: undefined };
  };
  const quietCrowd = makeCrowdSlot();
  const cheeringCrowd = makeCrowdSlot();
  const pitchBillboards = createLayers(gl, atlas, layerCount, pitchCapacity);
  pitchBillboards.setShear(lean);
  // Layer 0 holds pitch shadows (underEverything) ahead of the top-stand crowd.
  pitchBillboards.meshes[0]!.setParent(scene);
  quietCrowd.billboards.meshes[0]!.setParent(scene);
  cheeringCrowd.billboards.meshes[0]!.setParent(scene);
  frameSprites.bounds.forEach((bound, i) => {
    const goal = goals.find(piece => piece.order === bound)!;
    const mesh =
      goal.kind === 'net'
        ? addSolid(goal.solid, net, { alphaTest: 0.5, seeThrough: true }).mesh
        : addSolid(goal.solid, white, { seeThrough: true }).mesh;
    mesh.setParent(scene);
    quietCrowd.billboards.meshes[i + 1]!.setParent(scene);
    cheeringCrowd.billboards.meshes[i + 1]!.setParent(scene);
    pitchBillboards.meshes[i + 1]!.setParent(scene);
  });

  const camera = groundCamera(gl);

  let size = { height: 0, width: 0 };

  /**
   * Renders `frame` as `view` sees it into the canvas, and returns where
   * the pitch's points fall in the picture.
   */
  const paint = (
    frame: ClipFrame,
    sides: ClipSides,
    view: GroundView
  ): GroundProjection => {
    const { high, wide } = view;
    if (size.width !== wide || size.height !== high) {
      size = { height: high, width: wide };
      renderer.setSize(wide, high);
      quietCrowd.billboards.setViewport(wide, high);
      cheeringCrowd.billboards.setViewport(wide, high);
      pitchBillboards.setViewport(wide, high);
    }
    build(view.ground.plan);
    const project = aimCamera(camera, view);
    const activeCrowd = frame.cheer ? cheeringCrowd : quietCrowd;
    const inactiveCrowd = frame.cheer ? quietCrowd : cheeringCrowd;
    inactiveCrowd.billboards.setActive(false);
    activeCrowd.billboards.setActive(true);
    const crowdLayers = frameSprites.crowdLayers(
      view.ground,
      frame.cheer ? sides.attack.kit : undefined
    );
    if (
      crowdLayers !== activeCrowd.uploaded ||
      atlas.generation() !== activeCrowd.generation
    ) {
      activeCrowd.billboards.fill(crowdLayers);
      activeCrowd.uploaded = crowdLayers;
      activeCrowd.generation = atlas.generation();
    }
    const beforePitch = atlas.generation();
    pitchBillboards.fill(frameSprites.pitchLayers(frame, sides));
    if (atlas.generation() !== beforePitch) {
      // The atlas restarted while filling pitch sprites, clearing the crowd's rects.
      activeCrowd.billboards.fill(crowdLayers);
      activeCrowd.generation = atlas.generation();
    }
    renderer.render({ camera, frustumCull: false, scene, sort: false });
    return project;
  };

  return { paint };
};
