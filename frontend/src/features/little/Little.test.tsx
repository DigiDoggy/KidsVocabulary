import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { resetHttpState } from '../../api/http';
import type { Little } from '../../api/types';
import { App } from '../../App';
import { childTokens, mockApi } from '../../test/mockApi';
import {
  alphabetFor,
  countAnswer,
  digitTask,
  letterTask,
  letterWeights,
  maxAmount,
  numberTask,
  glyphPool,
  statusMap,
} from './alphabet';
import { regionCount } from './ColouringGame';
import { firstSoundAlphabet } from './FirstSound';
import { checkpoints, follow, glyphStrokes, TOLERANCE, VIEW_BOX, type Point } from './glyphs';

const child = { id: 7, name: 'Timo', nativeLang: 'en', targetLang: 'de', gender: null, toddler: true };
const home = { child, week: null, month: null };

function little(overrides: Partial<Little> = {}): Little {
  return {
    toddler: true,
    nativeLang: 'en',
    lettersLang: 'en',
    games: ['LETTER_INTRO', 'FIND_LETTER', 'NUMBERS'],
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
    'POST /me/little/items': { status: 'SEEN' },
    'POST /me/little/rounds': { emoji: '🦊', count: 1, pageComplete: false },
    'POST /me/little/time': { secondsLeft: 585 },
    ...(routes as Record<string, object>),
  });
  window.history.pushState({}, '', path);
  render(<App initialLang="en" />);
  return api;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetHttpState();
});

