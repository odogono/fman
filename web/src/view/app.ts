import type { SoundEvent } from '../sim/beeper';
import {
  createJournal,
  openSave,
  type Hold,
  type Journal
} from '../sim/journal';
import type { Game } from '../sim/management';
import {
  offeredAnswers,
  printAccepted,
  type OfferedAnswer
} from '../sim/offers';
import { clubSquads, squadStrength } from '../sim/ruleset';
import type { Effect, View } from '../sim/session';
import { categorySums } from '../sim/squad-strength';
import { positions } from '../sim/squads';
import {
  changeAmount,
  startAmount,
  type AmountAction,
  type AmountEntry
} from './amount-entry';
import {
  createClipPlayer,
  screenKey,
  type ClipShot,
  type ClipState
} from './clip-player';
import { barFor, tickerBar, type BarButton } from './context-bar';
import { createFrameSampler } from './frame-sampler';
import {
  controlForKey,
  takesKeys,
  type HighlightsControl
} from './highlights-controls';
import { homeFor, type Home } from './home';
import { modernScreenFor, type ModernScreen } from './modern-screen';
import { clubHomeKitInk, portraitShirt, type PortraitState } from './portrait';
import {
  isRules,
  rulesChoices,
  rulesName,
  rulesOf,
  rulesetFor,
  type Rules
} from './rules';
import { makeScreen } from './screen';
import { screenTitle } from './screen-title';
import { slotCount, type AppStorage, type Options } from './storage';

export type Display = ReturnType<typeof makeScreen>;

/** Portrait metadata for one item in a menu list (#331). */
export type MenuPortrait = Readonly<{
  label: string;
  place?: number;
  portrait: PortraitState;
}>;

/** One control in the game menu, as the page shows it. */
export type MenuControl =
  | { action: () => void; disabled: boolean; kind: 'button'; label: string }
  | {
      change: (checked: boolean) => void;
      checked: boolean;
      kind: 'toggle';
      label: string;
    }
  | {
      change: (value: string) => void;
      choices: readonly (readonly [value: string, text: string])[];
      kind: 'select';
      label: string;
      value: string;
    }
  /** Lines to read, such as a club's squad. */
  | {
      items: readonly string[];
      kind: 'list';
      label: string;
      portraits?: readonly MenuPortrait[];
    }
  /** One of a few choices, each with a line saying what it means. */
  | {
      change: (value: string) => void;
      choices: readonly {
        description: string;
        text: string;
        value: string;
      }[];
      kind: 'choice';
      label: string;
      value: string;
    };
export type Menu = {
  controls: readonly MenuControl[];
  /** A line under the title about the game in play, such as its rules. */
  detail?: string;
  status: string;
  title: string;
};

/** The page: it paints what the app gives it and reports what the player does. */
export type Dom = {
  /**
   * `touch`: the context bar shows, so the screen fits the page width.
   * `options.presentation` picks Classic or Modern mode's page.
   */
  applyOptions: (options: Options, touch: boolean) => void;
  /** Opens the file picker; a chosen file arrives through `importSave`. */
  chooseFile: () => void;
  /**
   * The browser can't paint the clips, having no WebGL (ADR 0018), so the
   * highlights show the ticker.
   */
  readonly clipsUnpainted: boolean;
  closeMenu: () => void;
  /** The page has a touchscreen, as on a phone or tablet. */
  readonly coarsePointer: boolean;
  focusInput: () => void;
  readonly hidden: boolean;
  notice: (text: string) => void;
  openMenu: () => void;
  /**
   * Paints a frame of Modern mode's sprite highlights (#144) on their
   * pitch, at every animation frame while they show.
   */
  /** Paints a clip's frame, and its progress bar where one shows. */
  paintClip: (clip: ClipShot, bar?: ClipState['bar']) => void;
  /** The browser asks for less motion, so the highlights show the ticker. */
  readonly reducedMotion: boolean;
  render: (screen: {
    /** The amount being entered on an amount prompt, while the bar shows. */
    amount: AmountEntry | undefined;
    /** The context bar's buttons, or `undefined` when the bar is hidden. */
    bar: readonly BarButton[] | undefined;
    clearInput: boolean;
    display: Display;
    focus: boolean;
    /**
     * Modern mode's Home screen while a game is in play: the Modern screen
     * itself on the menu, and beside the other screens on a wide window,
     * except the highlights.
     */
    home: Home | undefined;
    /**
     * The Modern screen on show, or `undefined` in Classic mode and on
     * screens Modern mode has no design for.
     */
    modern: ModernScreen | undefined;
    /** The name of the screen on show, for the title above it. */
    title: string;
    /**
     * The command line takes typing: always in Classic mode, and in Modern
     * mode only where a name is asked for.
     */
    typing: boolean;
    view: View;
  }) => void;
  showMenu: (menu: Menu) => void;
};

