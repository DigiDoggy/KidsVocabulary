import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { resetHttpState } from '../../api/http';
import type { Little } from '../../api/types';
import { App } from '../../App';
import { childTokens, mockApi } from '../../test/mockApi';
import { alphabetFor } from './alphabet';
import {
  countingMax,
  MEMORY_BOARDS,
  memoryBoard,
  pieceGrid,
  picturesFor,
  shadowOptions,
  shadowTask,
  SORT_OBJECTS,
  SORT_ORDER,
  sortTask,
  trayOrder,
} from './youngest';

const child = { id: 7, name: 'Timo', nativeLang: 'en', targetLang: 'de', gender: null, toddler: true };
const home = { child, week: null, month: null };

function little(overrides: Partial<Little> = {}): Little {
  return {
    toddler: true,
    nativeLang: 'en',
    lettersLang: 'en',
    games: ['SORTING', 'COUNTING', 'MEMORY', 'PUZZLE', 'SHADOWS'],
    secondsLeft: 600,
    stickers: [],
    items: [],
    hints: true,
    colourings: [],
    ...overrides,
  };
}

function renderAt(path: string, routes: Record<string, unknown> = {}) {
  const api = mockApi({
    'POST /auth/refresh': childTokens(7),
    'GET /me/home': home,
    'GET /me/little': little(),
    'POST /me/little/rounds': { emoji: '🦊', count: 1, pageComplete: false },
    'POST /me/little/time': { secondsLeft: 585 },
    ...(routes as Record<string, object>),
  });
  window.history.pushState({}, '', path);
  render(<App initialLang="en" />);
  return api;
}

function playWithFakeTimers() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetHttpState();
});

describe('rules of the games for the youngest', () => {
  const pictures = picturesFor(alphabetFor('en'));

  it('takes pictures from the example words, each emoji once', () => {
    expect(pictures.length).toBeGreaterThan(10);
    expect(new Set(pictures.map((p) => p.emoji)).size).toBe(pictures.length);
  });

  it('builds sorting tasks with half of the things for each basket', () => {
    for (const kind of SORT_ORDER) {
      for (const r of [0, 0.3, 0.7, 0.99]) {
        const task = sortTask(kind, () => r);
        expect(task.objects).toHaveLength(SORT_OBJECTS);
        expect(task.objects.filter((o) => o.basket === 0)).toHaveLength(SORT_OBJECTS / 2);
        for (const o of task.objects) {
          const basket = task.baskets[o.basket];
          if (kind === 'colour') expect(o.colour).toBe(basket.colour);
          if (kind === 'size') expect(o.big).toBe(basket.big);
          if (kind === 'shape') expect(o.shape).toBe(basket.shape);
        }
        expect(task.baskets[0]).not.toEqual(task.baskets[1]);
      }
    }
  });

  it('counts up to 3 first and up to 5 once 1-3 are known', () => {
    expect(countingMax(new Map())).toBe(3);
    const known = new Map([['1', 'KNOWN'], ['2', 'KNOWN'], ['3', 'KNOWN']] as const);
    expect(countingMax(new Map(known))).toBe(5);
    const all = new Map(['1', '2', '3', '4', '5'].map((d) => [d, 'KNOWN' as const]));
    expect(countingMax(all)).toBe(5);
  });

  it('lays out memory boards of pairs', () => {
    for (const pairs of MEMORY_BOARDS) {
      const cards = memoryBoard(pictures, pairs);
      expect(cards).toHaveLength(pairs * 2);
      expect(new Set(cards.map((c) => c.picture.emoji)).size).toBe(pairs);
    }
  });

  it('cuts puzzles and never puts the tray in the right order', () => {
    expect(pieceGrid(2)).toEqual({ cols: 2, rows: 1 });
    expect(pieceGrid(3)).toEqual({ cols: 3, rows: 1 });
    expect(pieceGrid(4)).toEqual({ cols: 2, rows: 2 });
    for (const pieces of [2, 3, 4]) {
      for (const r of [0, 0.5, 0.99]) {
        const tray = trayOrder(pieces, () => r);
        expect([...tray].sort()).toEqual(Array.from({ length: pieces }, (_, i) => i));
        expect(tray.every((p, i) => p === i)).toBe(false);
      }
    }
  });

  it('offers two shadows first, then three, never the previous picture again', () => {
    expect([0, 1, 2, 4].map(shadowOptions)).toEqual([2, 2, 3, 3]);
    const first = shadowTask(pictures, 3, null, () => 0);
    const next = shadowTask(pictures, 3, first.target, () => 0);
    expect(next.target).not.toEqual(first.target);
    expect(next.options).toHaveLength(3);
    expect(next.options).toContainEqual(next.target);
    expect(new Set(next.options.map((o) => o.emoji)).size).toBe(3);
  });
});

