import { afterAll, beforeAll, expect, test } from 'bun:test';

import { GlobalRegistrator } from '@happy-dom/global-registrator';

import {
  colourDistance,
  inkColours,
  keeperColourFor,
  keeperColours
} from './clip-match';
import { iconPalette, kitColours, looksFor } from './clip-sprites';
import {
  clubHomeKitInk,
  freeAgentShirt,
  gridToSvgDataUrl,
  portraitBadge,
  portraitDataUrl,
  portraitExpression,
  portraitGrid,
  portraitHeight,
  portraitShirt,
  portraitWidth
} from './portrait';

beforeAll(() => {
  GlobalRegistrator.register();
});

afterAll(() => {
  GlobalRegistrator.unregister();
});

test('portraitExpression applies priority and boundary values', () => {
  // Omitted mood (Free agents, other clubs) is always neutral.
  expect(portraitExpression()).toBe('neutral');

  // Injured wins over tired and happy (status === 3 or weeksOut > 0).
  expect(
    portraitExpression({ energy: 3, morale: 20, picked: true, status: 3 })
  ).toBe('injured');
  expect(portraitExpression({ energy: 20, status: 1, weeksOut: 1 })).toBe(
    'injured'
  );
  expect(portraitExpression({ energy: 10, status: 1, weeksOut: 0 })).toBe(
    'neutral'
  );

  // Tired at energy <= 5 beats happy (picked or high morale).
  expect(portraitExpression({ energy: 5, morale: 20, picked: true })).toBe(
    'tired'
  );
  expect(portraitExpression({ energy: 1, morale: 18 })).toBe('tired');

  // Happy: picked (flag or status === 2) with energy >= 15, or morale >= 15 with energy > 5.
  expect(portraitExpression({ energy: 15, morale: 5, picked: true })).toBe(
    'happy'
  );
  expect(portraitExpression({ energy: 15, morale: 5, status: 2 })).toBe(
    'happy'
  );
  expect(portraitExpression({ energy: 14, morale: 14, status: 2 })).toBe(
    'neutral'
  );
  expect(portraitExpression({ energy: 14, morale: 14, picked: true })).toBe(
    'neutral'
  );
  expect(portraitExpression({ energy: 6, morale: 15, picked: false })).toBe(
    'happy'
  );
  expect(portraitExpression({ energy: 6, morale: 14, picked: false })).toBe(
    'neutral'
  );

  // Healthy unpicked reserve with normal morale stays neutral.
  expect(portraitExpression({ energy: 20, morale: 14, picked: false })).toBe(
    'neutral'
  );
});

test('portraitShirt resolves club outfield, goalkeeper, Original-rules and Free agent kits', () => {
  // Managed club outfielder under Enhanced rules (club.kit.home) and Original rules (game.colour).
  const enhancedInk = clubHomeKitInk({ kit: { change: 7, home: 2 } }, 1);
  expect(enhancedInk).toBe(2);
  expect(portraitShirt({ clubKitInk: enhancedInk, position: 'MF' })).toBe(
    inkColours[2]
  );

  const originalInk = clubHomeKitInk({}, 1);
  expect(originalInk).toBe(1);
  expect(portraitShirt({ clubKitInk: originalInk, position: 'FW' })).toBe(
    inkColours[1]
  );

  // Club goalkeeper wears a contrasting colour from keeperColours.
  const keeperCss: readonly string[] = keeperColours.map(c => c.css);
  for (let ink = 0; ink < inkColours.length; ink++) {
    const shirt = portraitShirt({ clubKitInk: ink, position: 'GK' });
    expect(keeperCss).toContain(shirt);
    expect(shirt).toBe(keeperColourFor(inkColours[ink]!));
    expect(colourDistance(shirt, inkColours[ink]!)).toBeGreaterThanOrEqual(320);
  }

  // Free agents always wear the neutral plain shirt, including goalkeepers.
  expect(portraitShirt({ position: 'FW' })).toBe(freeAgentShirt);
  expect(portraitShirt({ position: 'GK' })).toBe(freeAgentShirt);
  expect(portraitShirt({ clubKitInk: undefined, position: 'GK' })).toBe(
    freeAgentShirt
  );
  // Kitless club (e.g. another club under Original rules) falls back to neutral.
  expect(
    portraitShirt({ clubKitInk: clubHomeKitInk({}), position: 'DF' })
  ).toBe(freeAgentShirt);
});

