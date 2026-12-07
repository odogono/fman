import type { Club } from '../sim/catalogue';
import type { Game, Player } from '../sim/management';
import type { Position } from '../sim/squads';
import { playerArt, type ArtGrid } from './assets/clip-sprites';
import { inkColours, keeperColourFor } from './clip-match';
import {
  compositeAppearance,
  iconPalette,
  looksFor,
  playerPalette,
  type ArtPalette,
  type Looks
} from './clip-sprites';

// Head-and-shoulders Portrait renderer for Modern screens (#329). Crops
// `stand.down` rows 0–14 after applying the player's Appearance (#328),
// composites a live-state facial expression, tints the shirt per the kit
// rules and emits a DOM-clonable framed badge backed by a cached SVG data URL.

export const portraitWidth = 14;
export const portraitHeight = 15;

/** Neutral plain shirt worn by Free agents (and clubs without a Home kit). */
export const freeAgentShirt = '#d7d7d7';

export type PortraitExpression = 'happy' | 'injured' | 'neutral' | 'tired';
export type PortraitScale = 2 | 4;

/** Resolved, JSON-serialisable Portrait state carried by Modern view models. */
export type PortraitState = Readonly<{
  expression: PortraitExpression;
  shirt: string;
}>;

export type PortraitMood = Readonly<{
  /** Player's current Energy (1–20). */
  energy?: number | undefined;
  /** Managed club's Morale (1–20). */
  morale?: number | undefined;
  /** Whether the player is in the Picked team (defaults to `status === 2`). */
  picked?: boolean | undefined;
  /** Player's squad status (`2` = picked, `3` = injured). */
  status?: number | undefined;
  /** Remaining Weeks out under lasting injuries. */
  weeksOut?: number | undefined;
}>;

export type PortraitKit = Readonly<{
  /** The club's Home kit ink (`club.kit?.home ?? game.colour`), or `undefined` for a Free agent. */
  clubKitInk?: number | undefined;
  /** The player's Position; club goalkeepers wear a contrasting goalkeeper colour. */
  position?: Position | undefined;
}>;

export type PortraitOptions = Readonly<{
  expression?: PortraitExpression | undefined;
  /** Player name, used to derive Appearance (`#place` fallback). */
  label: string;
  /** Squad or transfer-list place, used when `label` is empty. */
  place?: number | undefined;
  /** Integer pixel scale: `2` (`28×30px` in `32×32px`) or `4` (`56×60px` in `64×64px`). */
  scale?: PortraitScale | undefined;
  /** Resolved shirt colour (`#rrggbb`), e.g. from `portraitShirt`. */
  shirt: string;
}>;

/**
 * Resolves the live-state expression for a Portrait (first match wins).
 * Callers only pass `mood` for the managed club's Squad; Free agents and
 * players at other clubs omit it and always render `'neutral'`.
 */
export const portraitExpression = (mood?: PortraitMood): PortraitExpression => {
  if (!mood) {
    return 'neutral';
  }
  if (mood.status === 3 || (mood.weeksOut !== undefined && mood.weeksOut > 0)) {
    return 'injured';
  }
  if (mood.energy !== undefined && mood.energy <= 5) {
    return 'tired';
  }
  const picked = mood.picked ?? mood.status === 2;
  if (
    mood.energy !== undefined &&
    ((picked && mood.energy >= 15) ||
      (mood.morale !== undefined && mood.morale >= 15 && mood.energy > 5))
  ) {
    return 'happy';
  }
  return 'neutral';
};

/** A club's Home kit ink, falling back to the Original-rules chosen colour. */
export const clubHomeKitInk = (
  club: Pick<Club, 'kit'> | undefined,
  gameColour?: number
): number | undefined => club?.kit?.home ?? gameColour;

/** The managed club's Home kit ink (`club.kit?.home ?? game.colour`). */
export const managedClubKitInk = (
  game: Pick<Game, 'club' | 'clubs' | 'colour'>
): number | undefined => clubHomeKitInk(game.clubs[game.club - 1], game.colour);

/** Builds the live-state mood inputs for a player in the managed club's Squad. */
export const portraitMoodOf = (
  player: Pick<Player, 'energy' | 'status' | 'weeksOut'>,
  morale: number
): PortraitMood => ({
  energy: player.energy,
  morale,
  status: player.status,
  weeksOut: player.weeksOut
});

/**
 * Resolves the shirt colour for a Portrait:
 * - Free agent (no `clubKitInk`): neutral `#d7d7d7` (including goalkeepers).
 * - Club goalkeeper (`position === 'GK'`): contrasting goalkeeper colour.
 * - Club outfield player: club Home kit colour.
 */
export const portraitShirt = ({
  clubKitInk,
  position
}: PortraitKit): string => {
  if (clubKitInk === undefined) {
    return freeAgentShirt;
  }
  const home = inkColours[clubKitInk];
  if (!home) {
    return freeAgentShirt;
  }
  return position === 'GK' ? keeperColourFor(home) : home;
};

