import { expect, test } from 'bun:test';

import {
  artColours,
  ballArt,
  liftArt,
  playerArt,
  slumpArt,
  statusArt,
  type ArtGrid
} from './assets/clip-sprites';
import {
  artPixelMetres,
  artPixelSize,
  ballHeld,
  ballLiftMetres,
  compositeAppearance,
  facialHairs,
  hairColours,
  haircuts,
  kitColours,
  looksFor,
  playerPalette,
  rasterise,
  skinTones,
  spriteFor,
  uprightPoses
} from './clip-sprites';
import { headHeight, type Pose } from './clips';

const everyGrid = (): [string, ArtGrid][] => [
  ...Object.entries(playerArt).flatMap(([pose, facings]) =>
    Object.entries(
      facings as Record<string, ArtGrid | readonly ArtGrid[]>
    ).flatMap(([facing, art]) =>
      (typeof art[0] === 'string' ? [art as ArtGrid] : (art as ArtGrid[])).map(
        (grid, i): [string, ArtGrid] => [`${pose} ${facing} ${i}`, grid]
      )
    )
  ),
  ...ballArt.map((grid, i): [string, ArtGrid] => [`ball ${i}`, grid]),
  ['tired', statusArt.tired]
];

test('every grid is a rectangle drawn in the palette', () => {
  for (const [name, grid] of everyGrid()) {
    expect(grid.length, name).toBeGreaterThan(0);
    for (const row of grid) {
      expect(row.length, name).toBe(grid[0]!.length);
      for (const ch of row) {
        expect(artColours as readonly string[], name).toContain(ch);
      }
    }
  }
});

test('players are about 14 by 22 art pixels, larger than the original 8 by 8 characters', () => {
  for (const [name, grid] of everyGrid().filter(
    ([name]) => !/^(ball|tired|dive|fall|getup|tackle)/.test(name)
  )) {
    // Clear rows under the feet lift a frame off the ground: a stride's
    // bounce by a row or two, a header's or a jump's leap by a few.
    // Everything else stands on its bottom row.
    const lift = grid.length - 1 - grid.findLastIndex(row => /[^.]/.test(row));
    const body = grid.length - lift;
    expect(lift, name).toBeLessThanOrEqual(
      /^(header|jump)/.test(name)
        ? 6
        : name.startsWith('cheer')
          ? 2
          : name.startsWith('run')
            ? 1
            : 0
    );
    expect(grid[0]!.length, name).toBeGreaterThanOrEqual(11);
    // A header's arms reach out a little wider.
    expect(grid[0]!.length, name).toBeLessThanOrEqual(
      name.startsWith('header') ? 22 : 20
    );
    expect(body, name).toBeGreaterThanOrEqual(19);
    expect(body, name).toBeLessThanOrEqual(26);
  }
});

test('a player on the ground lies on the bottom row, at the same scale', () => {
  for (const [name, grid] of everyGrid().filter(([name]) =>
    /^(fall|getup|tackle)/.test(name)
  )) {
    expect(grid.at(-1), name).toMatch(/[^.]/);
    expect(
      grid.every(row => row.length === grid[0]!.length),
      name
    ).toBe(true);
    expect(grid[0]!.length, name).toBeLessThanOrEqual(32);
    expect(grid.length, name).toBeGreaterThanOrEqual(14);
    expect(grid.length, name).toBeLessThanOrEqual(24);
  }
  // Each comes in two frames: going down, then down; or getting up.
  for (const pose of ['fall', 'getup', 'tackle'] as const) {
    expect(playerArt[pose].left).toHaveLength(2);
  }
});

test('the run cycles through four frames each way: two strides', () => {
  for (const frames of Object.values(playerArt.run)) {
    expect(frames).toHaveLength(4);
  }
});