describe('toddler area', () => {
  it('opens instead of the usual home and shows the games the parent switched on', async () => {
    renderAt('/child', { 'GET /me/little': little({ games: ['FIND_LETTER', 'NUMBERS'] }) });

    expect(await screen.findByRole('heading', { name: 'Hi, Timo!' })).toBeInTheDocument();
    const games = screen.getByRole('navigation', { name: 'Games' });
    expect(within(games).getByRole('link', { name: /Find the letter/ })).toHaveAttribute('href', '/child/little/find');
    expect(within(games).getByRole('link', { name: /Numbers/ })).toBeInTheDocument();
    expect(within(games).getByRole('link', { name: /Stickers/ })).toBeInTheDocument();
    expect(within(games).queryByRole('link', { name: /^Letters/ })).not.toBeInTheDocument();

    const result = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });

  it('sends an older child back to the usual area', async () => {
    renderAt('/child/little', {
      'GET /me/home': { ...home, child: { ...child, toddler: false } },
      'GET /me/little': little({ toddler: false }),
      'GET /me/games': { week: null, tasks: [] },
      'GET /me/garden': { dueCount: 0, reviewSize: 10, openReviewId: null, plantCount: 0, beds: [] },
    });
    expect(await screen.findByText(/no words for this week yet/)).toBeInTheDocument();
  });

  it('says goodbye when the daily time is used up, and a parent can add 10 minutes with the PIN', async () => {
    const api = renderAt('/child/little', {
      'GET /me/little': little({ secondsLeft: 0 }),
      'POST /me/little/extend': { secondsLeft: 600 },
    });
    expect(await screen.findByRole('heading', { name: "That's all for today!" })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Games' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Add 10 minutes/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('PIN'), '2468');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 10 minutes' }));

    expect(await screen.findByRole('navigation', { name: 'Games' })).toBeInTheDocument();
    expect(api.called('POST', '/me/little/extend')[0].body).toEqual({ pin: '2468' });
  });

  it('introduces the first new letter and marks every letter shown as seen', async () => {
    const api = renderAt('/child/little/letters', {
      'GET /me/little': little({ items: [{ kind: 'LETTER', item: 'a', status: 'SEEN' }] }),
    });

    expect(await screen.findByRole('button', { name: 'Letter B' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ball/ })).toBeInTheDocument();
    await waitFor(() => expect(api.called('POST', '/me/little/items')).toHaveLength(1));
    expect(api.called('POST', '/me/little/items')[0].body).toEqual({ kind: 'LETTER', item: 'b', result: 'SEEN' });

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: 'Letter C' })).toBeInTheDocument();
    await waitFor(() => expect(api.called('POST', '/me/little/items')).toHaveLength(2));
  });

  it('lets a wrong tap be tried again and shows the answer after two misses', async () => {
    // with random() = 0 the first new letter, A, is asked
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const api = renderAt('/child/little/find');

    const prompt = await screen.findByText(/Where is the letter/);
    expect(prompt.textContent).toBe('Where is the letter …?');
    const target = 'A';
    const wrong = screen.getAllByRole('button').find((b) => b.classList.contains('little-option') && b.textContent !== target)!;
    await userEvent.click(wrong);
    await userEvent.click(wrong);
    expect(wrong).toBeEnabled();
    const right = screen.getByRole('button', { name: target });
    expect(right).toHaveClass('little-option--hint');
    await waitFor(() => expect(api.called('POST', '/me/little/items')).toHaveLength(1));
    expect(api.called('POST', '/me/little/items')[0].body).toEqual({
      kind: 'LETTER',
      item: target.toLowerCase(),
      result: 'WRONG',
    });

    await userEvent.click(right);
    expect(right).toHaveClass('little-option--right');
    expect(api.called('POST', '/me/little/items')).toHaveLength(1);
  });

  it('does not wiggle the answer when the parent turned hints off', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    renderAt('/child/little/find', { 'GET /me/little': little({ hints: false }) });

    await screen.findByText(/Where is the letter/);
    const wrong = screen.getAllByRole('button').find((b) => b.classList.contains('little-option') && b.textContent !== 'A')!;
    await userEvent.click(wrong);
    await userEvent.click(wrong);
    expect(screen.getByRole('button', { name: 'A' })).not.toHaveClass('little-option--hint');
  });

  it('asks an Estonian child "Kus on … täht?" with three letters', async () => {
    const etChild = { ...child, nativeLang: 'et' };
    renderAt('/child/little/find', {
      'GET /me/home': { child: etChild, week: null, month: null },
      'GET /me/little': little({ nativeLang: 'et', lettersLang: 'et' }),
    });

    const prompt = await screen.findByText(/Kus on/);
    expect(prompt.textContent).toBe('Kus on … täht?');
    expect(screen.getAllByRole('button').filter((b) => b.classList.contains('little-option'))).toHaveLength(3);
  });

  it('plays a numbers round of five and gives a sticker at the end', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const api = renderAt('/child/little/numbers');

    for (let i = 0; i < 5; i++) {
      const shown = await screen.findByTestId('shown');
      const digit = shown.querySelector('.little__digit');
      const name = digit ? new RegExp(`^${digit.textContent} thing`) : within(shown).getByText(/thing/).textContent!.split(' ')[0];
      await user.click(screen.getByRole('button', { name }));
      await act(() => vi.advanceTimersByTimeAsync(1500));
    }

    expect(await screen.findByRole('heading', { name: 'Well done!' })).toBeInTheDocument();
    expect(screen.getByText('🦊')).toBeInTheDocument();
    expect(api.called('POST', '/me/little/rounds')[0].body).toEqual({ game: 'NUMBERS' });
    expect(api.called('POST', '/me/little/items')).toHaveLength(5);
    for (const link of screen.getAllByRole('link', { name: 'Home' })) expect(link).toHaveAttribute('href', '/child/little');
    expect(screen.getByRole('button', { name: /Again/ })).toBeInTheDocument();
  });

  it('asks for a digit only by sound and records the first tap for that digit', async () => {
    // with random() = 0 the first new digit, 1, is asked
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const api = renderAt('/child/little/find-number', { 'GET /me/little': little({ games: ['FIND_NUMBER'] }) });

    const prompt = await screen.findByText(/Where is number/);
    expect(prompt.textContent).toBe('Where is number …?');
    const options = screen.getAllByRole('button').filter((b) => b.classList.contains('little-option'));
    expect(options).toHaveLength(3);
    const wrong = options.find((b) => b.textContent !== '1')!;
    await userEvent.click(wrong);
    await waitFor(() => expect(api.called('POST', '/me/little/items')).toHaveLength(1));
    expect(api.called('POST', '/me/little/items')[0].body).toEqual({ kind: 'DIGIT', item: '1', result: 'WRONG' });

    await userEvent.click(screen.getByRole('button', { name: '1' }));
    expect(screen.getByRole('button', { name: '1' })).toHaveClass('little-option--right');
    expect(api.called('POST', '/me/little/items')).toHaveLength(1);
  });

  it('plays a find-the-number round of five and gives a sticker at the end', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const api = renderAt('/child/little/find-number');

    for (let i = 0; i < 5; i++) {
      await screen.findByText(/Where is number/);
      const items = api.called('POST', '/me/little/items').length;
      // the asked digit is the only one the next right tap is recorded for: try each option once
      for (const option of screen.getAllByRole('button').filter((b) => b.classList.contains('little-option'))) {
        await user.click(option);
        // stop at the right one: under load the next task may already be on the screen
        if (option.classList.contains('little-option--right')) break;
      }
      expect(api.called('POST', '/me/little/items').length).toBe(items + 1);
      await act(() => vi.advanceTimersByTimeAsync(1500));
    }

    expect(await screen.findByRole('heading', { name: 'Well done!' })).toBeInTheDocument();
    expect(api.called('POST', '/me/little/rounds')[0].body).toEqual({ game: 'FIND_NUMBER' });
    expect(api.called('POST', '/me/little/items').every((c) => (c.body as { kind: string }).kind === 'DIGIT')).toBe(true);
  });

  it('reports play time while the screen is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = renderAt('/child/little');
    await screen.findByRole('heading', { name: 'Hi, Timo!' });
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(api.called('POST', '/me/little/time')[0].body).toEqual({ seconds: 15 });
  });

  it('shows the newest album page', async () => {
    const stickers = Array.from({ length: 13 }, (_, i) => (i === 12 ? '🐸' : '⭐'));
    renderAt('/child/little/stickers', { 'GET /me/little': little({ stickers }) });

    const page = await screen.findByRole('list', { name: 'Page 2' });
    expect(within(page).getByText('🐸')).toBeInTheDocument();
    expect(page.querySelectorAll('.is-filled')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('list', { name: 'Page 1' }).querySelectorAll('.is-filled')).toHaveLength(12);
  });
});

