import de from '../../i18n/locales/alphabet/de.json';
import en from '../../i18n/locales/alphabet/en.json';
import et from '../../i18n/locales/alphabet/et.json';
import ru from '../../i18n/locales/alphabet/ru.json';
import type { ToddlerItem, ToddlerItemStatus } from '../../api/types';

/*
 * Fixed, checked alphabets for the toddler area (DESIGN.md §5.2): per letter the two forms and example
 * words with a picture. The data lives next to the UI catalogs because it is language content.
 */

export interface ExampleWord {
  word: string;
  emoji: string;
}

export interface Letter {
  upper: string;
  lower: string;
  words: ExampleWord[];
  /** false: no sound of its own (Russian hard and soft signs), never asked in sound games */
  sound?: boolean;
  /** false: no example word starts with it */
  initial?: boolean;
}

export interface Alphabet {
  lang: string;
  letters: Letter[];
  /** letters that look alike: not offered together until both are known */
  lookalikes: string[][];
}

const ALPHABETS: Record<string, Alphabet> = { ru, et, en, de } as Record<string, Alphabet>;

export function alphabetFor(lang: string): Alphabet {
  return ALPHABETS[lang] ?? ALPHABETS.en;
}

/** Recorded letter sounds: one file per letter, named by its code point (DESIGN.md "Letter sounds"). */
export function soundUrl(lang: string, letter: Letter): string {
  return `/sounds/${lang}/u${letter.lower.codePointAt(0)!.toString(16).padStart(4, '0')}.mp3`;
}

export const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Status of a letter or digit by its value; items the child never met are NOT_MET. */
export function statusMap(items: ToddlerItem[], kind: ToddlerItem['kind']): Map<string, ToddlerItemStatus> {
  return new Map(items.filter((i) => i.kind === kind).map((i) => [i.item, i.status]));
}

export function areLookalikes(alphabet: Alphabet, a: string, b: string): boolean {
  return alphabet.lookalikes.some((group) => group.includes(a) && group.includes(b));
}

export type Random = () => number;

export function pickOne<T>(items: T[], random: Random): T {
  return items[Math.floor(random() * items.length)];
}

