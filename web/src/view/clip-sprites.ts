import {
  ballArt,
  facialHairArt,
  facialHairs,
  haircutArt,
  haircuts,
  liftArt,
  playerArt,
  slumpArt,
  statusArt,
  uprightHeads,
  type ArtGrid,
  type FacialHair,
  type Haircut,
  type HeadAnchor
} from './assets/clip-sprites';
import { hashSeed, type FramePlayer, type Pose } from './clips';

// How the sprite highlights' artwork (#146) is picked and coloured for a
// player in a frame: the pose's grid for their facing, tinted by kit, with
// appearance (skin tone, hair colour, haircut and facial hair) derived from
// their name (#328). Nothing here touches the canvas.

export { facialHairs, haircuts, type FacialHair, type Haircut };

/** One art pixel covers about this much pitch, so a player stands about 2 m. */
export const artPixelMetres = 0.09;
/** The ball is drawn this far up for each unit of its `height`, in metres. */
export const ballLiftMetres = 2.5;
/**
 * A run frame changes each time a player covers this much ground, so a
 * cycle of four frames is two strides.
 */
const strideMetres = 0.8;
/** The ball turns a spin frame each time it rolls this far. */
const spinMetres = 0.4;

/** Device pixels per art pixel: whole, so the art stays crisp. */
export const artPixelSize = (metresToCss: number, ratio: number) =>
  Math.max(1, Math.round(metresToCss * ratio * artPixelMetres));

export const skinTones = ['#f2c9a0', '#e0ac7e', '#b9835a', '#7a4e32'] as const;
/** Dark brown, black, light brown, blonde, ginger/auburn and grey/silver. */
export const hairColours = [
  '#4a2c1a',
  '#2a1d14',
  '#a8742a',
  '#d9b25a',
  '#b84a1e',
  '#9da3a8'
] as const;

export type Looks = Readonly<{
  facialHair: FacialHair;
  hair: string;
  haircut: Haircut;
  skin: string;
}>;

/** Upright poses that receive haircut and facial-hair compositing (#328). */
export const uprightPoses: ReadonlySet<Pose> = new Set<Pose>([
  'celebrate',
  'cheer',
  'head',
  'header',
  'hold',
  'jump',
  'kick',
  'lift',
  'run',
  'stand'
]);

/** 32-bit avalanche mix so short sequential names distribute evenly across traits. */
const mix = (n: number) => {
  let h = n >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7f_eb_35_2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x84_6c_a6_8b);
  h ^= h >>> 16;
  return h >>> 0;
};

/** Weighted facial-hair draw: ~65% clean-shaven, ~35% split across the three styles. */
const facialHairFor = (roll: number): FacialHair =>
  roll < 65 ? 'none' : roll < 77 ? 'moustache' : roll < 89 ? 'beard' : 'goatee';

/**
 * A player's appearance (skin tone, hair colour, haircut and facial hair),
 * picked deterministically by a hash of their name so they look the same in
 * every clip and portrait; an unnamed player falls back to `#place`.
 */
export const looksFor = (label: string, place: number): Looks => {
  const seed = label || `#${place}`;
  return {
    facialHair: facialHairFor(mix(hashSeed(`${seed}|face`)) % 100),
    hair: hairColours[mix(hashSeed(`${seed}|hair`)) % hairColours.length]!,
    haircut: haircuts[mix(hashSeed(`${seed}|cut`)) % haircuts.length]!,
    skin: skinTones[mix(hashSeed(seed)) % skinTones.length]!
  };
};

const channels = (css: string) =>
  [1, 3, 5].map(i => Number.parseInt(css.slice(i, i + 2), 16)) as [
    number,
    number,
    number
  ];
const toCss = (rgb: readonly number[]) =>
  `#${rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')}`;

/** The kit's colours: the shirt, the darker shorts and socks, the outline. */
export const kitColours = (shirt: string) => {
  const rgb = channels(shirt);
  if (Math.max(...rgb) < 40) {
    // Black would vanish into the outline; it is drawn as a near-black.
    return { outline: '#000000', shirt: '#333333', shorts: '#1c1c1c' };
  }
  return {
    outline: '#141414',
    shirt,
    shorts: toCss(rgb.map(c => c * 0.62))
  };
};

/**
 * What each character of a grid is painted in, as `#rrggbb` or, partly
 * see-through, `#rrggbbaa`; clear is left out.
 */
export type ArtPalette = Readonly<Record<string, string>>;

const playerPalettes = new Map<string, ArtPalette>();

export const playerPalette = (
  shirt: string,
  looks: Pick<Looks, 'hair' | 'skin'>
): ArtPalette => {
  const key = `${shirt}|${looks.skin}|${looks.hair}`;
  let palette = playerPalettes.get(key);
  if (!palette) {
    const kit = kitColours(shirt);
    palette = {
      d: kit.shorts,
      f: looks.skin,
      h: looks.hair,
      o: kit.outline,
      s: kit.shirt,
      w: '#f4f4f4'
    };
    playerPalettes.set(key, palette);
  }
  return palette;
};