export type Beeper = {
  click: () => void;
  muted: boolean;
  reset: () => void;
  restart: () => void;
  sync: (events: readonly SoundEvent[], nowT: number) => void;
  unlock: () => Promise<void> | undefined;
};

export type Adapters = {
  beeper: Beeper;
  clock: {
    /** Milliseconds on the page's monotonic timeline. */
    now: () => number;
    /** The current date as an ISO string, for slot timestamps. */
    today: () => string;
  };
  dom: Dom;
  /** Offers `data` as a file download; throws when the browser refuses. */
  download: (name: string, data: string) => void;
  print: () => void;
  storage: AppStorage;
  /**
   * Runs `write` once the browser is idle, off the animation frame;
   * returns a function that cancels it if it hasn't run.
   */
  whenIdle: (write: () => void) => () => void;
};

export type KeyDown = {
  code: string;
  /**
   * A control that takes Enter and Space itself has focus, such as the
   * moments drawer's button or Skip all: the browser clicks it, and the key
   * presses nothing else.
   */
  controlFocused?: boolean;
  /** The command line has focus. */
  inputFocused: boolean;
  key: string;
  modified: boolean;
  repeat: boolean;
};

const saveFileName = 'football.fman.json';
const editingKeys = [
  'Enter',
  'Backspace',
  'Delete',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End'
];

/** A physical key on Modern mode's exact amount keypad. */
const amountKey = (key: string): AmountAction | undefined =>
  /^\d$/.test(key)
    ? { digit: Number(key), type: 'digit' }
    : key === 'Backspace'
      ? { type: 'back' }
      : key === 'Enter'
        ? { type: 'done' }
        : undefined;

/** Modern mode's labels: the original's keys can't be typed there. */
const withoutKeys = (buttons: readonly BarButton[]) =>
  buttons.map(button => ({
    ...button,
    label: button.label.replace(/ \([^)]*\)$/, '')
  }));

type MenuView = 'main' | 'save' | 'load' | 'options' | 'new-game' | 'clubs';

const button = (
  label: string,
  action: () => void,
  disabled = false
): MenuControl => ({ action, disabled, kind: 'button', label });

/**
 * The web app around one journal: autosave, the game menu and its save
 * slots, save files, options, sound sync and the player's input.
 */
const positionNames = {
  DF: 'Defender',
  FW: 'Attacker',
  GK: 'Goalkeeper',
  MF: 'Midfielder'
} as const;

/**
 * A club's squad as the clubs page lists it, goalkeeper first. The managed
 * club's squad is the owned players in its places.
 */
const squadEntries = (game: Game, slot: number) => {
  const own = slot === game.club;
  const squad = own
    ? game.players.filter(p => p.status > 0)
    : (game.clubs[slot - 1]!.squad ?? []);
  const clubKitInk = clubHomeKitInk(
    game.clubs[slot - 1],
    own ? game.colour : undefined
  );
  const skill = squadStrength(game.ruleset);
  return [...squad]
    .sort(
      (a, b) => positions.indexOf(a.position!) - positions.indexOf(b.position!)
    )
    .map((p, index) => ({
      label: p.name.trim(),
      place: 'id' in p ? p.id : index + 1,
      portrait: {
        expression: 'neutral' as const,
        shirt: portraitShirt({ clubKitInk, position: p.position })
      },
      text: `${p.name}, ${positionNames[p.position!]}${skill ? `, skill ${p.skill}` : ''}`
    }));
};

/**
 * What the clubs page says above a squad: under squad strength (#119),
 * another club's defence, midfield and attack; otherwise that skill is
 * hidden.
 */