test('a player looks the same in every clip, picked by their name', () => {
  expect(looksFor('J. Smith', 3)).toEqual(looksFor('J. Smith', 7));
  // Unnamed players fall back deterministically to `#place`.
  expect(looksFor('', 4)).toEqual(looksFor('#4', 0));
  expect(looksFor('', 4)).toEqual(looksFor('', 4));

  const sample = Array.from({ length: 400 }, (_, i) =>
    looksFor(`Player ${i}`, 0)
  );
  expect(new Set(sample.map(l => l.skin)).size).toBe(skinTones.length);
  expect(skinTones).toHaveLength(4);
  expect(new Set(sample.map(l => l.hair)).size).toBe(hairColours.length);
  expect(hairColours).toHaveLength(6);
  expect(new Set(sample.map(l => l.haircut)).size).toBe(haircuts.length);
  expect(haircuts.length).toBeGreaterThanOrEqual(6);
  expect(haircuts.length).toBeLessThanOrEqual(8);
  expect(new Set(sample.map(l => l.facialHair)).size).toBe(facialHairs.length);
  expect(facialHairs).toHaveLength(4);

  // Clean-shaven is weighted around ~65%.
  const cleanRatio =
    sample.filter(l => l.facialHair === 'none').length / sample.length;
  expect(cleanRatio).toBeGreaterThan(0.55);
  expect(cleanRatio).toBeLessThan(0.75);

  // Even bald players keep a real hair colour for facial hair.
  const baldWithBeard = sample.find(
    l => l.haircut === 'bald' && l.facialHair !== 'none'
  );
  expect(baldWithBeard).toBeDefined();
  expect(hairColours as readonly string[]).toContain(baldWithBeard!.hair);
});

test('facing right draws the left art mirrored, and a runner strides as they go', () => {
  const at = { pose: 'run', travelled: 0 } as const;
  const left = spriteFor({ ...at, facing: 'left' });
  const right = spriteFor({ ...at, facing: 'right' });
  expect(right.grid).toBe(left.grid);
  expect([left.mirrored, right.mirrored]).toEqual([false, true]);
  // Every frame of the cycle in turn, one for each 0.8 m covered, whichever
  // way they run.
  for (const facing of ['down', 'left', 'up'] as const) {
    const cycle = playerArt.run[facing];
    const seen = Array.from(
      { length: cycle.length * 2 },
      (_, k) => spriteFor({ ...at, facing, travelled: k * 0.8 + 0.4 }).grid
    );
    expect(seen).toEqual([...cycle, ...cycle]);
  }
  expect(spriteFor({ ...at, facing: 'up', pose: 'stand' }).grid).toBe(
    playerArt.stand.up
  );
});

test('a header shows its crouch, its leap and its contact', () => {
  for (const facing of ['down', 'left', 'up'] as const) {
    const frames = playerArt.header[facing];
    expect(frames).toHaveLength(3);
    frames.forEach((grid, poseFrame) =>
      expect(
        spriteFor({ facing, pose: 'header', poseFrame, travelled: 0 }).grid
      ).toBe(grid)
    );
  }
});

test('art pixels cover whole device pixels', () => {
  expect(artPixelSize(9.75, 3)).toBe(3);
  expect(artPixelSize(9.75, 1)).toBe(1);
  expect(artPixelSize(2, 1)).toBe(1);
});

test('the shorts are a darker shade of the kit, and black stays visible', () => {
  expect(kitColours('#d70000').shorts).toBe('#850000');
  const black = kitColours('#000000');
  expect(black.shirt).not.toBe(black.outline);
});

test('a held ball is drawn in the holder’s hands, not on its own', () => {
  const ball = { x: 30, y: 100 };
  expect(ballHeld([{ pose: 'hold', x: 30, y: 100.5 }], ball)).toBe(true);
  expect(ballHeld([{ pose: 'run', x: 30, y: 100.5 }], ball)).toBe(false);
});

test('a grid becomes RGBA pixels, mirrored when asked', () => {
  const { data, width } = rasterise(['so.'], { o: '#000000', s: '#ff0000' });
  expect(width).toBe(3);
  expect([...data]).toEqual([255, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 0]);
  const flipped = rasterise(['so.'], { o: '#000000', s: '#ff0000' }, true);
  expect(Array.from(flipped.data).slice(8)).toEqual([255, 0, 0, 255]);
});