/** The cup's silver, its highlight and its ribbon (the cup celebration). */
export const cupPalette: ArtPalette = {
  a: '#e8e8e8',
  b: '#b8b8b8',
  e: '#808080',
  o: '#141414',
  r: '#d70000',
  w: '#ffffff'
};

export const iconPalette: ArtPalette = {
  c: '#4aa8ff',
  o: '#141414',
  w: '#f4f4f4'
};

export type Sprite = Readonly<{ grid: ArtGrid; mirrored: boolean }>;

/** The parity of a point on a grid of `step`, for cycling frames by distance. */
const cell = (x: number, y: number, step: number) =>
  Math.floor(x / step) + Math.floor(y / step);

const applyHaircut = (
  rows: string[][],
  overlay: ArtGrid,
  anchor: HeadAnchor,
  bald: boolean
) => {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const minY = anchor.clipTop ?? 0;
  const minX = anchor.clipLeft ?? 0;
  const maxX = anchor.clipRight ?? width;
  for (let dy = 0; dy < overlay.length; dy++) {
    const y = anchor.y + dy;
    if (y < minY || y >= height) {
      continue;
    }
    const src = overlay[dy]!;
    const dst = rows[y]!;
    for (let dx = 0; dx < src.length; dx++) {
      const x = anchor.x + dx;
      if (x < minX || x >= maxX) {
        continue;
      }
      const token = src[dx]!;
      if (token === ' ') {
        continue;
      }
      const base = dst[x]!;
      switch (token) {
        case '.': {
          if (base === 'h' || base === 'o') {
            dst[x] = '.';
          }
          break;
        }
        case 'o': {
          if (base === '.' || base === 'h' || base === 'o') {
            dst[x] = 'o';
          }
          break;
        }
        case 'h': {
          if (base === '.' || base === 'h' || base === 'o') {
            dst[x] = 'h';
          }
          break;
        }
        case 'O': {
          if (base === '.' || base === 'h' || base === 'o' || base === 's') {
            dst[x] = 'o';
          }
          break;
        }
        case 'H': {
          if (base === '.' || base === 'h' || base === 'o' || base === 's') {
            dst[x] = 'h';
          }
          break;
        }
        case 'f': {
          if (base === 'h') {
            dst[x] = 'f';
          }
          break;
        }
      }
    }
  }
  // Ensure bald never leaves a stray hair pixel inside the head corridor
  // on poses whose crown sits slightly lower or shifted (such as hold or lift).
  if (bald) {
    const endY = Math.min(height, anchor.y + 11);
    const startX = Math.max(minX, anchor.x);
    const endX = Math.min(
      maxX,
      anchor.x + (anchor.facing === 'left' ? 12 : 14)
    );
    for (let y = Math.max(minY, anchor.y); y < endY; y++) {
      const dst = rows[y]!;
      for (let x = startX; x < endX; x++) {
        if (dst[x] === 'h') {
          dst[x] = 'f';
        }
      }
    }
  }
};

const applyFacialHair = (
  rows: string[][],
  overlay: ArtGrid,
  anchor: HeadAnchor
) => {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const minY = anchor.clipTop ?? 0;
  const minX = anchor.clipLeft ?? 0;
  const maxX = anchor.clipRight ?? width;
  const ox = anchor.faceX ?? anchor.x;
  const oy = anchor.faceY ?? anchor.y;
  for (let dy = 0; dy < overlay.length; dy++) {
    const y = oy + dy;
    if (y < minY || y >= height) {
      continue;
    }
    const src = overlay[dy]!;
    const dst = rows[y]!;
    for (let dx = 0; dx < src.length; dx++) {
      const x = ox + dx;
      if (x < minX || x >= maxX) {
        continue;
      }
      if (src[dx] === 'h' && dst[x] === 'f') {
        dst[x] = 'h';
      }
    }
  }
};

const compositedCache = new WeakMap<ArtGrid, Map<string, ArtGrid>>();

/**
 * Composites a player's haircut and facial hair onto an upright pose grid.
 * Lying and diving poses (not in `uprightHeads`) return `grid` unchanged.
 */
export const compositeAppearance = (
  grid: ArtGrid,
  looks: Pick<Looks, 'facialHair' | 'haircut'>
): ArtGrid => {
  if (looks.haircut === 'standard' && looks.facialHair === 'none') {
    return grid;
  }
  const anchor = uprightHeads.get(grid);
  if (!anchor) {
    return grid;
  }
  const facial = anchor.facing === 'up' ? 'none' : looks.facialHair;
  if (looks.haircut === 'standard' && facial === 'none') {
    return grid;
  }
  const key = `${looks.haircut}|${facial}`;
  let byLooks = compositedCache.get(grid);
  if (!byLooks) {
    byLooks = new Map();
    compositedCache.set(grid, byLooks);
  }
  const cached = byLooks.get(key);
  if (cached) {
    return cached;
  }
  const rows = grid.map(row => [...row]);
  if (looks.haircut !== 'standard') {
    applyHaircut(
      rows,
      haircutArt[looks.haircut][anchor.facing],
      anchor,
      looks.haircut === 'bald'
    );
  }
  if (facial !== 'none' && anchor.facing !== 'up') {
    applyFacialHair(rows, facialHairArt[facial][anchor.facing], anchor);
  }
  const made: ArtGrid = rows.map(row => row.join(''));
  byLooks.set(key, made);
  return made;
};

