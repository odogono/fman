import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { GlobalRegistrator } from '@happy-dom/global-registrator';

import { createJournal } from '../sim/journal';
import { offeredAnswers } from '../sim/offers';
import { latestEnhanced } from '../sim/ruleset';
import { createSession, type View } from '../sim/session';
import { viewOn } from '../sim/view-on';
import { submitInput } from '../test/input';
import { startAmount } from './amount-entry';
import { inkColours, keeperColourFor } from './clip-match';
import { amountPromptFor, bidPlayerOf } from './modern-amount';
import { paintAmount } from './modern-amount-paint';
import { namesFor } from './name-screens';
import { paintNames } from './name-screens-paint';
import { pickTeamFor } from './pick-team';
import { paintPickTeam } from './pick-team-paint';
import {
  clubHomeKitInk,
  freeAgentShirt,
  portraitDataUrl,
  portraitShirt
} from './portrait';
import { saleOfferFor } from './sale-offer';
import { paintSaleOffer } from './sale-offer-paint';

beforeAll(() => {
  GlobalRegistrator.register();
});

afterAll(() => {
  GlobalRegistrator.unregister();
});

const enhancedAfter = (...inputs: string[]) => {
  const journal = createJournal({ kind: 'title', ruleset: latestEnhanced });
  journal.advance(137);
  journal.skipPause();
  for (const text of ['alex', '1', '1', ...inputs]) {
    submitInput(journal, text);
  }
  return journal.session;
};

const originalAtSelection = () => {
  const session = createSession(1);
  session.advance(5);
  session.skipPause();
  for (const text of ['alex', '1', '1', '0', '99', '', '1']) {
    submitInput(session, text);
  }
  return session;
};

const atTransferMarket = () => {
  const journal = createJournal({ kind: 'title', ruleset: latestEnhanced });
  journal.advance(137);
  journal.skipPause();
  for (const input of ['alex', '1', '1', '99', '', '99']) {
    submitInput(journal, input);
  }
  journal.advance(1_000_000);
  for (let i = 0; i < 4; i++) {
    submitInput(journal, '');
  }
  return journal.session;
};

