import { afterAll, beforeAll, expect, test } from 'bun:test';

import { GlobalRegistrator } from '@happy-dom/global-registrator';

import {
  kickOffFrame,
  pitchLength,
  pitchWidth,
  type ClipSide,
  type Line
} from '../clips';
import { favouring, type MatchGround } from '../match-ground';
import { groundPlan } from './grounds';
import type { GroundView } from './painter';
import type { GrassPattern } from './pitch';

// The painter on a WebGL context that draws nothing, counting the shader
// programs it makes and the times it mows the pitch, as it moves between
// grounds (#317).

const counts = {
  buffers: 0,
  deletedBuffers: 0,
  deletedPrograms: 0,
  mowings: 0,
  programs: 0
};
/** Each vertex array made, in order, and how many draws have bound it. */
const vertexArrays: { binds: number }[] = [];
/** Byte lengths passed to `bufferSubData` on each draw. */
const subDataUploads: number[] = [];

/** Anything at all: callable, and every property of it is itself. */
const anything: object = new Proxy(() => {}, {
  apply: () => anything,
  get: () => anything
});

const linked = 2;
const activeAttributes = 3;
const billboardAttrs = ['foot', 'isFlat', 'lift', 'rect', 'size'] as const;
const programByShader = new WeakMap<object, object>();
const isBillboardProgram = new WeakSet<object>();

// What OGL keeps on the context, such as its renderer, stays there.
const webgl = new Proxy<Record<PropertyKey, unknown>>(
  {},
  {
    get: (kept, key) => {
      if (key in kept) {
        return kept[key];
      }
      switch (key) {
        case 'attachShader': {
          return (program: object, shader: object) => {
            programByShader.set(shader, program);
          };
        }
        case 'bindVertexArray': {
          return (array: { binds: number } | null) => {
            if (array) {
              array.binds++;
            }
          };
        }
        case 'bufferSubData': {
          return (_target: unknown, _offset: number, data: ArrayBufferView) => {
            subDataUploads.push(data.byteLength);
          };
        }
        case 'createBuffer': {
          return () => {
            counts.buffers++;
            return {};
          };
        }
        case 'createProgram': {
          return () => {
            counts.programs++;
            return {};
          };
        }
        case 'createShader': {
          return () => ({});
        }
        case 'createVertexArray': {
          return () => {
            const array = { binds: 0 };
            vertexArrays.push(array);
            return array;
          };
        }
        case 'deleteBuffer': {
          return () => counts.deletedBuffers++;
        }
        case 'deleteProgram': {
          return () => counts.deletedPrograms++;
        }
        case 'getActiveAttrib': {
          return (_program: object, index: number) => ({
            name: billboardAttrs[index]!
          });
        }
        case 'getAttribLocation': {
          return (_program: object, name: string) =>
            billboardAttrs.indexOf(name as (typeof billboardAttrs)[number]);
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
          return (program: object, parameter: unknown) => {
            if (parameter === linked) {
              return true;
            }
            if (parameter === activeAttributes) {
              return isBillboardProgram.has(program)
                ? billboardAttrs.length
                : 0;
            }
            return 0;
          };
        }
        case 'getShaderParameter': {
          return () => true;
        }
        case 'shaderSource': {
          return (shader: object, source: string) => {
            const program = programByShader.get(shader);
            if (program && source.includes('attribute vec3 foot')) {
              isBillboardProgram.add(program);
            }
          };
        }
      }
      if (key === 'LINK_STATUS') {
        return linked;
      }
      if (key === 'ACTIVE_ATTRIBUTES') {
        return activeAttributes;
      }
      // The context's other constants, such as TEXTURE_2D.
      return typeof key === 'string' && /^[\dA-Z_]+$/.test(key) ? 1 : anything;
    }
  }
);

