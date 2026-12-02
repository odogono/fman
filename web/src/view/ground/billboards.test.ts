import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { Renderer, type OGLRenderingContext } from 'ogl';

import { GlobalRegistrator } from '@happy-dom/global-registrator';

import type { ArtGrid } from '../assets/clip-sprites';
import {
  facialHairs,
  hairColours,
  haircuts,
  playerPalette,
  skinTones,
  spriteFor,
  type ArtPalette
} from '../clip-sprites';
import type { Billboard } from './frame-sprites';

// Characterization tests for the ground's sprite atlas and billboard layers
// (#318): caching, shelf wrap/restart, instanced attribute packing, and
// multi-layer refill on atlas restart.

const canvasOps = {
  clears: 0,
  puts: [] as { height: number; width: number; x: number; y: number }[]
};

const anything: object = new Proxy(() => {}, {
  apply: () => anything,
  get: () => anything
});

const linked = 2;

const webgl = new Proxy<Record<PropertyKey, unknown>>(
  {},
  {
    get: (kept, key) => {
      if (key in kept) {
        return kept[key];
      }
      switch (key) {
        case 'createBuffer':
        case 'createProgram':
        case 'createShader':
        case 'createTexture':
        case 'createVertexArray': {
          return () => ({});
        }
        case 'getExtension': {
          return () => null;
        }
        case 'getParameter': {
          return () => 8;
        }
        case 'getProgramInfoLog':
        case 'getShaderInfoLog': {
          return () => '';
        }
        case 'getProgramParameter': {
          return (_: unknown, parameter: unknown) =>
            parameter === linked ? true : 0;
        }
        case 'getShaderParameter': {
          return () => true;
        }
      }
      if (key === 'LINK_STATUS') {
        return linked;
      }
      return typeof key === 'string' && /^[\dA-Z_]+$/.test(key) ? 1 : anything;
    }
  }
) as unknown as OGLRenderingContext;

const noop = () => {};

const flat = new Proxy(
  {},
  {
    get: (_, key) => {
      if (key === 'clearRect') {
        return () => {
          canvasOps.clears++;
        };
      }
      if (key === 'putImageData') {
        return (image: ImageData, x: number, y: number) => {
          canvasOps.puts.push({
            height: image.height,
            width: image.width,
            x,
            y
          });
        };
      }
      return noop;
    }
  }
);

let atlasKey: typeof import('./billboards').atlasKey;
let createAtlas: typeof import('./billboards').createAtlas;
let createBillboards: typeof import('./billboards').createBillboards;
let createLayers: typeof import('./billboards').createLayers;
let gl: OGLRenderingContext;

beforeAll(async () => {
  GlobalRegistrator.register();
  HTMLCanvasElement.prototype.getContext = function (kind: string) {
    return kind.startsWith('webgl') ? webgl : flat;
  } as never;
  ({ gl } = new Renderer({ canvas: document.createElement('canvas') }));
  ({ atlasKey, createAtlas, createBillboards, createLayers } =
    await import('./billboards'));
});

afterAll(() => GlobalRegistrator.unregister());

beforeEach(() => {
  canvasOps.clears = 0;
  canvasOps.puts.length = 0;
});

const sprite = (
  grid: ArtGrid,
  palette: ArtPalette,
  over: Partial<Billboard> = {}
): Billboard => ({
  grid,
  order: 0,
  palette,
  x: 1,
  z: 2,
  ...over
});

test('createAtlas caches identical grid/palette/mirrored rects and separates mirrored ones', () => {
  const atlas = createAtlas(gl, 32);
  const grid: ArtGrid = ['ab', 'ba'];
  const palette: ArtPalette = { a: '#ff0000', b: '#00ff00' };

  const first = atlas.rect(grid, palette, false);
  expect(canvasOps.puts).toHaveLength(1);
  expect(first).toEqual([0, 0, 2 / 32, 2 / 32]);

  // Same object references hit the cache without re-rasterising.
  expect(atlas.rect(grid, palette, false)).toEqual(first);
  expect(canvasOps.puts).toHaveLength(1);

  // Fresh objects with equal contents also reuse the cached rect.
  expect(
    atlas.rect(['ab', 'ba'], { a: '#ff0000', b: '#00ff00' }, false)
  ).toEqual(first);
  expect(canvasOps.puts).toHaveLength(1);

  // Mirrored gets its own slot next along the shelf (a pixel apart).
  const mirrored = atlas.rect(grid, palette, true);
  expect(canvasOps.puts).toHaveLength(2);
  expect(mirrored).toEqual([3 / 32, 0, 2 / 32, 2 / 32]);
  expect(atlas.rect(grid, palette, true)).toEqual(mirrored);
  expect(canvasOps.puts).toHaveLength(2);
});