describe('Pick team and squad Portraits (#330)', () => {
  test('Enhanced selection renders 2x portraits with club kit, keeper kit, natural-position kit invariance and live expressions', () => {
    const session = enhancedAfter('99', '', '1');
    const base = viewOn(session, 'selection');
    const managedClub = base.game.clubs[base.game.club - 1]!;
    const homeInk = clubHomeKitInk(managedClub, base.game.colour)!;
    const homeShirt = inkColours[homeInk]!;
    const keeperShirt = keeperColourFor(homeShirt);

    // Craft a squad covering every expression and natural-position edge case:
    // - GK playing out of position in Defence (must still wear keeper shirt)
    // - Outfielder playing in Goal (must still wear outfield Home kit)
    // - Tired picked player (energy <= 5)
    // - Injured player (status 3, weeksOut 2)
    // - Healthy reserve under normal morale (neutral)
    const owned = base.game.players.filter(p => p.status > 0);
    const gk = owned.find(p => p.position === 'GK')!;
    const outfield = owned.filter(p => p.position !== 'GK');
    const outInGoal = outfield[0]!;
    const tired = outfield[1]!;
    const injured = outfield[2]!;
    const reserve = outfield[3]!;

    const players = base.game.players.map(p => {
      if (p.id === gk.id) {
        return { ...p, energy: 18, plays: 'DF' as const, status: 2 as const };
      }
      if (p.id === outInGoal.id) {
        return { ...p, energy: 16, plays: 'GK' as const, status: 2 as const };
      }
      if (p.id === tired.id) {
        return { ...p, energy: 5, plays: 'MF' as const, status: 2 as const };
      }
      if (p.id === injured.id) {
        return { ...p, energy: 20, status: 3 as const, weeksOut: 2 };
      }
      if (p.id === reserve.id) {
        return { ...p, energy: 12, status: 1 as const };
      }
      return p;
    });

    const view: View = {
      ...base,
      game: { ...base.game, morale: 10, players }
    };
    const pick = pickTeamFor(view)!;
    const rows = pick.groups.flatMap(g => g.players);
    const byId = (id: number) => rows.find(r => r.number === id)!;

    expect(byId(gk.id).portrait).toEqual({
      expression: 'happy',
      shirt: keeperShirt
    });
    expect(byId(outInGoal.id).portrait).toEqual({
      expression: 'happy',
      shirt: homeShirt
    });
    expect(byId(tired.id).portrait).toEqual({
      expression: 'tired',
      shirt: homeShirt
    });
    expect(byId(injured.id).portrait).toEqual({
      expression: 'injured',
      shirt: homeShirt
    });
    expect(byId(reserve.id).portrait).toEqual({
      expression: 'neutral',
      shirt: homeShirt
    });

    // High morale turns a healthy reserve happy too.
    const highMorale = pickTeamFor({
      ...view,
      game: { ...view.game, morale: 15 }
    })!;
    const reserveHigh = highMorale.groups
      .flatMap(g => g.players)
      .find(r => r.number === reserve.id)!;
    expect(reserveHigh.portrait.expression).toBe('happy');

    // Paint DOM: portrait sits before .pick-tag, header has blank .pick-portrait + data-short.
    const pane = document.createElement('section');
    document.body.append(pane);
    paintPickTeam(pane, pick);

    const headerRow = pane.querySelector('.pick-row.pick-header')!;
    expect(headerRow.children[0]?.className).toBe('pick-portrait');
    expect(headerRow.children[1]?.className).toBe('pick-tag');
    expect(
      headerRow.querySelector<HTMLElement>('.pick-skill')?.dataset.short
    ).toBe('Sk');
    expect(
      headerRow.querySelector<HTMLElement>('.pick-energy')?.dataset.short
    ).toBe('En');

    const renderedRows = [
      ...pane.querySelectorAll<HTMLElement>('.pick-row:not(.pick-header)')
    ];
    expect(renderedRows.length).toBe(rows.length);
    for (const element of renderedRows) {
      expect(element.children[0]?.classList.contains('portrait-2x')).toBe(true);
      expect(element.children[1]?.classList.contains('pick-tag')).toBe(true);
      const img = element.querySelector<HTMLImageElement>('img.portrait-img')!;
      expect(img.src).toStartWith('data:image/svg+xml;utf8,');
      expect(img.width).toBe(28);
      expect(img.height).toBe(30);
    }

    const tiredEl = renderedRows.find(el =>
      el.textContent?.includes(tired.name.trim())
    )!;
    expect(
      tiredEl.querySelector<HTMLElement>('.portrait')?.dataset.expression
    ).toBe('tired');

    pane.remove();
  });

  test('Original rules flat layout falls back to game.colour and renders 2x portraits', () => {
    const session = originalAtSelection();
    const view = viewOn(session, 'selection');
    const expectedShirt = inkColours[view.game.colour!]!;
    const pick = pickTeamFor(view)!;
    expect(pick.arranging).toBeUndefined();

    const rows = pick.groups.flatMap(g => g.players);
    expect(rows.every(r => r.portrait.shirt === expectedShirt)).toBe(true);

    const pane = document.createElement('section');
    paintPickTeam(pane, pick);
    const portraits = pane.querySelectorAll('.pick-row .portrait-2x img');
    expect(portraits.length).toBe(rows.length);
  });

  test('sell squad screen renders 2x portraits with club kit and live expressions', () => {
    const session = enhancedAfter('a');
    const view = viewOn(session, 'squad');
    const pick = pickTeamFor(view)!;
    expect(pick.prompt).toBe('squad');

    const homeShirt = portraitShirt({
      clubKitInk: clubHomeKitInk(
        view.game.clubs[view.game.club - 1],
        view.game.colour
      ),
      position: 'DF'
    });
    const rows = pick.groups.flatMap(g => g.players);
    expect(rows.some(r => r.portrait.shirt === homeShirt)).toBe(true);
    expect(rows.some(r => r.tag === 'G')).toBe(true);
    const gkRow = rows.find(r => r.tag === 'G')!;
    expect(gkRow.portrait.shirt).toBe(keeperColourFor(homeShirt));

    const pane = document.createElement('section');
    paintPickTeam(pane, pick);
    expect(pane.querySelectorAll('.pick-row .portrait-2x img').length).toBe(
      rows.length
    );
  });

  test('drag-and-drop ghost cloning preserves the rendered portrait image', () => {
    const session = enhancedAfter('99', '', '1');
    const pane = document.createElement('section');
    document.body.append(pane);
    paintPickTeam(pane, pickTeamFor(session.view)!);

    const row = pane.querySelector<HTMLButtonElement>('button.pick-row')!;
    const originalSrc =
      row.querySelector<HTMLImageElement>('img.portrait-img')!.src;
    const zone = pane.querySelector<HTMLElement>('[data-line="A"]')!;
    document.elementFromPoint = () => zone;

    row.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 0,
        clientX: 10,
        clientY: 10,
        pointerType: 'mouse'
      })
    );
    dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        button: 0,
        clientX: 10,
        clientY: 60,
        pointerType: 'mouse'
      })
    );

    const ghost = document.querySelector<HTMLElement>('.pick-ghost')!;
    expect(ghost).not.toBeNull();
    const ghostImg = ghost.querySelector<HTMLImageElement>('img.portrait-img')!;
    expect(ghostImg).not.toBeNull();
    expect(ghostImg.src).toBe(originalSrc);

    dispatchEvent(
      new PointerEvent('pointercancel', {
        bubbles: true,
        button: 0,
        clientX: 10,
        clientY: 60,
        pointerType: 'mouse'
      })
    );
    pane.remove();
  });
});