describe('games for the youngest', () => {
  it('shows the five new games on the toddler home', async () => {
    renderAt('/child/little');
    const games = await screen.findByRole('navigation', { name: 'Games' });
    for (const [name, path] of [
      ['Sorting', 'sorting'],
      ['Counting', 'counting'],
      ['Pairs', 'memory'],
      ['Puzzle', 'puzzle'],
      ['Shadows', 'shadows'],
    ]) {
      expect(within(games).getByRole('link', { name: new RegExp(name) })).toHaveAttribute('href', `/child/little/${path}`);
    }
  });

  it('sorts by colour, size and shape, tapping a thing and then its basket', async () => {
    const user = playWithFakeTimers();
    const api = renderAt('/child/little/sorting');
    expect(await screen.findByText('Put each one into the basket of its colour')).toBeInTheDocument();

    const basketFor = (thing: HTMLElement) =>
      screen
        .getAllByRole('button', { name: /^Basket: / })
        .find((b) => thing.getAttribute('aria-label')!.toLowerCase().includes(b.getAttribute('aria-label')!.slice(8).toLowerCase()))!;

    // a wrong basket keeps the thing where it was; after two misses the right basket wiggles
    const things = within(screen.getByTestId('things'));
    const first = things.getAllByRole('button')[0];
    const wrong = screen.getAllByRole('button', { name: /^Basket: / }).find((b) => b !== basketFor(first))!;
    for (let i = 0; i < 2; i++) {
      await user.click(first);
      expect(first).toHaveAttribute('aria-pressed', 'true');
      await user.click(wrong);
    }
    expect(things.getAllByRole('button')).toHaveLength(SORT_OBJECTS);
    expect(basketFor(first)).toHaveClass('little-option--hint');

    for (const prompt of [null, 'Big ones here, small ones there', 'Put each one with its shape']) {
      if (prompt) expect(await screen.findByText(prompt)).toBeInTheDocument();
      for (let i = 0; i < SORT_OBJECTS; i++) {
        const thing = within(screen.getByTestId('things')).getAllByRole('button')[0];
        await user.click(thing);
        await user.click(basketFor(thing));
      }
      expect(within(screen.getByTestId('things')).queryAllByRole('button')).toHaveLength(0);
      await wait(1500);
    }

    expect(await screen.findByRole('heading', { name: 'Well done!' })).toBeInTheDocument();
    expect(api.called('POST', '/me/little/rounds')[0].body).toEqual({ game: 'SORTING' });
  });

  it('counts the things aloud and then asks for the matching dots', async () => {
    const user = playWithFakeTimers();
    const api = renderAt('/child/little/counting');
    expect(await screen.findByText('How many?')).toBeInTheDocument();

    for (let i = 0; i < 5; i++) {
      const shown = await screen.findByTestId('shown');
      const count = shown.querySelectorAll('.little-count__thing').length;
      await wait(900);
      expect(shown.querySelector('.is-lit')?.textContent).toContain('1');
      await user.click(screen.getByRole('button', { name: count === 1 ? '1 dot' : `${count} dots` }));
      await wait(1500);
    }

    expect(await screen.findByRole('heading', { name: 'Well done!' })).toBeInTheDocument();
    expect(api.called('POST', '/me/little/rounds')[0].body).toEqual({ game: 'COUNTING' });
    expect(api.called('POST', '/me/little/items')).toHaveLength(0);
  });

  it('turns memory cards: a pair stays open, other cards turn back', async () => {
    const user = playWithFakeTimers();
    const api = renderAt('/child/little/memory');
    expect(await screen.findByText('Find two the same')).toBeInTheDocument();

    for (const pairs of MEMORY_BOARDS) {
      await screen.findAllByRole('button', { name: /^Card / });
      for (let pair = 0; pair < pairs; pair++) {
        const first = screen.getAllByRole('button', { name: /^Card / })[0];
        await user.click(first);
        const word = first.getAttribute('aria-label')!;
        for (const other of screen.getAllByRole('button', { name: /^Card / })) {
          await user.click(other);
          if (other.getAttribute('aria-label') === word) break;
          // not a pair: both turn back
          await wait(1300);
          expect(first.getAttribute('aria-label')).toMatch(/^Card /);
          await user.click(first);
        }
        expect(first).toHaveClass('is-matched');
      }
      await wait(1500);
    }

    expect(await screen.findByRole('heading', { name: 'Well done!' })).toBeInTheDocument();
    expect(api.called('POST', '/me/little/rounds')[0].body).toEqual({ game: 'MEMORY' });
  });

  it('puts pictures of 2, 3 and 4 pieces together', async () => {
    const user = playWithFakeTimers();
    const api = renderAt('/child/little/puzzle');
    expect(await screen.findByText('Put the picture together')).toBeInTheDocument();

    for (const pieces of [2, 3, 4]) {
      expect(await screen.findAllByRole('button', { name: /^Place / })).toHaveLength(pieces);
      while (screen.queryAllByRole('button', { name: /^Piece / }).length > 0) {
        const piece = screen.getAllByRole('button', { name: /^Piece / })[0];
        for (const slot of screen.getAllByRole('button', { name: /^Place / })) {
          if (slot.classList.contains('is-filled')) continue;
          await user.click(piece);
          await user.click(slot);
          if (!piece.isConnected) break;
        }
      }
      await wait(1500);
    }

    expect(await screen.findByRole('heading', { name: 'Well done!' })).toBeInTheDocument();
    expect(api.called('POST', '/me/little/rounds')[0].body).toEqual({ game: 'PUZZLE' });
  });

  it('finds the shadow of a picture', async () => {
    const user = playWithFakeTimers();
    const api = renderAt('/child/little/shadows');
    expect(await screen.findByText('Whose shadow is it?')).toBeInTheDocument();

    for (let i = 0; i < 5; i++) {
      const picture = within(await screen.findByTestId('shown')).getByRole('img');
      const options = screen.getAllByRole('button', { name: /^Shadow / });
      expect(options).toHaveLength(i < 2 ? 2 : 3);
      const right = options.find((o) => o.textContent === picture.textContent)!;
      if (i === 0) {
        await user.click(options.find((o) => o !== right)!);
        expect(right).not.toHaveClass('little-option--right');
      }
      await user.click(right);
      expect(right).toHaveClass('little-option--right');
      await wait(1500);
    }

    expect(await screen.findByRole('heading', { name: 'Well done!' })).toBeInTheDocument();
    expect(api.called('POST', '/me/little/rounds')[0].body).toEqual({ game: 'SHADOWS' });
  });

  it.each(['sorting', 'counting', 'memory', 'puzzle', 'shadows'])('has no accessibility violations on %s', async (path) => {
    renderAt(`/child/little/${path}`);
    await screen.findAllByRole('button', { name: /Listen again|Card|Place|Basket/ });
    const result = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  });
});