test('createAtlas wraps shelves and restarts cleanly when full, clearing cached rects', () => {
  // 8x8 atlas with 3x3 sprites: 2 fit on row 0 (x=0, x=4), 2 on row 1 (y=4),
  // and the 5th forces a restart.
  const atlas = createAtlas(gl, 8);
  const grid: ArtGrid = ['aaa', 'aaa', 'aaa'];
  const palettes: ArtPalette[] = [
    { a: '#110000' },
    { a: '#220000' },
    { a: '#330000' },
    { a: '#440000' },
    { a: '#550000' }
  ];

  const r0 = atlas.rect(grid, palettes[0]!, false);
  const r1 = atlas.rect(grid, palettes[1]!, false);
  const r2 = atlas.rect(grid, palettes[2]!, false);
  const r3 = atlas.rect(grid, palettes[3]!, false);
  expect(atlas.generation()).toBe(0);
  expect(canvasOps.clears).toBe(0);
  expect(r0).toEqual([0, 0, 3 / 8, 3 / 8]);
  expect(r1).toEqual([4 / 8, 0, 3 / 8, 3 / 8]);
  expect(r2).toEqual([0, 4 / 8, 3 / 8, 3 / 8]);
  expect(r3).toEqual([4 / 8, 4 / 8, 3 / 8, 3 / 8]);

  // 5th distinct sprite wraps the atlas back to (0, 0) and bumps generation.
  const r4 = atlas.rect(grid, palettes[4]!, false);
  expect(atlas.generation()).toBe(1);
  expect(canvasOps.clears).toBe(1);
  expect(r4).toEqual([0, 0, 3 / 8, 3 / 8]);

  // Earlier sprites must be re-placed after the restart, not served from stale cache.
  const r0Again = atlas.rect(grid, palettes[0]!, false);
  expect(r0Again).toEqual([4 / 8, 0, 3 / 8, 3 / 8]);
  expect(canvasOps.puts).toHaveLength(6);
});

test('createBillboards packs attributes, respects capacity, and toggles visibility', () => {
  const atlas = createAtlas(gl, 16);
  const billboards = createBillboards(gl, atlas, 2);
  const grid: ArtGrid = ['aa', 'aa', 'aa'];
  const palette: ArtPalette = { a: '#ff0000' };

  billboards.fill([
    sprite(grid, palette, { flat: true, lift: 3, x: 4, y: 5, z: 6 }),
    sprite(grid, palette, { x: 7, z: 8 }),
    sprite(grid, palette, { x: 9, z: 10 })
  ]);

  const attrs = billboards.mesh.geometry.attributes as Record<
    'foot' | 'isFlat' | 'lift' | 'rect' | 'size',
    { data: Float32Array; needsUpdate: boolean }
  >;
  // Clamped to capacity = 2.
  expect(billboards.mesh.geometry.instancedCount).toBe(2);
  expect(billboards.mesh.visible).toBe(true);
  expect(Array.from(attrs.foot.data)).toEqual([4, 5, 6, 7, 0, 8]);
  expect(Array.from(attrs.size.data)).toEqual([2, 3, 2, 3]);
  expect(Array.from(attrs.lift.data)).toEqual([3, 0]);
  expect(Array.from(attrs.isFlat.data)).toEqual([1, 0]);
  expect(Array.from(attrs.rect.data)).toEqual([
    0,
    0,
    2 / 16,
    3 / 16,
    0,
    0,
    2 / 16,
    3 / 16
  ]);

  // Filling empty hides the mesh without marking buffers for upload.
  for (const attr of Object.values(attrs)) {
    attr.needsUpdate = false;
  }
  billboards.fill([]);
  expect(billboards.mesh.geometry.instancedCount).toBe(0);
  expect(billboards.mesh.visible).toBe(false);
  expect(Object.values(attrs).some(attr => attr.needsUpdate)).toBe(false);
});

test('createLayers sizes its buffers to the requested capacity', () => {
  const atlas = createAtlas(gl, 16);
  const layers = createLayers(gl, atlas, 3, 64);
  expect(layers.meshes).toHaveLength(3);
  for (const mesh of layers.meshes) {
    expect(
      (mesh.geometry.attributes.foot as { data: Float32Array }).data
    ).toHaveLength(64 * 3);
    expect(
      (mesh.geometry.attributes.rect as { data: Float32Array }).data
    ).toHaveLength(64 * 4);
  }
});