export function shuffled<T>(items: T[], random: Random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface LetterTask {
  target: Letter;
  options: Letter[];
}

/** Letters a child has never met that may be asked at the same time (the next ones in alphabet order). */
export const NEW_LETTERS_AT_ONCE = 2;
/** Misses counted per letter at most: each one makes the letter come back more often. */
export const MAX_MISSES = 3;

/** How likely each item is to be asked next; `order` is the order in which new items are met. */
function itemWeights(
  order: string[],
  statuses: Map<string, ToddlerItemStatus>,
  misses: ReadonlyMap<string, number>,
): Map<string, number> {
  const newOnes = new Set(order.filter((i) => !statuses.has(i) && !misses.get(i)).slice(0, NEW_LETTERS_AT_ONCE));
  const weights = new Map<string, number>();
  for (const item of order) {
    const status = statuses.get(item);
    const base = status === 'KNOWN' ? 1 : status ? 3 : newOnes.has(item) ? 2 : 0;
    const missed = Math.min(MAX_MISSES, misses.get(item) ?? 0);
    weights.set(item, base + 3 * missed);
  }
  return weights;
}

/**
 * How likely each letter is to be asked next in "find the letter". A letter the child is still learning
 * (seen or mixed up, not yet known) counts 3, a known one 1 (it still comes back now and then), the next few
 * letters the child has never met 2, and every recent miss adds 3. `misses` is kept by the game across rounds:
 * a wrong first tap adds one, a right one takes one away.
 */
export function letterWeights(
  alphabet: Alphabet,
  statuses: Map<string, ToddlerItemStatus>,
  misses: ReadonlyMap<string, number> = new Map(),
): Map<string, number> {
  const playable = alphabet.letters.filter((l) => l.sound !== false).map((l) => l.lower);
  return itemWeights(playable, statuses, misses);
}

/** Counts a first tap in "find the letter" or "find the number": a miss brings the item back more often, a hit less. */
export function countAnswer(misses: Map<string, number>, letter: string, right: boolean) {
  const now = misses.get(letter) ?? 0;
  const next = right ? Math.max(0, now - 1) : Math.min(MAX_MISSES, now + 1);
  if (next === 0) misses.delete(letter);
  else misses.set(letter, next);
}

function pickWeighted(weights: [string, number][], random: Random): string {
  const total = weights.reduce((sum, [, w]) => sum + w, 0);
  let at = random() * total;
  for (const [item, w] of weights) {
    at -= w;
    if (at < 0) return item;
  }
  return weights[weights.length - 1][0];
}

/**
 * The next "find the letter" task: a letter picked by {@link letterWeights} (never the previous one), with
 * distractors that do not look like it unless both are known.
 */
export function letterTask(
  alphabet: Alphabet,
  statuses: Map<string, ToddlerItemStatus>,
  optionCount: number,
  previous: string | null,
  random: Random = Math.random,
  misses: ReadonlyMap<string, number> = new Map(),
): LetterTask {
  const playable = alphabet.letters.filter((l) => l.sound !== false);
  const known = (l: Letter) => statuses.get(l.lower) === 'KNOWN';
  const candidates = [...letterWeights(alphabet, statuses, misses)].filter(([l, w]) => w > 0 && l !== previous);
  const picked = candidates.length > 0 ? pickWeighted(candidates, random) : null;
  const target = picked
    ? playable.find((l) => l.lower === picked)!
    : pickOne(playable.filter((l) => l.lower !== previous), random);
  const distractors = shuffled(
    playable.filter(
      (l) => l.lower !== target.lower && (!areLookalikes(alphabet, l.lower, target.lower) || (known(l) && known(target))),
    ),
    random,
  ).slice(0, optionCount - 1);
  return { target, options: shuffled([target, ...distractors], random) };
}

/** The largest amount in the numbers game: up to 3, then 5 once 1–3 are known, then 9 once 1–5 are. */
export function maxAmount(statuses: Map<string, ToddlerItemStatus>): number {
  const knows = (n: number) => DIGITS.slice(1, n + 1).every((d) => statuses.get(d) === 'KNOWN');
  return knows(5) ? 9 : knows(3) ? 5 : 3;
}

export interface NumberTask {
  /** digit → pick the group, or group → pick the digit */
  kind: 'digit' | 'group';
  answer: number;
  options: number[];
  emoji: string;
}

const COUNTABLES = ['🍎', '🐥', '⭐', '🎈', '🐞', '🍓', '🐟', '🌸'];

export function numberTask(max: number, previous: number | null, random: Random = Math.random): NumberTask {
  const amounts = Array.from({ length: max }, (_, i) => i + 1);
  const answer = pickOne(amounts.filter((n) => n !== previous), random);
  const optionCount = max > 3 ? 3 : 2;
  const others = shuffled(amounts.filter((n) => n !== answer), random).slice(0, optionCount - 1);
  return {
    kind: random() < 0.5 ? 'digit' : 'group',
    answer,
    options: shuffled([answer, ...others], random),
    emoji: pickOne(COUNTABLES, random),
  };
}

/** Digits in the order a child meets them in "find the number": 1 to 9, then 0. */
export const DIGIT_ORDER = [...DIGITS.slice(1), '0'];
/** Digits that look alike: not offered together until both are known. */
const DIGIT_LOOKALIKES = [['6', '9']];

export interface DigitTask {
  target: string;
  options: string[];
}

/**
 * The next "find the number" task: a digit weighted like the letters (learning and missed digits more often,
 * new ones in DIGIT_ORDER), never the previous one, with other digits to pick from.
 */
export function digitTask(
  statuses: Map<string, ToddlerItemStatus>,
  optionCount: number,
  previous: string | null,
  random: Random = Math.random,
  misses: ReadonlyMap<string, number> = new Map(),
): DigitTask {
  const known = (d: string) => statuses.get(d) === 'KNOWN';
  const candidates = [...itemWeights(DIGIT_ORDER, statuses, misses)].filter(([d, w]) => w > 0 && d !== previous);
  const target = pickWeighted(candidates, random);
  const lookalike = (d: string) => DIGIT_LOOKALIKES.some((g) => g.includes(d) && g.includes(target));
  const distractors = shuffled(
    DIGITS.filter((d) => d !== target && (!lookalike(d) || (known(d) && known(target)))),
    random,
  ).slice(0, optionCount - 1);
  return { target, options: shuffled([target, ...distractors], random) };
}

/** A capital letter or a digit to trace or colour, with the item its progress is kept under. */
export interface GlyphItem {
  glyph: string;
  kind: ToddlerItem['kind'];
  /** the lower-case letter or the digit */
  item: string;
  /** a picture for the letter (its first example word), none for digits */
  emoji?: string;
}

/**
 * Glyphs for tracing and colouring: every letter and digit the child has met, plus the next new ones (the
 * next letters in alphabet order, the next digits in DIGIT_ORDER), so there is always something to pick.
 */
export function glyphPool(
  alphabet: Alphabet,
  letters: Map<string, ToddlerItemStatus>,
  digits: Map<string, ToddlerItemStatus>,
): GlyphItem[] {
  const newLetters = alphabet.letters.filter((l) => !letters.has(l.lower)).slice(0, NEW_LETTERS_AT_ONCE);
  const newDigits = DIGIT_ORDER.filter((d) => !digits.has(d)).slice(0, NEW_LETTERS_AT_ONCE);
  return [
    ...alphabet.letters
      .filter((l) => letters.has(l.lower) || newLetters.includes(l))
      .map((l) => ({ glyph: l.upper, kind: 'LETTER' as const, item: l.lower, emoji: l.words[0]?.emoji })),
    ...DIGIT_ORDER.filter((d) => digits.has(d) || newDigits.includes(d)).map((d) => ({
      glyph: d,
      kind: 'DIGIT' as const,
      item: d,
    })),
  ];
}

/** `count` different glyphs from the pool in random order (fewer if the pool is smaller). */
export function pickGlyphs(pool: GlyphItem[], count: number, random: Random = Math.random): GlyphItem[] {
  return shuffled(pool, random).slice(0, count);
}
