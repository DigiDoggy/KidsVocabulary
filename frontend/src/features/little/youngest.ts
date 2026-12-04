import { maxAmount, pickOne, shuffled, type Alphabet, type Random } from './alphabet';
import type { ToddlerItemStatus } from '../../api/types';

/*
 * Rules of the games for the youngest (DESIGN.md §5.2, milestone 14): sorting, counting, memory pairs,
 * puzzle and shadows. Nothing here is recorded as letter or digit progress; a finished round gives a sticker.
 */

/** A picture with its word in the child's own language. */
export interface Picture {
  word: string;
  emoji: string;
}

/** Every picture of the example words, each emoji once, in alphabet order. */
export function picturesFor(alphabet: Alphabet): Picture[] {
  const seen = new Set<string>();
  const pictures: Picture[] = [];
  for (const letter of alphabet.letters) {
    for (const w of letter.words) {
      if (seen.has(w.emoji)) continue;
      seen.add(w.emoji);
      pictures.push({ word: w.word, emoji: w.emoji });
    }
  }
  return pictures;
}

/* ---------- sorting ---------- */

export type SortKind = 'colour' | 'size' | 'shape';
/** A sorting round goes from the easiest rule to the hardest. */
export const SORT_ORDER: SortKind[] = ['colour', 'size', 'shape'];
export type Shape = 'circle' | 'square' | 'triangle';
export const SHAPES: Shape[] = ['circle', 'square', 'triangle'];
/** Palette indexes (ColouringGame PALETTE) that a two-year-old tells apart easily: red, yellow, green, blue. */
export const SORT_COLOURS = [0, 2, 3, 5];
/** Things that look the same big and small. */
const SIZE_PICTURES = ['🍎', '🐥', '⭐', '🎈', '🐞', '🍓', '🐟', '🌸', '🚗', '🧸'];
/** Objects per sorting task, half for each basket. */
export const SORT_OBJECTS = 4;

/** What goes into a basket: a colour, a size or a shape. */
export interface Basket {
  colour?: number;
  big?: boolean;
  shape?: Shape;
}

export interface SortObject {
  id: number;
  /** the basket it belongs in */
  basket: 0 | 1;
  /** a shape in a colour (colour and shape tasks), or a picture in a size (size task) */
  shape?: Shape;
  colour?: number;
  emoji?: string;
  big?: boolean;
}

export interface SortTask {
  kind: SortKind;
  baskets: [Basket, Basket];
  objects: SortObject[];
}

export function sortTask(kind: SortKind, random: Random = Math.random): SortTask {
  const half = SORT_OBJECTS / 2;
  const sides = [...Array(half).fill(0), ...Array(half).fill(1)] as (0 | 1)[];
  let baskets: [Basket, Basket];
  let make: (basket: 0 | 1) => Omit<SortObject, 'id' | 'basket'>;
  if (kind === 'colour') {
    const [a, b] = shuffled(SORT_COLOURS, random);
    baskets = [{ colour: a }, { colour: b }];
    make = (basket) => ({ colour: basket === 0 ? a : b, shape: pickOne(SHAPES, random) });
  } else if (kind === 'size') {
    const emoji = pickOne(SIZE_PICTURES, random);
    baskets = [{ big: true }, { big: false }];
    make = (basket) => ({ emoji, big: basket === 0 });
  } else {
    const [a, b] = shuffled(SHAPES, random);
    const colour = pickOne(SORT_COLOURS, random);
    baskets = [{ shape: a }, { shape: b }];
    make = (basket) => ({ shape: basket === 0 ? a : b, colour });
  }
  const objects = shuffled(sides, random).map((basket, id) => ({ id, basket, ...make(basket) }));
  return { kind, baskets, objects };
}

/* ---------- counting ---------- */

/** The largest amount to count: up to 3, then up to 5 once the child knows 1–3. */
export function countingMax(digits: Map<string, ToddlerItemStatus>): number {
  return Math.min(5, maxAmount(digits));
}

/* ---------- memory pairs ---------- */

/** Pairs on each board of a memory round: 4 cards, then 6. */
export const MEMORY_BOARDS = [2, 3];

export interface Card {
  id: number;
  picture: Picture;
}

export function memoryBoard(pictures: Picture[], pairs: number, random: Random = Math.random): Card[] {
  const chosen = shuffled(pictures, random).slice(0, pairs);
  return shuffled([...chosen, ...chosen], random).map((picture, id) => ({ id, picture }));
}

/* ---------- puzzle ---------- */

/** Pieces of the pictures in one puzzle round. */
export const PUZZLE_PIECES = [2, 3, 4];

/** How a picture is cut: 2 and 3 pieces side by side, 4 pieces as a 2 × 2 grid. */
export function pieceGrid(pieces: number): { cols: number; rows: number } {
  return pieces === 4 ? { cols: 2, rows: 2 } : { cols: pieces, rows: 1 };
}

/** The pieces in the tray: shuffled, never already in their right order. */
export function trayOrder(pieces: number, random: Random = Math.random): number[] {
  const order = Array.from({ length: pieces }, (_, i) => i);
  let tray = shuffled(order, random);
  if (tray.every((p, i) => p === i)) tray = [...tray.slice(1), tray[0]];
  return tray;
}

/* ---------- shadows ---------- */

/** Shadows to pick from: two for the first tasks of a round, then three. */
export function shadowOptions(step: number): number {
  return step < 2 ? 2 : 3;
}

export interface ShadowTask {
  target: Picture;
  options: Picture[];
}

export function shadowTask(
  pictures: Picture[],
  optionCount: number,
  previous: Picture | null,
  random: Random = Math.random,
): ShadowTask {
  const target = pickOne(
    pictures.filter((p) => p.emoji !== previous?.emoji),
    random,
  );
  const others = shuffled(
    pictures.filter((p) => p.emoji !== target.emoji),
    random,
  ).slice(0, optionCount - 1);
  return { target, options: shuffled([target, ...others], random) };
}
