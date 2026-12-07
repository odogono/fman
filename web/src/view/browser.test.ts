import { afterAll, beforeAll, expect, test } from 'bun:test';

import { GlobalRegistrator } from '@happy-dom/global-registrator';

import { createJournal } from '../sim/journal';
import { latestEnhanced } from '../sim/ruleset';
import { submitInput } from '../test/input';
import type { App } from './app';
import { inkColours, keeperColourFor } from './clip-match';
import { clubHomeKitInk, portraitDataUrl } from './portrait';
import { createStorage, defaultOptions } from './storage';

// The page's own input wiring, mounted in a DOM: taps and keyboard
// activation reach the app only through the buttons the page painted.

const nothing = () => {};

/** The images put on each canvas, by its id. */
const putOn = new Map<string, number>();

/** A canvas context that draws nothing, counting the images put on it. */
const noContext = function (this: HTMLCanvasElement) {
  return new Proxy(
    {},
    {
      get: (_, name) =>
        name === 'putImageData'
          ? () => putOn.set(this.id, (putOn.get(this.id) ?? 0) + 1)
          : nothing
    }
  );
};

/** The classes under which the stylesheet hides the original's screen. */
const hidingMachine = ['has-amount', 'has-status', 'at-pick-team'];

beforeAll(() => {
  GlobalRegistrator.register();
  // The original's screen is painted on canvases, which the tests don't see.
  HTMLCanvasElement.prototype.getContext = noContext as never;
  // Nor do they load the stylesheet, so its rules for the screen stand in.
  HTMLElement.prototype.checkVisibility = function (this: HTMLElement) {
    const root = document.documentElement.classList;
    return !(
      this.classList.contains('machine') &&
      root.contains('modern') &&
      hidingMachine.some(name => root.contains(name))
    );
  };
});

afterAll(() => GlobalRegistrator.unregister());

/** A game saved on the menu, after `inputs` there. */
const savedAt = (inputs: readonly string[] = []) => {
  const journal = createJournal({ kind: 'title', ruleset: latestEnhanced });
  journal.advance(137);
  journal.skipPause();
  for (const text of ['alex', '1', '1', ...inputs]) {
    submitInput(journal, text);
  }
  return journal.snapshot();
};

type Call = readonly [name: string, ...args: unknown[]];

/** The page never goes idle here, so there is nothing to cancel. */
const noCancel = () => {};

/**
 * The page, painted by the app from `autosave` in the given mode, with its
 * input connected to a stand-in that records each call instead.
 */
const mount = async (autosave: string, options: object) => {
  const { createApp } = await import('./app');
  const { createBrowserDom } = await import('./browser');
  document.body.innerHTML = '<div id="app"></div>';
  const { connect, dom } = createBrowserDom(document.querySelector('#app')!);
  const stored = new Map([
    ['fman:autosave', autosave],
    ['fman:options', JSON.stringify(options)]
  ]);
  const app = createApp({
    beeper: {
      click: () => {},
      muted: false,
      reset: () => {},
      restart: () => {},
      sync: () => {},
      unlock: () => undefined
    },
    clock: { now: () => 0, today: () => '2026-01-02T03:04:05.000Z' },
    dom,
    download: () => {},
    print: () => {},
    storage: createStorage(() => ({
      getItem: key => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value)
    })),
    whenIdle: () => noCancel
  });
  app.tick(0);
  const calls: Call[] = [];
  connect(
    new Proxy({} as App, {
      get:
        (_, name) =>
        (...args: unknown[]) => {
          calls.push([String(name), ...args]);
          return false;
        }
    })
  );
  /** The calls an answer could come from: taps and amounts. */
  const answers = () =>
    calls.filter(([name]) => name === 'tap' || name === 'amount');
  return { answers, app, calls, dom };
};

const find = (selector: string) => {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) {
    throw new Error(`Nothing matches ${selector}`);
  }
  return found;
};

const pointerDown = (target: Element, pointerType: 'mouse' | 'touch') =>
  target.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      pointerType
    })
  );

/** A click: `detail` 0 from the keyboard, 1 from a pointer. */
const click = (target: Element, detail: 0 | 1) =>
  target.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, detail })
  );

/** A mouse tap: the press submits, so its click adds nothing. */
const mouseTap = (target: Element) => {
  pointerDown(target, 'mouse');
  click(target, 1);
};

/** A finger's tap: the press waits for the click, as a scroll might follow. */
const fingerTap = (target: Element) => {
  pointerDown(target, 'touch');
  click(target, 1);
};

const modern = { presentation: 'modern' };