describe('Transfer bid and Sale offer Portraits (#330)', () => {
  test('transfer bid renders a 4x neutral-shirt portrait for a Free agent (including GK)', () => {
    const session = atTransferMarket();
    const view = viewOn(session, 'transfer');
    const player = view.game.players[view.playerId - 1]!;
    const offered = offeredAnswers(view).find(a => a.kind === 'amount')!;
    if (offered.kind !== 'amount') {
      throw new Error('Expected amount offer');
    }

    // Force the free agent to be a GK to verify Free agent goalkeepers still wear neutral shirt.
    const gkView: View = {
      ...view,
      game: {
        ...view.game,
        players: view.game.players.map(p =>
          p.id === player.id ? { ...p, position: 'GK' as const } : p
        )
      }
    };
    const prompt = amountPromptFor(gkView, startAmount(offered))!;
    expect(prompt.player!.portrait).toEqual({
      expression: 'neutral',
      shirt: freeAgentShirt
    });

    const pane = document.createElement('section');
    paintAmount(pane, prompt);
    const body = pane.querySelector('.bid-player .bid-body')!;
    expect(body).not.toBeNull();
    const badge = body.querySelector<HTMLElement>('.portrait.portrait-4x')!;
    expect(badge.dataset.expression).toBe('neutral');
    const img = badge.querySelector<HTMLImageElement>('img.portrait-img')!;
    expect(img.width).toBe(56);
    expect(img.height).toBe(60);
    expect(img.src).toBe(
      portraitDataUrl({
        expression: 'neutral',
        label: player.name.trim(),
        place: player.id,
        shirt: freeAgentShirt
      })
    );
  });

  test('bidPlayerOf supports an explicit club kit ink for future Target bids', () => {
    const session = enhancedAfter('a');
    const view = viewOn(session, 'squad');
    const player = view.game.players.find(
      p => p.status > 0 && p.position !== 'GK'
    )!;
    const bid = bidPlayerOf(player, { clubKitInk: 2 });
    expect(bid.portrait).toEqual({
      expression: 'neutral',
      shirt: inkColours[2]!
    });
  });

  test('sale offer renders a 4x portrait with club Home kit (or GK colour) and live-state expression', () => {
    const session = enhancedAfter('a');
    const squadView = viewOn(session, 'squad');
    const seller = squadView.game.players.find(
      p => p.status === 2 && p.position !== 'GK'
    )!;
    const saleSession = enhancedAfter('a', String(seller.id));
    const base = viewOn(saleSession, 'sale');
    const club = base.game.clubs[base.game.club - 1]!;
    const homeShirt = inkColours[clubHomeKitInk(club, base.game.colour)!]!;

    // Make the offered player tired (energy 4) and verify expression carries through to sale offer.
    const tiredSale: View = {
      ...base,
      game: {
        ...base.game,
        morale: 10,
        players: base.game.players.map(p =>
          p.id === seller.id ? { ...p, energy: 4, status: 2 as const } : p
        )
      }
    };
    const offer = saleOfferFor(tiredSale)!;
    expect(offer.player.portrait).toEqual({
      expression: 'tired',
      shirt: homeShirt
    });

    const pane = document.createElement('section');
    paintSaleOffer(pane, offer);
    const badge = pane.querySelector<HTMLElement>(
      '.bid-player .bid-body .portrait.portrait-4x'
    )!;
    expect(badge.dataset.expression).toBe('tired');
    const img = badge.querySelector<HTMLImageElement>('img.portrait-img')!;
    expect(img.width).toBe(56);
    expect(img.height).toBe(60);
    expect(img.src).toBe(
      portraitDataUrl({
        expression: 'tired',
        label: seller.name.trim(),
        place: seller.id,
        shirt: homeShirt
      })
    );

    // Goalkeeper on sale offer wears contrasting goalkeeper shirt.
    const gkSale: View = {
      ...base,
      game: {
        ...base.game,
        morale: 10,
        players: base.game.players.map(p =>
          p.id === seller.id
            ? { ...p, energy: 18, position: 'GK' as const, status: 2 as const }
            : p
        )
      }
    };
    expect(saleOfferFor(gkSale)!.player.portrait).toEqual({
      expression: 'happy',
      shirt: keeperColourFor(homeShirt)
    });
  });
});