/** A 2D context that draws nothing, counting the pitch put into it. */
const flat = new Proxy(
  {},
  {
    get: (_, key) =>
      key === 'putImageData'
        ? (image: ImageData) => {
            if (image.width === pitchWidth * 10) {
              counts.mowings++;
            }
          }
        : () => {}
  }
);

let createGroundPainter: typeof import('./painter').createGroundPainter;

beforeAll(async () => {
  GlobalRegistrator.register();
  HTMLCanvasElement.prototype.getContext = function (kind: string) {
    return kind.startsWith('webgl') ? webgl : flat;
  } as never;
  ({ createGroundPainter } = await import('./painter'));
});

afterAll(() => GlobalRegistrator.unregister());

const lines: readonly Line[] = [
  'keeper',
  ...Array<Line>(4).fill('defence'),
  ...Array<Line>(4).fill('midfield'),
  ...Array<Line>(2).fill('attack')
];
const side = (kit: string): ClipSide => ({
  keeper: '#ff8c1a',
  kit,
  players: lines.map((line, i) => ({ label: `${kit} ${i}`, line }))
});
const sides = { attack: side('#d70000'), defence: side('#0000d7') };
const frame = kickOffFrame(sides.attack, sides.defence, '');

/** Club `club`'s ground, its grass mown in `grass`. */
const groundOf = (club: number, grass: GrassPattern): MatchGround => ({
  crowd: favouring('#0000d7', '#d70000'),
  plan: { ...groundPlan({ club, division: 1, seats: '#0000d7' }), grass }
});

const viewOf = (ground: MatchGround): GroundView => ({
  ground,
  high: 400,
  metresPerPixel: 0.1,
  wide: 300,
  x: pitchWidth / 2,
  y: pitchLength / 2
});

test('moving between grounds makes no new programs, frees the last stands, and mows the pitch only when its grass changes', () => {
  const painter = createGroundPainter(document.createElement('canvas'));
  expect(counts.mowings).toBe(0);

  const first = groundOf(1, 'stripes');
  painter.paint(frame, sides, viewOf(first));
  expect(counts.mowings).toBe(1);
  const programs = counts.programs;
  const buffers = counts.buffers - counts.deletedBuffers;

  /**
   * Paints a frame at `ground`, which builds its stands: one vertex array,
   * drawn both in the sun's view, for their shadow, and in the picture.
   */
  const visit = (ground: MatchGround) => {
    const made = vertexArrays.length;
    painter.paint(frame, sides, viewOf(ground));
    const stands = vertexArrays.slice(made);
    expect(stands).toHaveLength(1);
    expect(stands[0]!.binds).toBeGreaterThanOrEqual(2);
    // The last ground's stands are freed as these take their place.
    expect(counts.buffers - counts.deletedBuffers).toBe(buffers);
  };

  // Another ground mown the same way, then one mown another way.
  visit(groundOf(2, 'stripes'));
  expect(counts.mowings).toBe(1);
  visit(groundOf(3, 'circles'));
  expect(counts.mowings).toBe(2);
  visit(first);
  expect(counts.mowings).toBe(3);

  expect(counts.programs).toBe(programs);
  expect(counts.deletedPrograms).toBe(0);
});

// A single 4096-capacity billboard attribute is at least 4096 * 4 = 16384 bytes;
// the largest 256-capacity pitch attribute (rect, 4 floats) is 4096 bytes.
const isCrowdUpload = (bytes: number) => bytes >= 4096 * 4;