test('the Home screen takes taps and keyboard activation on its choices', async () => {
  const page = await mount(savedAt(), modern);
  const status = find('#home button[data-id="menu.status"]');
  mouseTap(status);
  expect(page.answers()).toEqual([['tap', 'menu.status']]);
  fingerTap(status);
  expect(page.answers().at(-1)).toEqual(['tap', 'menu.status', 'brief']);
  click(status, 0);
  expect(page.answers().at(-1)).toEqual(['tap', 'menu.status', false]);
  expect(page.answers()).toHaveLength(3);
});

test('a Modern screen takes taps, keyboard activation and amounts', async () => {
  const page = await mount(savedAt(['l']), modern);
  const amountPane = find('#amount-prompt');
  expect(amountPane.hidden).toBe(false);
  const cancel = find('#amount-prompt button[data-id="borrow.cancel"]');
  mouseTap(cancel);
  click(cancel, 0);
  fingerTap(cancel);
  expect(page.answers()).toEqual([
    ['tap', 'borrow.cancel'],
    ['tap', 'borrow.cancel', false],
    ['tap', 'borrow.cancel', 'brief']
  ]);
  const step = find('#amount-prompt button[data-action]:not([disabled])');
  click(step, 1);
  expect(page.answers().at(-1)).toEqual([
    'amount',
    JSON.parse(step.dataset.action!)
  ]);
  expect(page.answers()).toHaveLength(4);
});

test("a press on a button's own content resolves to the button", async () => {
  const page = await mount(savedAt(), modern);
  const status = find('#home button[data-id="menu.status"]');
  const inner = document.createElement('span');
  inner.textContent = 'inside';
  status.append(inner);
  mouseTap(inner);
  expect(page.answers()).toEqual([['tap', 'menu.status']]);
});

test('content that is not a button submits nothing', async () => {
  const page = await mount(savedAt(), modern);
  const home = find('#home');
  mouseTap(home);
  fingerTap(home);
  click(home, 0);
  const text = find('#home .home-summary');
  mouseTap(text);
  fingerTap(text);
  expect(page.answers()).toEqual([]);
});

test('a button outside the pane handling the event submits nothing', async () => {
  const page = await mount(savedAt(), modern);
  // A button around the pane, as no page has: the pane is the boundary.
  const home = find('#home');
  const around = document.createElement('button');
  around.dataset.id = 'menu.status';
  home.replaceWith(around);
  around.append(home);
  const text = find('#home .home-summary');
  mouseTap(text);
  fingerTap(text);
  click(text, 0);
  expect(page.answers()).toEqual([]);
});

test('a disabled button or a typed answer is not tapped', async () => {
  const page = await mount(savedAt(), modern);
  const status = find('#home button[data-id="menu.status"]');
  status.setAttribute('disabled', '');
  mouseTap(status);
  fingerTap(status);
  status.removeAttribute('disabled');
  status.dataset.kind = 'text';
  mouseTap(status);
  fingerTap(status);
  expect(page.answers()).toEqual([]);
});

test('the Classic context bar takes taps and keyboard activation', async () => {
  const page = await mount(savedAt(), {
    presentation: 'classic',
    touch: 'on'
  });
  const bar = find('#context-bar');
  expect(bar.hidden).toBe(false);
  const status = find('#context-bar button[data-id="menu.status"]');
  const inner = document.createElement('span');
  status.append(inner);
  mouseTap(inner);
  click(status, 0);
  fingerTap(status);
  expect(page.answers()).toEqual([
    ['tap', 'menu.status'],
    ['tap', 'menu.status', false],
    ['tap', 'menu.status', 'brief']
  ]);
  mouseTap(bar);
  expect(page.answers()).toHaveLength(3);
});

test("a Modern screen leaves the original's hidden screen unpainted, and it paints once shown (#319)", async () => {
  const page = await mount(savedAt(['l']), modern);
  const renders: Parameters<typeof page.dom.render>[0][] = [];
  const render = page.dom.render;
  page.dom.render = args => {
    renders.push(args);
    render(args);
  };
  const screen = find('#screen') as HTMLCanvasElement;
  const height = Object.getOwnPropertyDescriptor(
    HTMLCanvasElement.prototype,
    'height'
  )!;
  let heightSet = 0;
  Object.defineProperty(screen, 'height', {
    get: () => height.get!.call(screen),
    set: value => {
      heightSet += 1;
      height.set!.call(screen, value);
    }
  });
  putOn.clear();
  page.app.tick(1000);
  const args = renders.at(-1);
  if (!args) {
    throw new Error('not rendered');
  }
  render(args);
  expect(find('#amount-prompt').hidden).toBe(false);
  expect(putOn.get('screen')).toBeUndefined();
  expect(putOn.get('entry-display')).toBeUndefined();
  // Back in Classic mode, the screen paints at once, as rendered last.
  page.dom.applyOptions({ ...defaultOptions, presentation: 'classic' }, false);
  expect(putOn.get('screen')).toBe(1);
  expect(putOn.get('entry-display')).toBe(1);
  expect(screen.height).toBe(args.display.lines.length * 8);
  // Rendered again unchanged, the canvas keeps its size.
  const sets = heightSet;
  render(args);
  render(args);
  expect(putOn.get('screen')).toBe(3);
  expect(heightSet).toBe(sets);
});