const paletteOf = (hex: string): ArtPalette => ({ a: hex });

test('createLayers refills every layer when the atlas restarts mid-fill', () => {
  // 8x8 atlas holds 4 sprites of 3x3; 5th restarts.
  const atlas = createAtlas(gl, 8);
  const grid: ArtGrid = ['aaa', 'aaa', 'aaa'];
  const layers = createLayers(gl, atlas, 2);

  // Pre-fill 3 sprites so only 1 slot remains in generation 0.
  atlas.rect(grid, paletteOf('#110000'), false);
  atlas.rect(grid, paletteOf('#220000'), false);
  atlas.rect(grid, paletteOf('#330000'), false);
  expect(atlas.generation()).toBe(0);

  // Layer 0 takes the last slot of generation 0; layer 1 triggers restart to
  // generation 1, so createLayers must re-fill layer 0 into generation 1.
  const s0 = sprite(grid, paletteOf('#440000'));
  const s1 = sprite(grid, paletteOf('#550000'));
  layers.fill([[s0], [s1]]);

  expect(atlas.generation()).toBe(1);
  // After refill, both s0 and s1 live in generation 1 at distinct rects.
  const rect0 = (
    layers.meshes[0]!.geometry.attributes.rect as { data: Float32Array }
  ).data.slice(0, 4);
  const rect1 = (
    layers.meshes[1]!.geometry.attributes.rect as { data: Float32Array }
  ).data.slice(0, 4);
  expect(Array.from(rect0)).toEqual(
    Array.from(atlas.rect(s0.grid, s0.palette, false))
  );
  expect(Array.from(rect1)).toEqual(
    Array.from(atlas.rect(s1.grid, s1.palette, false))
  );
  expect(Array.from(rect0)).not.toEqual(Array.from(rect1));
});

test('atlas keys distinguish every appearance trait without colliding', () => {
  const pose = { facing: 'down', pose: 'stand', travelled: 0 } as const;
  const kit = '#d70000';
  const baseLooks = {
    facialHair: 'none',
    hair: hairColours[0],
    haircut: 'standard',
    skin: skinTones[0]
  } as const;

  // Distinct haircuts produce distinct atlas keys even with identical palette.
  const haircutKeys = new Set(
    haircuts.map(haircut => {
      const sprite = spriteFor(pose, { facialHair: 'none', haircut });
      return atlasKey(
        sprite.grid,
        playerPalette(kit, baseLooks),
        sprite.mirrored
      );
    })
  );
  expect(haircutKeys.size).toBe(haircuts.length);

  // Distinct facial hairs produce distinct atlas keys.
  const facialKeys = new Set(
    facialHairs.map(facialHair => {
      const sprite = spriteFor(pose, { facialHair, haircut: 'bald' });
      return atlasKey(
        sprite.grid,
        playerPalette(kit, baseLooks),
        sprite.mirrored
      );
    })
  );
  expect(facialKeys.size).toBe(facialHairs.length);

  // Distinct hair colours and skin tones produce distinct atlas keys.
  const hairKeys = new Set(
    hairColours.map(hair => {
      const sprite = spriteFor(pose, baseLooks);
      return atlasKey(
        sprite.grid,
        playerPalette(kit, { ...baseLooks, hair }),
        sprite.mirrored
      );
    })
  );
  expect(hairKeys.size).toBe(hairColours.length);

  const skinKeys = new Set(
    skinTones.map(skin => {
      const sprite = spriteFor(pose, baseLooks);
      return atlasKey(
        sprite.grid,
        playerPalette(kit, { ...baseLooks, skin }),
        sprite.mirrored
      );
    })
  );
  expect(skinKeys.size).toBe(skinTones.length);

  // Mirrored left/right sprites do not collide in the atlas.
  const left = spriteFor(
    { facing: 'left', pose: 'stand', travelled: 0 },
    { facialHair: 'beard', haircut: 'parted' }
  );
  const right = spriteFor(
    { facing: 'right', pose: 'stand', travelled: 0 },
    { facialHair: 'beard', haircut: 'parted' }
  );
  const palette = playerPalette(kit, baseLooks);
  expect(atlasKey(left.grid, palette, left.mirrored)).not.toBe(
    atlasKey(right.grid, palette, right.mirrored)
  );
});