const baseSpriteFor = (
  player: Pick<FramePlayer, 'facing' | 'pose' | 'poseFrame' | 'travelled'>
): Sprite => {
  const { facing, pose } = player;
  // The cup celebration's poses are drawn facing down only.
  if (pose === 'lift' || pose === 'slump') {
    const frames = pose === 'lift' ? liftArt : slumpArt;
    const at = Math.min(frames.length - 1, Math.max(0, player.poseFrame ?? 0));
    return { grid: frames[at]!, mirrored: false };
  }
  if (pose === 'dive') {
    return { grid: playerArt.dive.left, mirrored: facing === 'right' };
  }
  // On the ground, drawn side on: the frame the clip names.
  if (pose === 'tackle' || pose === 'fall' || pose === 'getup') {
    const frames = playerArt[pose].left;
    const at = Math.min(frames.length - 1, Math.max(0, player.poseFrame ?? 0));
    return { grid: frames[at]!, mirrored: facing === 'right' };
  }
  const drawn: 'down' | 'left' | 'up' = facing === 'right' ? 'left' : facing;
  const mirrored = facing === 'right';
  const art: Record<
    Exclude<
      Pose,
      | 'cheer'
      | 'dive'
      | 'fall'
      | 'getup'
      | 'header'
      | 'jump'
      | 'lift'
      | 'run'
      | 'slump'
      | 'tackle'
    >,
    typeof playerArt.stand
  > = {
    celebrate: playerArt.celebrate,
    head: playerArt.head,
    hold: playerArt.hold,
    kick: playerArt.kick,
    slide: playerArt.slide,
    stand: playerArt.stand
  };
  // A run, with arms up or not, strides with the ground covered.
  if (pose === 'run' || pose === 'cheer') {
    const frames = playerArt[pose][drawn];
    const at = Math.floor(player.travelled / strideMetres);
    return { grid: frames[at % frames.length]!, mirrored };
  }
  // A header and a jump for joy show the frame the clip names.
  if (pose === 'header' || pose === 'jump') {
    const frames = playerArt[pose][drawn];
    const at = Math.min(frames.length - 1, Math.max(0, player.poseFrame ?? 0));
    return { grid: frames[at]!, mirrored };
  }
  return { grid: art[pose][drawn], mirrored };
};

/**
 * The art for a player: the pose's grid for their facing, right being left
 * mirrored, with `looks` composited onto upright poses. A runner's frame,
 * arms up or not, changes with the ground they cover, so the stride keeps
 * pace with their speed; a header or a jump for joy shows the frame the
 * clip names.
 */
export const spriteFor = (
  player: Pick<FramePlayer, 'facing' | 'pose' | 'poseFrame' | 'travelled'>,
  looks?: Pick<Looks, 'facialHair' | 'haircut'>
): Sprite => {
  const base = baseSpriteFor(player);
  if (!looks) {
    return base;
  }
  return {
    grid: compositeAppearance(base.grid, looks),
    mirrored: base.mirrored
  };
};

/** The ball's spin frame, turning as it rolls. */
export const ballSprite = (x: number, y: number): ArtGrid =>
  ballArt[Math.abs(cell(x, y, spinMetres)) % ballArt.length]!;

export const statusSprite = (status: NonNullable<FramePlayer['status']>) =>
  statusArt[status];

/**
 * Whether a player holds the ball: their hold pose draws it over their
 * head, so the ball itself is not drawn.
 */
export const ballHeld = (
  players: readonly Pick<FramePlayer, 'pose' | 'x' | 'y'>[],
  ball: Readonly<{ x: number; y: number }>
) =>
  players.some(
    p => p.pose === 'hold' && Math.hypot(p.x - ball.x, p.y - ball.y) < 2
  );

/** A grid as RGBA pixels, one per art pixel, mirrored if asked. */
export const rasterise = (
  grid: ArtGrid,
  palette: ArtPalette,
  mirrored = false
) => {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  const data = new Uint8ClampedArray(width * height * 4);
  grid.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const colour = palette[row[mirrored ? width - 1 - x : x]!];
      if (!colour) {
        continue;
      }
      const [r, g, b] = channels(colour);
      // An eight-digit colour carries its own opacity, as the net does.
      const alpha =
        colour.length === 9 ? Number.parseInt(colour.slice(7), 16) : 255;
      data.set([r, g, b, alpha], (y * width + x) * 4);
    }
  });
  return { data, height, width };
};