test('a header meets the ball with the forehead, as the ball is drawn', () => {
  // The ball's height at the header, drawn as a lift above the ground, is
  // where the contact frame's forehead is: near the top of the head, above
  // the lift of the leap.
  const drawn = headHeight * ballLiftMetres;
  for (const facing of ['down', 'left', 'up'] as const) {
    const grid = playerArt.header[facing][2]!;
    const top = grid.findIndex(row => /[^.]/.test(row));
    const forehead = (grid.length - top - 3) * artPixelMetres;
    expect(Math.abs(forehead - drawn), facing).toBeLessThan(0.35);
  }
});

// A stride is 0.8 m of ground.
test('a celebrating run strides as a run, and a jump crouches then leaps', () => {
  for (const facing of ['down', 'left', 'up'] as const) {
    expect(playerArt.cheer[facing]).toHaveLength(4);
    expect(playerArt.jump[facing]).toHaveLength(2);
    const frames = new Set(
      [0, 1, 2, 3].map(
        k => spriteFor({ facing, pose: 'cheer', travelled: k * 0.8 }).grid
      )
    );
    expect(frames.size).toBe(4);
    playerArt.jump[facing].forEach((grid, poseFrame) =>
      expect(
        spriteFor({ facing, pose: 'jump', poseFrame, travelled: 0 }).grid
      ).toBe(grid)
    );
  }
});

test('haircuts and facial hair composite cleanly onto every upright pose', () => {
  const palette = new Set<string>(artColours);
  const uprightEntries: [string, 'down' | 'left' | 'up', ArtGrid][] = [
    ...Array.from(uprightPoses)
      .filter((p): p is keyof typeof playerArt => p in playerArt)
      .flatMap(pose =>
        Object.entries(
          playerArt[pose] as Record<
            'down' | 'left' | 'up',
            ArtGrid | readonly ArtGrid[]
          >
        ).flatMap(([facing, art]) =>
          (typeof art[0] === 'string'
            ? [art as ArtGrid]
            : (art as ArtGrid[])
          ).map((grid, i): [string, 'down' | 'left' | 'up', ArtGrid] => [
            `${pose}.${facing}.${i}`,
            facing as 'down' | 'left' | 'up',
            grid
          ])
        )
      ),
    ...liftArt.map((grid, i): [string, 'down' | 'left' | 'up', ArtGrid] => [
      `lift.down.${i}`,
      'down',
      grid
    ])
  ];

  expect(uprightEntries).toHaveLength(57);
  for (const [name, facing, base] of uprightEntries) {
    const byHaircut = new Set<string>();
    const byFacialHair = new Set<string>();
    for (const haircut of haircuts) {
      for (const facialHair of facialHairs) {
        const grid = compositeAppearance(base, { facialHair, haircut });
        expect(grid.length, `${name} ${haircut}/${facialHair}`).toBe(
          base.length
        );
        for (const row of grid) {
          expect(row.length, `${name} ${haircut}/${facialHair}`).toBe(
            base[0]!.length
          );
          for (const ch of row) {
            expect(palette.has(ch), `${name} ${haircut}/${facialHair}`).toBe(
              true
            );
          }
        }
        if (facialHair === 'none') {
          byHaircut.add(grid.join('/'));
        }
        if (haircut === 'standard') {
          byFacialHair.add(grid.join('/'));
        }
      }
    }
    // Every upright frame preserves all 8 distinct haircuts (including hold,
    // lift and header), and every down/left frame preserves all 4 facial-hair
    // styles while up leaves facial hair off the back of the head.
    expect(byHaircut.size, `${name} haircuts`).toBe(haircuts.length);
    expect(byFacialHair.size, `${name} facialHair`).toBe(
      facing === 'up' ? 1 : facialHairs.length
    );
  }

  // Bald leaves no scalp hair on liftArt[1] (rows 4..8 between the raised arms).
  const lift1Bald = compositeAppearance(liftArt[1]!, {
    facialHair: 'none',
    haircut: 'bald'
  });
  expect(lift1Bald.slice(4, 9).join('')).not.toContain('h');

  // Facing right mirrors the composited left sprite.
  const custom = { facialHair: 'beard', haircut: 'spiky' } as const;
  const left = spriteFor(
    { facing: 'left', pose: 'stand', travelled: 0 },
    custom
  );
  const right = spriteFor(
    { facing: 'right', pose: 'stand', travelled: 0 },
    custom
  );
  expect(right.grid).toBe(left.grid);
  expect([left.mirrored, right.mirrored]).toEqual([false, true]);

  // Facial hair shows on down and left, never on up, and renders even on bald.
  for (const facing of ['down', 'left'] as const) {
    const grids = new Set(
      facialHairs.map(facialHair =>
        spriteFor(
          { facing, pose: 'stand', travelled: 0 },
          { facialHair, haircut: 'standard' }
        ).grid.join('/')
      )
    );
    expect(grids.size, facing).toBe(facialHairs.length);

    const baldClean = spriteFor(
      { facing, pose: 'stand', travelled: 0 },
      { facialHair: 'none', haircut: 'bald' }
    ).grid;
    const baldBeard = spriteFor(
      { facing, pose: 'stand', travelled: 0 },
      { facialHair: 'beard', haircut: 'bald' }
    ).grid;
    expect(baldClean.join('')).not.toContain('h');
    expect(baldBeard.join('')).toContain('h');
    // Hair colour still drives the `h` channel in the palette.
    expect(
      playerPalette('#d70000', { hair: '#b84a1e', skin: '#f2c9a0' }).h
    ).toBe('#b84a1e');
  }
  const backClean = spriteFor(
    { facing: 'up', pose: 'stand', travelled: 0 },
    { facialHair: 'none', haircut: 'bald' }
  ).grid;
  const backBeard = spriteFor(
    { facing: 'up', pose: 'stand', travelled: 0 },
    { facialHair: 'beard', haircut: 'bald' }
  ).grid;
  expect(backBeard).toBe(backClean);
  expect(backBeard.join('')).not.toContain('h');
});