const squadDetail = (game: Game, slot: number) => {
  if (!squadStrength(game.ruleset)) {
    return 'Names and positions, without skill.';
  }
  const squad = game.clubs[slot - 1]!.squad;
  if (slot === game.club || !squad) {
    return 'Names, positions and skill.';
  }
  const [defence, midfield, attack] = categorySums(squad);
  return `Squad strength: defence ${defence}, midfield ${midfield}, attack ${attack}.`;
};

export const createApp = ({
  beeper,
  clock,
  dom,
  download,
  print,
  storage,
  whenIdle
}: Adapters) => {
  let options = storage.readOptions();
  /** A fresh game at the title, under the rules last chosen (Enhanced at first). */
  const newJournal = (rules: Rules = options.rules) =>
    createJournal({ kind: 'title', ruleset: rulesetFor(rules) });
  let journal: Journal;
  let storageWorks = true;
  {
    const saved = storage.readAutosave();
    try {
      journal = saved ? openSave(saved) : newJournal();
    } catch {
      journal = newJournal();
      dom.notice(
        'Could not resume the previous session; a new game has started.'
      );
    }
  }
  let lastPersist = 0;
  /** Cancels the periodic autosave waiting for the browser to be idle. */
  let cancelPersist: (() => void) | undefined;
  let sampleFrames = createFrameSampler(clock.now());
  let menuOpen = false;
  let menuView: MenuView = 'main';
  /** The club whose squad the clubs page shows, by slot. */
  let shownClub = 1;
  let pendingSlot = 0;
  /** The rules picked in the New game step, until it starts a game. */
  let chosenRules = options.rules;
  /** The held keypress is a finger's, so its lift releases it. */
  let touchHeld = false;
  /** The amount being entered; it starts afresh each time its prompt does. */
  let amountEntry: AmountEntry | undefined;
  const amountFor = (answers: readonly OfferedAnswer[]) => {
    const offered = answers.find(a => a.kind === 'amount');
    if (offered?.kind !== 'amount') {
      amountEntry = undefined;
    } else if (amountEntry?.id !== offered.id) {
      amountEntry = startAmount(offered);
    }
    return amountEntry;
  };

  const modern = () => options.presentation === 'modern';
  /** Modern mode always shows the bar on the screens it has no design for. */
  const barShown = () =>
    modern() ||
    options.touch === 'on' ||
    (options.touch === 'auto' && dom.coarsePointer);
  /** The Modern screen on show, if Modern mode has a design for it. */
  const modernScreen = (): ModernScreen | undefined => {
    if (!modern()) {
      return undefined;
    }
    const view = journal.session.view;
    return modernScreenFor(view, {
      amount: amountFor(offeredAnswers(view)),
      clips: clipState()
    });
  };
  /** Modern mode takes typing only where a name is asked for. */
  const typingTaken = () =>
    !modern() ||
    offeredAnswers(journal.session.view).some(a => a.kind === 'text');
  /** Modern mode's sprite highlights (#144), and their moments drawer (#145). */
  const clips = createClipPlayer();
  /**
   * At kick-off, before the first frame plays, Modern mode works out every
   * clip and hands the sim their lengths (ADR 0013), unless the browser
   * asks for less motion or can't paint them.
   */
  const holdClips = () => {
    if (!modern() || dom.reducedMotion || dom.clipsUnpainted) {
      return;
    }
    const lengths = clips.kickOff(journal.session.view);
    if (lengths) {
      journal.holdClips(lengths);
    }
  };
  /** Where the clips have got, if the match on show plays as clips. */
  const clipState = () =>
    modern() ? clips.state(journal.session.view) : undefined;
  let clipKey = '';
  /** Paints the clip's frame, and the screen when the clips reach a moment. */
  const paintClips = () => {
    const state = clipState();
    const key = screenKey(state);
    if (key !== clipKey) {
      clipKey = key;
      render(false);
      return;
    }
    if (state) {
      dom.paintClip(state.shot, state.bar);
    }
  };
  /** Opens or closes the moments drawer; it presses no key. */
  const showDrawer = (open: boolean) => {
    if (menuOpen) {
      return;
    }
    advanceTo(clock.now());
    clips.showDrawer(journal.session.view, open);
    render(false);
  };

  /** The moment-highlights ticker (#108) is still showing its moments. */
  const tickerRunning = () => {
    const view = journal.session.view;
    return (
      view.screen === 'highlights' &&
      view.highlights.kind === 'moments' &&
      !view.highlights.timeline.done
    );
  };
  const persist = () => {
    cancelPersist?.();
    cancelPersist = undefined;
    lastPersist = clock.now();
    storageWorks = storage.writeAutosave(journal.snapshot());
  };
  /**
   * While time runs, the autosave is also written each second, when the
   * browser is idle rather than in the animation frame (ADR 0004). The
   * snapshot is taken when it is written, so it is never stale.
   */
  const persistLater = () => {
    cancelPersist ??= whenIdle(() => {
      cancelPersist = undefined;
      persist();
    });
  };
  const applyOptions = () => {
    beeper.muted = !options.sound;
    // Only Classic mode sounds the prompt beep (ADR 0015).
    journal.promptBeeps(!modern());
    dom.applyOptions(options, barShown());
  };
  const setOptions = (next: Options) => {
    options = next;
    storage.writeOptions(options);
    applyOptions();
  };
  applyOptions();

  const render = (clearInput = true) => {
    const view = journal.session.view;
    const screen = modernScreen();
    // Beside the Home screen, two panes show Status while the menu waits.
    const display =
      screen?.kind === 'home' && view.screen === 'menu'
        ? { ...makeScreen({ ...view, screen: 'status' }), prompt: '' }
        : makeScreen(view);
    if (view.screen === 'cleared') {
      dom.notice('Game cleared. Open the menu to start a new game.');
    }
    if (
      view.printFault ||
      (view.screen === 'names' && view.nameEditor.phase === 'fault')
    ) {
      dom.notice('Printing stopped. Open the menu to start a new game.');
    }
    const answers = offeredAnswers(view);
    const highlights = screen?.kind === 'highlights';
    const bar = barShown() && !screen;
    const ticking = tickerRunning() && !highlights;
    const buttons = ticking ? tickerBar : bar ? barFor(answers) : undefined;
    dom.render({
      amount: bar ? amountFor(answers) : undefined,
      bar: buttons && modern() ? withoutKeys(buttons) : buttons,
      clearInput,
      display,
      focus: !display.paused && !menuOpen && !barShown(),
      home:
        // The highlights stand alone, without the Home pane beside them.
        modern() && view.game && !highlights
          ? homeFor({ ...view, game: view.game })
          : undefined,
      modern: screen,
      title: screenTitle(view),
      typing: typingTaken(),
      view
    });
    const state = clipState();
    clipKey = screenKey(state);
    if (state) {
      dom.paintClip(state.shot, state.bar);
    }
  };
  const syncSound = () => {
    if (!menuOpen && !dom.hidden) {
      beeper.sync(journal.session.sounds, journal.session.soundTimeT);
    }
  };
  const advanceTo = (now: number) => {
    const session = journal.session;
    const elapsed = sampleFrames(now);
    // A paused or rewound playhead holds the match, as the menu does
    // (ADR 0016): the frames go to the playhead, never the sim.
    if (modern() && clips.holding(session.view)) {
      clips.advance(session.view, elapsed);
      paintClips();
      return;
    }
    const before = session.view;
    holdClips();
    const repaint = journal.advance(elapsed);
    syncSound();
    const { paused, printFault, screen } = session.view;
    const changed = before.screen !== screen;
    // Waiting at a prompt adds nothing worth a write: the next input
    // carries the idle frames, and hiding the page saves them.
    if (changed || (before.paused && !paused)) {
      persist();
    } else if (
      // A print fault holds the game on a screen where time stands still.
      paused &&
      !printFault &&
      elapsed > 0 &&
      now - lastPersist >= 1000
    ) {
      persistLater();
    }
    if (repaint) {
      render(changed);
    } else {
      paintClips();
    }
  };

  const describe = () => {
    const { game, screen } = journal.session.view;
    if (game) {
      const club = game.clubs[game.club - 1]?.name.trim() ?? '';
      return `${game.manager}, ${club}, season ${game.seasons + 1}`;
    }
    return screen === 'cleared' ? 'Cleared program' : 'New game setup';
  };
  const closeMenu = () => {
    dom.closeMenu();
    menuClosed();
  };
  const menuClosed = () => {
    if (!menuOpen) {
      return;
    }
    menuOpen = false;
    // Exclude the host-menu interval, retaining the current fractional phase.
    sampleFrames(clock.now(), false);
    render();
    syncSound();
  };
  const replaceJournal = (next: Journal, message: string) => {
    journal = next;
    journal.promptBeeps(!modern());
    // Saves contain whole frames; a replacement starts a new browser phase.
    sampleFrames = createFrameSampler(clock.now());
    beeper.reset();
    persist();
    dom.notice(message);
    closeMenu();
  };
  /** Whether the game in play has a squad for every club (#113). */
  const squadsShown = () => {
    const { game } = journal.session.view;
    return game !== undefined && clubSquads(game.ruleset);
  };
  const showMenu = (view: MenuView, status = '') => {
    menuView = view;
    let title: string;
    let detail: string | undefined;
    const controls: MenuControl[] = [];
    switch (view) {
      case 'main':
        title = 'Game menu';
        detail = `Rules: ${rulesName(rulesOf(journal.session.ruleset))}`;
        controls.push(
          button('Resume', closeMenu),
          button(
            'Print screen',
            printScreen,
            // Modern mode's own screens are not the Spectrum's to copy.
            !printAccepted(journal.session.view) || Boolean(modernScreen())
          ),
          button('Save', () => showMenu('save'), !storageWorks),
          button('Load', () => showMenu('load')),
          button('New game', () => {
            chosenRules = options.rules;
            showMenu('new-game');
          }),
          ...(squadsShown()
            ? [
                button('Clubs', () => {
                  shownClub = journal.session.view.game!.club;
                  showMenu('clubs');
                })
              ]
            : []),
          button('Export save file', exportSave),
          button('Import save file', dom.chooseFile),
          button('Options', () => showMenu('options'))
        );
        if (!storageWorks) {
          status ||=
            'This browser is not storing progress. Export a save file to keep it.';
        }
        break;
      case 'save':
      case 'load':
        title = view === 'save' ? 'Save game' : 'Load game';
        for (let slot = 1; slot <= slotCount; slot++) {
          const entry = storage.readSlot(slot);
          const label = entry
            ? `${slot}. ${entry.label}, ${rulesName(entry.rules ?? 'original')} rules (${new Date(entry.savedAt).toLocaleString()})`
            : `${slot}. Empty`;
          controls.push(
            button(
              pendingSlot === slot ? `Overwrite ${label}?` : label,
              () => (view === 'save' ? saveTo(slot) : loadFrom(slot)),
              view === 'load' && !entry
            )
          );
        }
        controls.push(button('Back', () => showMenu('main')));
        break;
      case 'new-game':
        title = 'Start a new game?';
        status = 'Progress not saved to a slot will be lost.';
        controls.push(
          {
            change: value => {
              if (isRules(value)) {
                chosenRules = value;
              }
            },
            choices: rulesChoices.map(choice => ({
              description: choice.description,
              text: choice.name,
              value: choice.rules
            })),
            kind: 'choice',
            label: 'Rules',
            value: chosenRules
          },
          button('Start new game', () => {
            setOptions({ ...options, rules: chosenRules });
            replaceJournal(
              newJournal(chosenRules),
              `New game started with ${rulesName(chosenRules)} rules.`
            );
          }),
          button('Back', () => showMenu('main'))
        );
        break;
      case 'clubs': {
        title = 'Clubs';
        const game = journal.session.view.game!;
        const entries = squadEntries(game, shownClub);
        detail = squadDetail(game, shownClub);
        controls.push(
          {
            change: value => {
              shownClub = Number(value);
              showMenu('clubs');
            },
            choices: game.clubs.map((club, i) => [
              String(i + 1),
              `${club.name.trim()} (Division ${Math.floor(i / 16) + 1})`
            ]),
            kind: 'select',
            label: 'Club',
            value: String(shownClub)
          },
          {
            items: entries.map(entry => entry.text),
            kind: 'list',
            label: 'Squad',
            ...(options.presentation === 'modern'
              ? {
                  portraits: entries.map(({ label, place, portrait }) => ({
                    label,
                    place,
                    portrait
                  }))
                }
              : {})
          },
          button('Back', () => showMenu('main'))
        );
        break;
      }
      case 'options':
        title = 'Options';
        controls.push(
          {
            change: sound => setOptions({ ...options, sound }),
            checked: options.sound,
            kind: 'toggle',
            label: 'Sound'
          },
          {
            change: value =>
              setOptions({
                ...options,
                scale: value === 'auto' ? 'auto' : (Number(value) as 1 | 2 | 3)
              }),
            choices: [
              ['auto', 'Fit window'],
              ['1', '1×'],
              ['2', '2×'],
              ['3', '3×']
            ],
            kind: 'select',
            label: 'Display size',
            value: String(options.scale)
          },
          {
            change: value => {
              setOptions({
                ...options,
                presentation: value === 'modern' ? 'modern' : 'classic'
              });
              // Behind the menu, the screens change over at once: Classic
              // mode's menu takes the place of Modern Home's Status (#319).
              render(false);
            },
            choices: [
              ['classic', 'Classic'],
              ['modern', 'Modern']
            ],
            kind: 'select',
            label: 'Presentation',
            value: options.presentation
          },
          {
            change: value =>
              setOptions({ ...options, touch: value as Options['touch'] }),
            choices: [
              ['auto', 'Auto'],
              ['on', 'On'],
              ['off', 'Off']
            ],
            kind: 'select',
            label: 'Touch controls',
            value: options.touch
          },
          button('Back', () => showMenu('main'))
        );
        break;
    }
    dom.showMenu({
      controls,
      ...(detail === undefined ? {} : { detail }),
      status,
      title
    });
  };
  const saveTo = (slot: number) => {
    if (storage.readSlot(slot) && pendingSlot !== slot) {
      pendingSlot = slot;
      showMenu('save');
      return;
    }
    pendingSlot = 0;
    const saved = storage.writeSlot(slot, {
      data: journal.snapshot(),
      label: describe(),
      rules: rulesOf(journal.session.ruleset),
      savedAt: clock.today()
    });
    showMenu(
      'save',
      saved ? `Saved to slot ${slot}.` : 'Could not save to this browser.'
    );
  };
  const loadFrom = (slot: number) => {
    const entry = storage.readSlot(slot);
    try {
      replaceJournal(openSave(entry!.data), `Loaded slot ${slot}.`);
    } catch {
      showMenu(
        'load',
        'Could not load this saved game. The current game is unchanged.'
      );
    }
  };
  const exportSave = () => {
    let status: string;
    try {
      download(saveFileName, journal.snapshot());
      status = 'Save file download requested.';
    } catch {
      status = 'Could not download the save file.';
    }
    showMenu('main', status);
  };
  /** The original's `h`, sent from the menu once play resumes. */
  const printScreen = () => {
    closeMenu();
    answer(() => journal.submit('h', 'brief'));
  };
  /** KEEP downloads the save; only then does the original ask whether to play on. */
  const keep = (data: string) => {
    try {
      download(saveFileName, data);
    } catch {
      dom.notice('Could not download the web save. Try keep again.');
      return;
    }
    journal.saved();
    persist();
    dom.notice('Web save download requested.');
  };
  const persistCurrent = () => {
    if (!menuOpen) {
      advanceTo(clock.now());
    }
    persist();
  };
  const openMenu = () => {
    if (menuOpen) {
      return;
    }
    advanceTo(clock.now());
    pendingSlot = 0;
    showMenu('main');
    beeper.reset();
    dom.openMenu();
    menuOpen = true;
  };
  const unlockSound = () => {
    void beeper.unlock()?.then(syncSound);
  };
  /**
   * Skip on the ticker (#108): ends its remaining pauses at once. It presses
   * no key, which would also end the final hold.
   */
  const skip = () => {
    if (menuOpen) {
      return;
    }
    advanceTo(clock.now());
    if (!tickerRunning()) {
      return;
    }
    clips.skip(journal.session.view);
    journal.skipPause();
    render();
    persist();
  };
  /**
   * The playhead's controls (ADR 0016). Play/pause and rewind press no key;
   * Next presses one briefly only to end the clip the match is on.
   */
  const playhead = (control: 'next' | 'play' | 'rewind') => {
    if (menuOpen) {
      return;
    }
    advanceTo(clock.now());
    const view = journal.session.view;
    if (control === 'play') {
      clips.playPause(view);
    } else if (control === 'rewind') {
      clips.rewind(view);
    } else if (clips.next(view) && view.paused) {
      journal.press('Enter', 'brief');
      persist();
    }
    render(false);
  };
  /** The controls of the Modern highlights on show; none elsewhere. */
  const highlightsControls = (): readonly HighlightsControl[] => {
    const screen = modernScreen();
    return screen?.kind === 'highlights' ? screen.highlights.controls : [];
  };
  /** Presses one of the highlights' controls. */
  const act = (control: HighlightsControl) => {
    const { action } = control;
    switch (action.kind) {
      case 'continue':
        endHold();
        return;
      case 'drawer':
        showDrawer(action.open);
        return;
      case 'next':
      case 'play':
      case 'rewind':
        playhead(action.kind);
        return;
      case 'skip':
        skip();
        return;
      case 'tab':
        // A tab beside the pitch (#256) presses no key.
        if (!menuOpen) {
          clips.showTab(journal.session.view, action.tab);
          render(false);
        }
        return;
    }
  };
  /** Under clips, until Skip all, the playhead takes the keys. */
  const playheadKey = (event: KeyDown) => {
    const controls = highlightsControls();
    if (!takesKeys(controls) || event.modified) {
      return undefined;
    }
    if (event.repeat) {
      return true;
    }
    const control = controlForKey(controls, event.key);
    if (!control) {
      // Every other key does nothing during clips.
      return false;
    }
    act(control);
    return true;
  };
  /** Continue after the last clip: a brief keypress ends the final hold. */
  const endHold = () => {
    if (menuOpen) {
      return;
    }
    // Continue while the last clip is watched again ends the hold too.
    clips.release();
    advanceTo(clock.now());
    if (!journal.session.view.paused) {
      return;
    }
    journal.press('Enter', 'brief');
    render();
    persist();
  };
  /** Submits at the current moment, unless input waits; then shows the result. */
  const answer = (send: () => Effect | undefined) => {
    void beeper.unlock();
    if (menuOpen) {
      return;
    }
    advanceTo(clock.now());
    if (journal.session.view.paused) {
      return;
    }
    beeper.restart();
    const effect = send();
    holdClips();
    persist();
    dom.notice('');
    if (effect?.type === 'copy') {
      render();
      print();
      if (!barShown()) {
        dom.focusInput();
      }
      return;
    }
    if (effect?.type === 'save') {
      keep(effect.data);
    }
    if (effect?.type === 'unavailable') {
      dom.notice(`${effect.feature} is not available in this build.`);
    }
    render();
    syncSound();
  };
  const release = () => {
    if (!menuOpen) {
      advanceTo(clock.now());
    }
    journal.release();
    persist();
  };
  /** A key-up can no longer arrive, so a held keypress lifts by itself. */
  const letGo = () => {
    touchHeld = false;
    journal.letGo();
  };

  /** A change to the amount being entered; it presses no key. */
  const amount = (action: AmountAction) => {
    if (amountEntry && !menuOpen) {
      amountEntry = changeAmount(amountEntry, action);
      render(false);
    }
  };

  render();
  return {
    /** Shows the page's current journal, for tests and tools. */
    get journal() {
      return journal;
    },
    /** A key went down; returns whether to stop the browser's default. */
    keyDown: (event: KeyDown) => {
      if (event.key === 'Escape') {
        if (menuOpen) {
          return false;
        }
        openMenu();
        return true;
      }
      if (menuOpen) {
        return false;
      }
      if (
        event.controlFocused &&
        (event.key === 'Enter' || event.key === ' ')
      ) {
        return false;
      }
      unlockSound();
      advanceTo(clock.now());
      const taken = modern() ? playheadKey(event) : undefined;
      if (taken !== undefined) {
        return taken;
      }
      if (modern() && amountEntry?.typing !== undefined && !event.modified) {
        const action = amountKey(event.key);
        if (action) {
          amount(action);
          return true;
        }
      }
      if (
        !modern() &&
        event.code === 'KeyS' &&
        !event.modified &&
        !event.repeat &&
        tickerRunning()
      ) {
        skip();
        return true;
      }
      if (
        !journal.session.view.paused &&
        event.inputFocused &&
        editingKeys.includes(event.key)
      ) {
        beeper.click();
      }
      let prevent = false;
      if (!event.repeat && !event.modified) {
        touchHeld = false;
        journal.press(event.code, 'held');
        if (journal.session.view.paused) {
          prevent = true;
          render();
        }
        persist();
      }
      return prevent;
    },
    keyUp: release,
    /** A save file was chosen; `read` gives its text. */
    importSave: async (read: () => Promise<string>) => {
      try {
        replaceJournal(openSave(await read()), 'Save file loaded.');
      } catch {
        showMenu(
          'main',
          'Could not load this save file. The current game is unchanged.'
        );
      }
    },
    /** The menu's Escape: inner pages go back to the main page. */
    menuCancel: () => {
      if (menuView === 'main') {
        return false;
      }
      pendingSlot = 0;
      showMenu('main');
      return true;
    },
    menuClosed,
    openMenu,
    /** The page is about to go away. */
    pageHide: persistCurrent,
    pointerDown: unlockSound,
    /** A finger lifted or its touch was cancelled. */
    pointerUp: () => {
      if (touchHeld) {
        touchHeld = false;
        release();
      }
    },
    /**
     * A finger went down on the screen. During a timed pause it is a
     * keypress until it lifts (ADR 0006); otherwise it does nothing, as on
     * the clips' pitch, where the playhead's controls take its place
     * (ADR 0016).
     */
    pressScreen: () => {
      unlockSound();
      if (menuOpen || clipState()) {
        return;
      }
      advanceTo(clock.now());
      if (!journal.session.view.paused) {
        return;
      }
      touchHeld = true;
      journal.press('Space', 'held');
      render();
      persist();
    },
    /**
     * The command line's answer: typed, or sent from a soft keyboard. Modern
     * mode takes one only where a name is asked for.
     */
    amount,
    submit: (text: string) => {
      if (typingTaken()) {
        answer(() => journal.submit(text, 'brief'));
      }
    },
    /**
     * A context bar button. A mouse presses Enter and holds it until it
     * lifts; a finger, whose tap is only known once it has lifted, presses
     * it briefly; a keyboard activation (`false`) already holds its own
     * key. An amount's button submits the amount entered, closing the
     * keypad first.
     */
    tap: (id: string, enter: Hold | false = 'held') => {
      const control = highlightsControls().find(c => c.id === id);
      if (control) {
        if (control.enabled) {
          act(control);
        }
        return;
      }
      if (id === tickerBar[0]!.answer.id) {
        // Classic mode's Skip, in the context bar.
        skip();
        return;
      }
      answer(() => {
        const answers = offeredAnswers(journal.session.view);
        const offered = answers.find(a => a.id === id);
        const entry = amountFor(answers);
        let text: string;
        if (offered?.kind === 'choice') {
          text = offered.text;
        } else if (offered?.kind === 'amount' && entry) {
          text = String(changeAmount(entry, { type: 'done' }).value);
        } else {
          return;
        }
        if (!enter) {
          return journal.submit(text);
        }
        if (enter === 'held') {
          touchHeld = !journal.session.timingState.keyboard.key;
        }
        return journal.submit(text, enter);
      });
    },
    /** An animation frame at `now`. */
    tick: (now: number) => {
      if (!menuOpen && !dom.hidden) {
        advanceTo(now);
      }
    },
    /** Text went into the command line. */
    typed: (inserted: boolean) => {
      unlockSound();
      if (!journal.session.view.paused && inserted) {
        beeper.click();
      }
    },
    /** The window lost focus, so no key-up will reach it. */
    blurred: () => {
      letGo();
      persist();
    },
    /** The page was hidden or shown again. */
    visibilityChanged: () => {
      if (dom.hidden) {
        letGo();
        persistCurrent();
        beeper.reset();
      } else {
        sampleFrames(clock.now(), false);
        syncSound();
      }
    }
  };
};
export type App = ReturnType<typeof createApp>;