describe('toddler tasks', () => {
  const ru = alphabetFor('ru');
  const en = alphabetFor('en');

  it('has checked alphabets for every language', () => {
    expect(alphabetFor('ru').letters).toHaveLength(33);
    expect(alphabetFor('et').letters).toHaveLength(27);
    expect(alphabetFor('en').letters).toHaveLength(26);
    expect(alphabetFor('de').letters).toHaveLength(30);
    expect(alphabetFor('xx').lang).toBe('en');
  });

  it('asks learning letters most, known ones now and then, never silent letters, and keeps lookalikes apart', () => {
    let seed = 0;
    const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const statuses = statusMap(
      [
        ...en.letters.slice(0, 3).map((l) => ({ kind: 'LETTER' as const, item: l.lower, status: 'KNOWN' as const })),
        ...en.letters.slice(3, 6).map((l) => ({ kind: 'LETTER' as const, item: l.lower, status: 'SEEN' as const })),
      ],
      'LETTER',
    );
    const asked = new Map<string, number>();
    let previous: string | null = null;
    for (let i = 0; i < 600; i++) {
      const task = letterTask(en, statuses, 3, previous, random);
      expect(task.target.lower).not.toBe(previous);
      expect(task.options).toHaveLength(3);
      expect(task.options.map((o) => o.lower)).toContain(task.target.lower);
      if (task.target.lower === 'd') expect(task.options.map((o) => o.lower)).not.toContain('b');
      asked.set(task.target.lower, (asked.get(task.target.lower) ?? 0) + 1);
      previous = task.target.lower;
    }
    // learning (d, e, f) > new (g, h) > known (a, b, c) > 0; letters further on wait for their turn
    const count = (letters: string[]) => letters.reduce((sum, l) => sum + (asked.get(l) ?? 0), 0) / letters.length;
    expect(count(['d', 'e', 'f'])).toBeGreaterThan(count(['g', 'h']));
    expect(count(['g', 'h'])).toBeGreaterThan(count(['a', 'b', 'c']));
    expect(count(['a', 'b', 'c'])).toBeGreaterThan(0);
    expect(asked.get('z')).toBeUndefined();

    const silent = ru.letters.filter((l) => l.sound === false).map((l) => l.lower);
    expect(silent).toHaveLength(2);
    for (let i = 0; i < 50; i++) {
      const task = letterTask(ru, new Map(), 3, null, random);
      expect(task.options.map((o) => o.lower).some((l) => silent.includes(l))).toBe(false);
    }
  });

  it('brings missed letters back more often and lets right answers calm them down', () => {
    const known = statusMap(
      ['a', 'b', 'c'].map((item) => ({ kind: 'LETTER' as const, item, status: 'KNOWN' as const })),
      'LETTER',
    );
    const misses = new Map<string, number>();
    expect(letterWeights(en, known, misses).get('b')).toBe(1);
    countAnswer(misses, 'b', false);
    countAnswer(misses, 'b', false);
    expect(letterWeights(en, known, misses).get('b')).toBe(7);
    for (let i = 0; i < 5; i++) countAnswer(misses, 'b', false);
    expect(misses.get('b')).toBe(3);
    expect(letterWeights(en, known, misses).get('b')).toBe(10);
    countAnswer(misses, 'b', true);
    expect(misses.get('b')).toBe(2);
    countAnswer(misses, 'b', true);
    countAnswer(misses, 'b', true);
    countAnswer(misses, 'b', true);
    expect(misses.has('b')).toBe(false);

    let seed = 1;
    const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const share = (m: Map<string, number>) => {
      let hits = 0;
      for (let i = 0; i < 400; i++) if (letterTask(en, known, 3, null, random, m).target.lower === 'b') hits++;
      return hits / 400;
    };
    expect(share(new Map([['b', 3]]))).toBeGreaterThan(share(new Map()) * 2);
  });

  it('asks digits from 1 up, brings mixed-up ones back and keeps 6 and 9 apart until both are known', () => {
    let seed = 3;
    const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const asked = new Set<string>();
    let previous: string | null = null;
    for (let i = 0; i < 100; i++) {
      const task = digitTask(new Map(), 3, previous, random);
      expect(task.target).not.toBe(previous);
      expect(task.options).toHaveLength(3);
      expect(new Set(task.options).size).toBe(3);
      expect(task.options).toContain(task.target);
      asked.add(task.target);
      previous = task.target;
    }
    expect([...asked].sort()).toEqual(['1', '2']);

    const statuses = statusMap(
      [
        { kind: 'DIGIT', item: '6', status: 'HARD' },
        { kind: 'DIGIT', item: '9', status: 'SEEN' },
      ],
      'DIGIT',
    );
    for (let i = 0; i < 50; i++) {
      const task = digitTask(statuses, 3, null, random);
      if (task.target === '6') expect(task.options).not.toContain('9');
    }
    const bothKnown = statusMap(
      ['6', '9'].map((item) => ({ kind: 'DIGIT' as const, item, status: 'KNOWN' as const })),
      'DIGIT',
    );
    let together = false;
    for (let i = 0; i < 200 && !together; i++) {
      const task = digitTask(bothKnown, 3, null, random);
      together = task.options.includes('6') && task.options.includes('9');
    }
    expect(together).toBe(true);

    const misses = new Map([['7', 3]]);
    let sevens = 0;
    for (let i = 0; i < 200; i++) if (digitTask(new Map(), 3, null, random, misses).target === '7') sevens++;
    expect(sevens).toBeGreaterThan(100);
  });

  it('grows the amounts with the digits the child knows', () => {
    const known = (n: number) =>
      statusMap(
        Array.from({ length: n }, (_, i) => ({ kind: 'DIGIT' as const, item: String(i + 1), status: 'KNOWN' as const })),
        'DIGIT',
      );
    expect(maxAmount(new Map())).toBe(3);
    expect(maxAmount(known(3))).toBe(5);
    expect(maxAmount(known(5))).toBe(9);
    for (let i = 0; i < 30; i++) {
      const task = numberTask(3, 2);
      expect(task.answer).not.toBe(2);
      expect(task.options).toHaveLength(2);
      expect(task.options).toContain(task.answer);
      expect(Math.max(...task.options)).toBeLessThanOrEqual(3);
    }
    expect(numberTask(5, null).options).toHaveLength(3);
  });

  it('has strokes for every capital letter of every alphabet and for the digits, inside the drawing area', () => {
    const [x, y, w, h] = VIEW_BOX;
    const glyphs = ['ru', 'et', 'en', 'de'].flatMap((l) => alphabetFor(l).letters.map((letter) => letter.upper));
    for (const g of [...glyphs, ...'0123456789']) {
      const strokes = glyphStrokes(g);
      expect(strokes, g).toBeDefined();
      expect(regionCount(g), g).toBeLessThanOrEqual(12);
      for (const p of strokes!.flat()) {
        expect(p[0] >= x && p[0] <= x + w && p[1] >= y && p[1] <= y + h, `${g} ${p}`).toBe(true);
      }
    }
    expect(glyphStrokes('a')).toBeUndefined();
  });

  it('follows a finger along a stroke checkpoint by checkpoint', () => {
    const points = checkpoints([
      [0, 0],
      [0, 40],
    ]);
    expect(points).toEqual([
      [0, 0],
      [0, 10],
      [0, 20],
      [0, 30],
      [0, 40],
    ]);
    expect(checkpoints([[5, 5]])).toEqual([[5, 5]]);
    expect(follow(points, 0, [30, 30]), 'not at the start').toBe(0);
    expect(follow(points, 0, [0, 0])).toBe(2);
    expect(follow(points, 2, [1, 20])).toBe(4);
    expect(follow(points, 4, [0, 40])).toBe(5);
    expect(follow(points, 2, [TOLERANCE * 4, 0]), 'wandered off').toBe(-1);
  });

  it('builds the glyph pool from met items and the next new ones', () => {
    const pool = glyphPool(alphabetFor('en'), new Map([['d', 'SEEN']]), new Map([['5', 'KNOWN']]));
    expect(pool.map((g) => g.glyph)).toEqual(['A', 'B', 'D', '1', '2', '5']);
    expect(pool[0]).toEqual({ glyph: 'A', kind: 'LETTER', item: 'a', emoji: expect.any(String) });
    expect(pool[3]).toEqual({ glyph: '1', kind: 'DIGIT', item: '1' });
    const ru = firstSoundAlphabet(alphabetFor('ru')).letters;
    expect(ru.every((l) => l.sound !== false && l.initial !== false)).toBe(true);
    expect(ru.length).toBeLessThan(alphabetFor('ru').letters.length);
  });

  it('traces a glyph stroke by stroke and marks it as seen', async () => {
    // jsdom has no PointerEvent; a mouse event with a pointer id is enough here
    class FakePointerEvent extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
      }
    }
    vi.stubGlobal('PointerEvent', FakePointerEvent);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: VIEW_BOX[2], height: VIEW_BOX[3], right: VIEW_BOX[2], bottom: VIEW_BOX[3], x: 0, y: 0,
      toJSON: () => ({}),
    });
    const api = renderAt('/child/little/trace', { 'GET /me/little': little({ games: ['TRACING'] }) });
    const svg = await screen.findByRole('img', { name: /^Trace . with your finger$/ });
    const glyph = svg.getAttribute('aria-label')!.charAt(6);
    const at = (p: Point) => ({ clientX: p[0] - VIEW_BOX[0], clientY: p[1] - VIEW_BOX[1], pointerId: 1 });

    // a finger that does not start at the start point draws nothing
    fireEvent.pointerDown(svg, at([200, 200]));
    fireEvent.pointerUp(svg, at([200, 200]));
    expect(svg).not.toHaveClass('is-done');

    for (const stroke of glyphStrokes(glyph)!) {
      const points = checkpoints(stroke);
      fireEvent.pointerDown(svg, at(points[0]));
      for (const p of points.slice(1)) fireEvent.pointerMove(svg, at(p));
      fireEvent.pointerUp(svg, at(points[points.length - 1]));
    }
    expect(svg).toHaveClass('is-done');
    await waitFor(() => expect(api.called('POST', '/me/little/items')).toHaveLength(1));
    expect(api.called('POST', '/me/little/items')[0].body).toMatchObject({ result: 'SEEN' });
  });

  it('asks for the first sound of a pictured word', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const api = renderAt('/child/little/first-sound', { 'GET /me/little': little({ games: ['FIRST_SOUND'] }) });
    expect(await screen.findByText('What does it start with?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Picture: listen to the word' })).toBeInTheDocument();
    const options = screen.getAllByRole('button').filter((b) => b.classList.contains('little-option'));
    expect(options).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'A' }));
    await waitFor(() => expect(api.called('POST', '/me/little/items')).toHaveLength(1));
    expect(api.called('POST', '/me/little/items')[0].body).toEqual({ kind: 'LETTER', item: 'a', result: 'RIGHT' });
  });

  it('colours every part of a letter and puts the picture into the album', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const api = renderAt('/child/little/colouring', {
      'GET /me/little': little({ games: ['COLOURING'] }),
      'POST /me/little/colourings': { emoji: '🐼', count: 1, pageComplete: false },
    });
    const picture = await screen.findByRole('group', { name: /^Colour / });
    const glyph = picture.getAttribute('aria-label')!.slice(-1);
    const parts = within(picture).getAllByRole('button');
    expect(parts).toHaveLength(regionCount(glyph));
    expect(screen.queryByRole('button', { name: /Ready/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Green' }));
    for (const part of parts) await userEvent.click(part);
    await userEvent.click(screen.getByRole('radio', { name: 'Pink' }));
    await userEvent.click(parts[0]);
    await userEvent.click(screen.getByRole('button', { name: /Ready/ }));

    expect(await screen.findByText('A new sticker for your album!')).toBeInTheDocument();
    expect(api.called('POST', '/me/little/colourings')[0].body).toEqual({
      glyph,
      colours: [7, ...Array(parts.length - 1).fill(3)],
    });

    await userEvent.click(screen.getAllByRole('link', { name: /Home/ })[0]);
    await userEvent.click(await screen.findByRole('link', { name: /Stickers/ }));
    expect(await screen.findByRole('heading', { name: 'My pictures' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: `Picture ${glyph}` })).toBeInTheDocument();
  });
});