test('lying and diving poses keep the base silhouette without compositing', () => {
  const custom = { facialHair: 'beard', haircut: 'afro' } as const;
  const horizontal: readonly {
    facing: 'down' | 'left' | 'right' | 'up';
    pose: Pose;
    poseFrame?: number;
  }[] = [
    { facing: 'left', pose: 'dive' },
    { facing: 'right', pose: 'dive' },
    { facing: 'left', pose: 'tackle', poseFrame: 0 },
    { facing: 'left', pose: 'tackle', poseFrame: 1 },
    { facing: 'left', pose: 'fall', poseFrame: 0 },
    { facing: 'left', pose: 'fall', poseFrame: 1 },
    { facing: 'left', pose: 'getup', poseFrame: 0 },
    { facing: 'left', pose: 'getup', poseFrame: 1 },
    { facing: 'down', pose: 'slide' },
    { facing: 'left', pose: 'slide' },
    { facing: 'up', pose: 'slide' },
    { facing: 'down', pose: 'slump', poseFrame: 0 },
    { facing: 'down', pose: 'slump', poseFrame: 1 }
  ];
  for (const sample of horizontal) {
    const base = spriteFor({ ...sample, travelled: 0 });
    const withLooks = spriteFor({ ...sample, travelled: 0 }, custom);
    expect(withLooks.grid, `${sample.pose}.${sample.facing}`).toBe(base.grid);
    expect(withLooks.mirrored, `${sample.pose}.${sample.facing}`).toBe(
      base.mirrored
    );
  }
  for (const grid of slumpArt) {
    expect(compositeAppearance(grid, custom)).toBe(grid);
  }
});