test('static crowd buffers upload only on ground or cheering changes, while dynamic pitch layers stay small', () => {
  const painter = createGroundPainter(document.createElement('canvas'));
  const first = groundOf(1, 'stripes');
  const second = groundOf(2, 'stripes');
  const view = viewOf(first);

  // Frame 1: initial paint uploads both crowd and non-empty pitch layers.
  subDataUploads.length = 0;
  painter.paint(frame, sides, view);
  expect(subDataUploads.filter(isCrowdUpload).length).toBeGreaterThan(0);
  const pitchUploadsFrame1 = subDataUploads.filter(b => !isCrowdUpload(b));
  // Kickoff has pitch sprites in only 2 of the 5 layers (shadows in 0, players/ball in 2):
  // 2 layers * 5 attributes = 10 uploads, skipping the 3 empty layers.
  expect(pitchUploadsFrame1).toHaveLength(10);

  // Frame 2: same ground and cheering state -> zero crowd uploads.
  subDataUploads.length = 0;
  painter.paint(
    {
      ...frame,
      ball: { height: 0, x: pitchWidth / 2 + 1, y: pitchLength / 2 }
    },
    sides,
    view
  );
  expect(subDataUploads.filter(isCrowdUpload)).toHaveLength(0);
  expect(subDataUploads).toHaveLength(10);

  // Frame 3: cheering starts -> crowd uploads again.
  subDataUploads.length = 0;
  painter.paint({ ...frame, cheer: true }, sides, view);
  expect(subDataUploads.filter(isCrowdUpload).length).toBeGreaterThan(0);

  // Frame 4: still cheering at same ground -> zero crowd uploads.
  subDataUploads.length = 0;
  painter.paint({ ...frame, cheer: true }, sides, view);
  expect(subDataUploads.filter(isCrowdUpload)).toHaveLength(0);

  // Goal wipe: alternating between cheering and seated on the same ground
  // keeps both crowd states resident with zero crowd uploads.
  for (let i = 0; i < 3; i++) {
    subDataUploads.length = 0;
    painter.paint({ ...frame, cheer: false }, sides, view);
    expect(subDataUploads.filter(isCrowdUpload)).toHaveLength(0);
    subDataUploads.length = 0;
    painter.paint({ ...frame, cheer: true }, sides, view);
    expect(subDataUploads.filter(isCrowdUpload)).toHaveLength(0);
  }

  // Frame 5: ground changes -> crowd uploads again.
  subDataUploads.length = 0;
  painter.paint({ ...frame, cheer: true }, sides, viewOf(second));
  expect(subDataUploads.filter(isCrowdUpload).length).toBeGreaterThan(0);
});

test('re-uploads the static crowd when pitch sprites restart the shared atlas', () => {
  // Small atlas that holds the initial crowd + pitch sprites, then wraps when
  // a burst of distinct confetti colours is drawn by the pitch batch.
  const painter = createGroundPainter(document.createElement('canvas'), 384);
  const view = viewOf(groundOf(1, 'stripes'));

  // Initial paint populates the crowd and pitch sprites.
  painter.paint(frame, sides, view);

  // Steady frame: no crowd upload.
  subDataUploads.length = 0;
  painter.paint(frame, sides, view);
  expect(subDataUploads.filter(isCrowdUpload)).toHaveLength(0);

  // Add enough distinct 2x2 confetti colours (each takes 3x3 with 1px gap) to
  // force pitchBillboards.fill to wrap the 384x384 atlas.
  const confetti = Array.from({ length: 200 }, (_, i) => ({
    colour: `#${(0x10_00_00 + i * 17).toString(16).padStart(6, '0')}`,
    x: 10 + (i % 10),
    y: 10 + Math.floor(i / 10)
  }));
  // Repeat across frames with new colour batches until the atlas restarts.
  let crowdReuploaded = false;
  for (let batch = 0; batch < 100 && !crowdReuploaded; batch++) {
    subDataUploads.length = 0;
    painter.paint(
      {
        ...frame,
        confetti: confetti.map((c, i) => ({
          ...c,
          colour: `#${(0x10_00_00 + (batch * 200 + i) * 7).toString(16).padStart(6, '0')}`
        }))
      },
      sides,
      view
    );
    if (subDataUploads.some(isCrowdUpload)) {
      crowdReuploaded = true;
    }
  }
  expect(crowdReuploaded).toBe(true);
});