test('portraitGrid crops stand.down to 14x15 and keeps expressions legible over facial hair', () => {
  const bearded = { facialHair: 'beard', haircut: 'standard' } as const;
  const neutral = portraitGrid(bearded, 'neutral');
  const happy = portraitGrid(bearded, 'happy');
  const tired = portraitGrid(bearded, 'tired');
  const injured = portraitGrid(bearded, 'injured');

  for (const grid of [neutral, happy, tired, injured]) {
    expect(grid).toHaveLength(portraitHeight);
    expect(grid.every(row => row.length === portraitWidth)).toBe(true);
  }

  // Neutral keeps the beard across row 9.
  expect(neutral[9]!.slice(4, 10)).toBe('hhhhhh');
  // Happy smile cuts through the beard across rows 9–10.
  expect(happy[9]!.slice(5, 9)).toBe('wwww');
  expect(happy[10]!.slice(6, 8)).toBe('oo');
  // Tired droops the upper eyes and draws the cyan sweat drop inside the frame.
  expect(tired[7]![5]).toBe('f');
  expect(tired[7]![8]).toBe('f');
  expect(tired[8]![5]).toBe('o');
  expect(tired[8]![8]).toBe('o');
  expect(tired.some(row => row.includes('c'))).toBe(true);
  // Injured draws furrowed wincing eyes and a grimace over the beard.
  expect(injured[7]![4]).toBe('o');
  expect(injured[7]![9]).toBe('o');
  expect(injured[7]![5]).toBe('f');
  expect(injured[7]![8]).toBe('f');
  expect(injured[9]!.slice(5, 9)).toBe('woow');
});

test('SVG rasterisation, caching and DOM-clonable portraitBadge work across scales', () => {
  const looks = looksFor('Saka', 7);
  const red = inkColours[2];
  const url = portraitDataUrl({
    expression: 'tired',
    label: 'Saka',
    place: 7,
    shirt: red
  });
  expect(url.startsWith('data:image/svg+xml;utf8,')).toBe(true);
  expect(url).toContain(`viewBox="0 0 ${portraitWidth} ${portraitHeight}"`);
  expect(url).toContain('shape-rendering="crispEdges"');
  expect(url).toContain(kitColours(red).shirt.replace('#', '%23'));
  expect(url).toContain(iconPalette.c!.replace('#', '%23'));

  // Identical inputs return the cached data URL.
  expect(
    portraitDataUrl({
      expression: 'tired',
      label: 'Saka',
      place: 7,
      shirt: red
    })
  ).toBe(url);

  // Changing expression, shirt or name produces a different portrait URL.
  expect(
    portraitDataUrl({
      expression: 'neutral',
      label: 'Saka',
      place: 7,
      shirt: red
    })
  ).not.toBe(url);
  expect(
    portraitDataUrl({
      expression: 'tired',
      label: 'Saka',
      place: 7,
      shirt: inkColours[1]
    })
  ).not.toBe(url);

  // Row-run coalescing merges adjacent same-colour pixels into a single <rect>.
  const mini = gridToSvgDataUrl(['ss..'], { s: '#d70000' });
  expect(mini).toContain('<rect x="0" y="0" width="2" height="1"');

  // 2x and 4x badges render exact integer dimensions and survive cloneNode(true).
  const badge2x = portraitBadge({
    expression: 'happy',
    label: 'Saka',
    place: 7,
    scale: 2,
    shirt: red
  });
  expect(badge2x.className).toBe('portrait portrait-2x');
  expect(badge2x.dataset.expression).toBe('happy');
  const img2x = badge2x.querySelector('img')!;
  expect(img2x.width).toBe(28);
  expect(img2x.height).toBe(30);
  expect(img2x.src).toBe(
    portraitDataUrl({
      expression: 'happy',
      label: 'Saka',
      place: 7,
      shirt: red
    })
  );

  const cloned = badge2x.cloneNode(true) as HTMLSpanElement;
  expect(cloned.className).toBe(badge2x.className);
  expect(cloned.querySelector('img')!.src).toBe(img2x.src);
  expect(cloned.querySelector('img')!.width).toBe(28);
  expect(cloned.querySelector('img')!.height).toBe(30);

  const badge4x = portraitBadge({
    expression: 'neutral',
    label: '',
    place: 3,
    scale: 4,
    shirt: freeAgentShirt
  });
  expect(badge4x.className).toBe('portrait portrait-4x');
  const img4x = badge4x.querySelector('img')!;
  expect(img4x.width).toBe(56);
  expect(img4x.height).toBe(60);
  expect(looks.skin).toBeTruthy();
});
