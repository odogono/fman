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

const counts = { deletedPrograms: 0, mowings: 0, programs: 0 };

/** Anything at all: callable, and every property of it is itself. */
const anything: object = new Proxy(() => {}, {
  apply: () => anything,
  get: () => anything
});

const linked = 2;

// What OGL keeps on the context, such as its renderer, stays there.
const webgl = new Proxy<Record<PropertyKey, unknown>>(
  {},
  {
    get: (kept, key) => {
      if (key in kept) {
        return kept[key];
      }
      switch (key) {
        case 'createProgram': {
          return () => {
            counts.programs++;
            return {};
          };
        }
        case 'deleteProgram': {
          return () => counts.deletedPrograms++;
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
          // Linked, with no uniforms or attributes to look up.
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

test('moving between grounds makes no new programs, and mows the pitch only when its grass changes', () => {
  const painter = createGroundPainter(document.createElement('canvas'));
  expect(counts.mowings).toBe(0);

  const first = groundOf(1, 'stripes');
  painter.paint(frame, sides, viewOf(first));
  expect(counts.mowings).toBe(1);
  const programs = counts.programs;

  // Another ground mown the same way, then one mown another way.
  painter.paint(frame, sides, viewOf(groundOf(2, 'stripes')));
  expect(counts.mowings).toBe(1);
  painter.paint(frame, sides, viewOf(groundOf(3, 'circles')));
  expect(counts.mowings).toBe(2);
  painter.paint(frame, sides, viewOf(first));
  expect(counts.mowings).toBe(3);

  expect(counts.programs).toBe(programs);
  expect(counts.deletedPrograms).toBe(0);
});