describe('Rename players Portraits (#331)', () => {
  test('player rename list renders 2x portraits with Home kit, keeper colour and neutral Free agent shirts, while club list has none', () => {
    const clubList = namesFor(enhancedAfter('change', 'y').view)!;
    if (clubList.kind !== 'list') {
      throw new Error('Expected club list');
    }
    const clubPane = document.createElement('section');
    paintNames(clubPane, clubList);
    expect(clubPane.querySelectorAll('.portrait')).toHaveLength(0);

    // Collect all three pages of players (slots 1–24) to verify squad outfielders,
    // squad goalkeepers and transfer-list Free agents.
    const inputsByPage = [
      ['change', 'n', 'y'],
      ['change', 'n', 'y', ''],
      ['change', 'n', 'y', '', '']
    ];
    let checkedOwnedOutfield = false;
    let checkedOwnedGk = false;
    let checkedFreeAgent = false;

    for (const inputs of inputsByPage) {
      const view = enhancedAfter(...inputs).view;
      if (view.screen !== 'names') {
        throw new Error('Expected names screen');
      }
      const screen = namesFor(view);
      if (screen?.kind !== 'list') {
        throw new Error('Expected player list');
      }
      const club = view.game.clubs[view.game.club - 1]!;
      const homeShirt = inkColours[clubHomeKitInk(club, view.game.colour)!]!;
      const keeperShirt = keeperColourFor(homeShirt);

      const pane = document.createElement('section');
      paintNames(pane, screen);
      const buttons = pane.querySelectorAll<HTMLButtonElement>(
        'button.names-player-choice'
      );
      expect(buttons).toHaveLength(8);

      for (const [i, entry] of screen.entries.entries()) {
        const player = view.game.players[entry.place! - 1]!;
        const expectedShirt =
          player.status === 0
            ? freeAgentShirt
            : player.position === 'GK'
              ? keeperShirt
              : homeShirt;
        expect(entry.portrait).toEqual({
          expression: 'neutral',
          shirt: expectedShirt
        });
        const badge = buttons[i]!.querySelector<HTMLElement>(
          '.portrait.portrait-2x'
        )!;
        expect(badge.dataset.expression).toBe('neutral');
        const img = badge.querySelector<HTMLImageElement>('img.portrait-img')!;
        expect(img.width).toBe(28);
        expect(img.height).toBe(30);
        expect(img.src).toBe(
          portraitDataUrl({
            expression: 'neutral',
            label: entry.name,
            place: entry.place,
            shirt: expectedShirt
          })
        );
        if (player.status === 0) {
          checkedFreeAgent = true;
        } else if (player.position === 'GK') {
          checkedOwnedGk = true;
        } else {
          checkedOwnedOutfield = true;
        }
      }
    }

    expect(checkedOwnedOutfield).toBe(true);
    expect(checkedOwnedGk).toBe(true);
    expect(checkedFreeAgent).toBe(true);
  });

  test('renaming a player updates the live preview portrait and the player list portrait', () => {
    const renameView = enhancedAfter('change', 'n', 'y', '1').view;
    const renameScreen = namesFor(renameView);
    if (renameScreen?.kind !== 'rename') {
      throw new Error('Expected rename screen');
    }
    const beforeName = renameScreen.current.name;
    const newName = beforeName === 'ZEBRA' ? 'ORION' : 'ZEBRA';

    const renamePane = document.createElement('section');
    paintNames(renamePane, renameScreen);
    const previewImg = renamePane.querySelector<HTMLImageElement>(
      '.names-current .portrait.portrait-2x img.portrait-img'
    )!;
    const beforeSrc = previewImg.src;
    expect(beforeSrc).toBe(
      portraitDataUrl({
        expression: 'neutral',
        label: beforeName,
        place: 1,
        shirt: renameScreen.portrait!.shirt
      })
    );

    // Clearing the field keeps the current player's portrait, matching empty-submit behaviour.
    const input =
      renamePane.querySelector<HTMLInputElement>('input[name=name]')!;
    input.value = '   ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(previewImg.src).toBe(beforeSrc);

    // Typing a new name updates the preview portrait live.
    input.value = newName;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const afterSrc = portraitDataUrl({
      expression: 'neutral',
      label: newName,
      place: 1,
      shirt: renameScreen.portrait!.shirt
    });
    expect(previewImg.src).toBe(afterSrc);
    expect(afterSrc).not.toBe(beforeSrc);

    // Submitting the rename and returning to the list shows the updated portrait.
    const listAfter = namesFor(
      enhancedAfter('change', 'n', 'y', '1', newName, 'y').view
    );
    if (listAfter?.kind !== 'list') {
      throw new Error('Expected player list after rename');
    }
    const listPane = document.createElement('section');
    paintNames(listPane, listAfter);
    const firstImg = listPane.querySelector<HTMLImageElement>(
      'button[data-id="names.player.1"] img.portrait-img'
    )!;
    expect(firstImg.src).toBe(afterSrc);
  });
});