/**
 * Applies a front-facing facial expression onto a cropped `stand.down` grid
 * (`14×15`), after `compositeAppearance` so expressions remain legible over
 * beards and moustaches.
 */
const applyExpression = (
  grid: ArtGrid,
  expression: PortraitExpression
): ArtGrid => {
  if (expression === 'neutral') {
    return grid;
  }
  const rows = grid.map(row => [...row]);
  const set = (x: number, y: number, token: string) => {
    const row = rows[y];
    if (row && x >= 0 && x < row.length) {
      row[x] = token;
    }
  };
  if (expression === 'injured') {
    // Furrowed wincing eyes (`\ /`) and clenched grimace mouth.
    set(5, 7, 'f');
    set(8, 7, 'f');
    set(4, 7, 'o');
    set(9, 7, 'o');
    set(5, 9, 'w');
    set(6, 9, 'o');
    set(7, 9, 'o');
    set(8, 9, 'w');
  } else if (expression === 'tired') {
    // Half-lidded 1px eyes (row 8 only) + cyan sweat drop on the right temple.
    set(5, 7, 'f');
    set(8, 7, 'f');
    set(12, 5, 'c');
    set(11, 6, 'c');
    set(12, 6, 'w');
    set(13, 6, 'c');
    set(11, 7, 'c');
    set(12, 7, 'c');
    set(13, 7, 'c');
    set(12, 8, 'c');
  } else {
    // Happy: standard open eyes + curved smile across rows 9–10.
    set(5, 9, 'w');
    set(6, 9, 'w');
    set(7, 9, 'w');
    set(8, 9, 'w');
    set(6, 10, 'o');
    set(7, 10, 'o');
  }
  return rows.map(row => row.join(''));
};

/**
 * Builds the `14×15` head-and-shoulders art grid for a player's Portrait,
 * with their Appearance and live-state expression composited.
 */
export const portraitGrid = (
  looks: Pick<Looks, 'facialHair' | 'haircut'>,
  expression: PortraitExpression = 'neutral'
): ArtGrid => {
  const cropped = compositeAppearance(playerArt.stand.down, looks).slice(
    0,
    portraitHeight
  );
  return applyExpression(cropped, expression);
};

const portraitPalette = (
  shirt: string,
  looks: Pick<Looks, 'hair' | 'skin'>
): ArtPalette => ({
  ...playerPalette(shirt, looks),
  c: iconPalette.c!
});

/** Encodes a pixel grid into a compact `data:image/svg+xml` URL using row runs. */
export const gridToSvgDataUrl = (
  grid: ArtGrid,
  palette: ArtPalette
): string => {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  const rects: string[] = [];
  for (let y = 0; y < height; y++) {
    const row = grid[y]!;
    let x = 0;
    while (x < width) {
      const colour = palette[row[x]!];
      if (!colour) {
        x++;
        continue;
      }
      let end = x + 1;
      while (end < width && palette[row[end]!] === colour) {
        end++;
      }
      rects.push(
        `<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${colour}"/>`
      );
      x = end;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
  return `data:image/svg+xml;utf8,${svg.replaceAll('#', '%23')}`;
};

const portraitUrlCache = new Map<string, string>();

/**
 * Returns a cached `data:image/svg+xml` URL for a player's Portrait.
 * Keyed by shirt, Appearance traits and expression so identical portraits
 * share one data URL across screens and re-paints.
 */
export const portraitDataUrl = (
  options: Pick<PortraitOptions, 'expression' | 'label' | 'place' | 'shirt'>
): string => {
  const looks = looksFor(options.label, options.place ?? 0);
  const expression = options.expression ?? 'neutral';
  const key = `${options.shirt}|${looks.skin}|${looks.hair}|${looks.haircut}|${looks.facialHair}|${expression}`;
  const cached = portraitUrlCache.get(key);
  if (cached) {
    return cached;
  }
  const grid = portraitGrid(looks, expression);
  const url = gridToSvgDataUrl(grid, portraitPalette(options.shirt, looks));
  portraitUrlCache.set(key, url);
  return url;
};

/**
 * Renders a framed, DOM-clonable Portrait badge (`<span>` wrapping an `<img>`)
 * suitable for `2×` list rows (`32×32px` frame) and `4×` detail cards
 * (`64×64px` frame).
 */
export const portraitBadge = (options: PortraitOptions): HTMLSpanElement => {
  const scale = options.scale ?? 2;
  const expression = options.expression ?? 'neutral';
  const frame = document.createElement('span');
  frame.className = `portrait portrait-${scale}x`;
  frame.setAttribute('aria-hidden', 'true');
  frame.dataset.expression = expression;

  const img = document.createElement('img');
  img.className = 'portrait-img';
  img.src = portraitDataUrl(options);
  img.width = portraitWidth * scale;
  img.height = portraitHeight * scale;
  img.alt = '';
  img.draggable = false;

  frame.append(img);
  return frame;
};