test("a screen without a Modern layout paints the original's screen at once (#319)", async () => {
  const page = await mount(savedAt(['l']), modern);
  putOn.clear();
  let last: Parameters<typeof page.dom.render>[0] | undefined;
  const render = page.dom.render;
  page.dom.render = args => {
    last = args;
    render(args);
  };
  page.app.tick(1000);
  if (!last) {
    throw new Error('not rendered');
  }
  expect(putOn.get('screen')).toBeUndefined();
  render({ ...last, modern: undefined });
  expect(putOn.get('screen')).toBe(1);
});

test('Game menu Clubs view shows 2x portraits in Modern mode and none in Classic mode (#331)', async () => {
  const clickMenuButton = (label: string) => {
    const button = [
      ...document.querySelectorAll<HTMLButtonElement>('#game-menu button')
    ].find(b => b.textContent === label);
    if (!button) {
      throw new Error(`No menu button: ${label}`);
    }
    button.click();
  };

  // Modern mode: Portraits appear with each club's Home kit and GK colour.
  const modernPage = await mount(savedAt(), modern);
  modernPage.app.openMenu();
  clickMenuButton('Clubs');

  const game = modernPage.app.journal.session.view.game!;
  const modernList = find('#game-menu ul.menu-list');
  expect(modernList.classList.contains('menu-list-portraits')).toBe(true);
  const items = modernList.querySelectorAll('li');
  expect(items.length).toBeGreaterThan(0);

  const managedClub = game.clubs[game.club - 1]!;
  const managedHome = inkColours[clubHomeKitInk(managedClub, game.colour)!]!;
  const firstBadge = items[0]!.querySelector<HTMLElement>(
    '.portrait.portrait-2x'
  )!;
  expect(firstBadge.dataset.expression).toBe('neutral');
  const firstImg =
    firstBadge.querySelector<HTMLImageElement>('img.portrait-img')!;
  expect(firstImg.width).toBe(28);
  expect(firstImg.height).toBe(30);
  // First row is always the goalkeeper.
  expect(items[0]!.textContent).toContain('Goalkeeper');
  expect(firstImg.src).toBe(
    portraitDataUrl({
      expression: 'neutral',
      label: items[0]!.textContent!.split(',')[0]!.trim(),
      shirt: keeperColourFor(managedHome)
    })
  );

  // Switch to Club 1 and verify portraits use Club 1's Home kit and GK colour.
  const select = find('#game-menu select') as HTMLSelectElement;
  select.value = '1';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  const clubOne = game.clubs[0]!;
  const clubOneHome = inkColours[clubHomeKitInk(clubOne)!]!;
  const clubOneItems = document.querySelectorAll('#game-menu ul.menu-list li');
  expect(clubOneItems.length).toBe(clubOne.squad!.length);
  const clubOneGkImg =
    clubOneItems[0]!.querySelector<HTMLImageElement>('img.portrait-img')!;
  expect(clubOneGkImg.src).toBe(
    portraitDataUrl({
      expression: 'neutral',
      label: clubOneItems[0]!.textContent!.split(',')[0]!.trim(),
      shirt: keeperColourFor(clubOneHome)
    })
  );
  const clubOneOutfield = [...clubOneItems].find(
    li => !li.textContent!.includes('Goalkeeper')
  )!;
  expect(
    clubOneOutfield.querySelector<HTMLImageElement>('img.portrait-img')!.src
  ).toBe(
    portraitDataUrl({
      expression: 'neutral',
      label: clubOneOutfield.textContent!.split(',')[0]!.trim(),
      shirt: clubOneHome
    })
  );

  // Classic mode: Clubs list stays plain text without portraits.
  const classicPage = await mount(savedAt(), {
    ...defaultOptions,
    presentation: 'classic',
    sound: false
  });
  classicPage.app.openMenu();
  clickMenuButton('Clubs');
  const classicList = find('#game-menu ul.menu-list');
  expect(classicList.classList.contains('menu-list-portraits')).toBe(false);
  expect(classicList.querySelectorAll('.portrait')).toHaveLength(0);
});
