/*
 * Stroke data for tracing and colouring (DESIGN.md §5.2, milestone 13): capital print letters of every
 * toddler alphabet and the digits, drawn as strokes in the order a child writes them.
 *
 * Coordinates: x 0..100, y 10 (cap height) .. 110 (baseline); accents sit above, from y -25.
 * A stroke is a polyline sampled from lines and arcs; a stroke with one point is a dot (just touch it).
 * Cyrillic keys are written as code points, like everywhere else in the code.
 */

export type Point = [number, number];
export type Stroke = Point[];

/** The drawing area in glyph units: x, y, width, height. */
export const VIEW_BOX = [-10, -30, 120, 160] as const;
/** Distance between checkpoints along a stroke. */
export const CHECK_STEP = 10;
/** How close a finger has to come to a checkpoint. */
export const TOLERANCE = 13;

// --- building blocks ---------------------------------------------------------------------------------

function line(x1: number, y1: number, x2: number, y2: number): Stroke {
  return [
    [x1, y1],
    [x2, y2],
  ];
}

function poly(...points: Point[]): Stroke {
  return points;
}

/** An elliptic arc from angle a0 to a1 in degrees (0 = right, 90 = down, as on screen). */
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): Stroke {
  const steps = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 10));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
    return [round(cx + rx * Math.cos(a)), round(cy + ry * Math.sin(a))] as Point;
  });
}

/** Joins pieces into one stroke; a piece that starts where the previous one ended is not doubled. */
function join(...pieces: Stroke[]): Stroke {
  const out: Stroke = [];
  for (const piece of pieces) {
    for (const p of piece) {
      const last = out[out.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
    }
  }
  return out;
}

function dot(x: number, y: number): Stroke {
  return [[x, y]];
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

const cp = (code: number) => String.fromCodePoint(code);

// accents over a capital
const DIAERESIS: Stroke[] = [dot(36, -6), dot(64, -6)];
const TILDE: Stroke[] = [
  Array.from({ length: 9 }, (_, i) => [28 + i * 5.5, round(-6 - 6 * Math.sin((i / 8) * 2 * Math.PI))] as Point),
];
const CARON: Stroke[] = [poly([32, -16], [50, -3], [68, -16])];
const BREVE: Stroke[] = [arc(50, -16, 16, 11, 180, 0)];

// shared shapes
const O_SHAPE: Stroke[] = [arc(50, 60, 36, 50, -90, -450)];
const E_SHAPE: Stroke[] = [line(25, 10, 25, 110), line(25, 10, 80, 10), line(25, 60, 70, 60), line(25, 110, 80, 110)];
const B_SHAPE: Stroke[] = [
  line(22, 10, 22, 110),
  join(line(22, 10, 48, 10), arc(48, 34, 24, 24, -90, 90), line(48, 58, 22, 58), line(22, 58, 52, 58),
    arc(52, 84, 26, 26, -90, 90), line(52, 110, 22, 110)),
];
const P_SHAPE: Stroke[] = [line(22, 10, 22, 110), join(line(22, 10, 48, 10), arc(48, 36, 26, 26, -90, 90), line(48, 62, 22, 62))];
const ZE_SHAPE: Stroke[] = [join(arc(48, 34, 28, 24, -160, 90), arc(48, 84, 32, 26, -90, 160))];
const I_SHAPE: Stroke[] = [poly([22, 10], [22, 110], [78, 10], [78, 110])];
const SOFT_BOWL = (x: number, w: number) => join(line(x, 58, x + w, 58), arc(x + w, 84, 26, 26, -90, 90), line(x + w, 110, x, 110));

const LATIN: Record<string, Stroke[]> = {
  A: [line(50, 10, 15, 110), line(50, 10, 85, 110), line(28, 72, 72, 72)],
  B: B_SHAPE,
  C: [arc(54, 60, 34, 50, -40, -320)],
  D: [line(20, 10, 20, 110), join(line(20, 10, 40, 10), arc(40, 60, 42, 50, -90, 90), line(40, 110, 20, 110))],
  E: E_SHAPE,
  F: [line(25, 10, 25, 110), line(25, 10, 80, 10), line(25, 60, 70, 60)],
  G: [join(arc(54, 60, 34, 50, -40, -360), line(88, 60, 60, 60))],
  H: [line(20, 10, 20, 110), line(80, 10, 80, 110), line(20, 60, 80, 60)],
  I: [line(50, 10, 50, 110)],
  J: [join(line(65, 10, 65, 85), arc(45, 85, 20, 25, 0, 180))],
  K: [line(22, 10, 22, 110), poly([78, 10], [24, 62], [80, 110])],
  L: [poly([25, 10], [25, 110], [80, 110])],
  M: [poly([15, 110], [15, 10], [50, 75], [85, 10], [85, 110])],
  N: [poly([20, 110], [20, 10], [80, 110], [80, 10])],
  O: O_SHAPE,
  P: P_SHAPE,
  Q: [...O_SHAPE, line(58, 85, 86, 116)],
  R: [...P_SHAPE, line(45, 62, 80, 110)],
  S: [join(arc(50, 35, 30, 25, -30, -270), arc(50, 85, 32, 25, -90, 150))],
  T: [line(15, 10, 85, 10), line(50, 10, 50, 110)],
  U: [join(line(20, 10, 20, 75), arc(50, 75, 30, 35, 180, 0), line(80, 75, 80, 10))],
  V: [poly([15, 10], [50, 110], [85, 10])],
  W: [poly([8, 10], [28, 110], [50, 35], [72, 110], [92, 10])],
  X: [line(18, 10, 82, 110), line(82, 10, 18, 110)],
  Y: [line(18, 10, 50, 60), poly([82, 10], [50, 60], [50, 110])],
  Z: [poly([18, 10], [82, 10], [18, 110], [82, 110])],
  // capital sharp s
  ẞ: [join(line(22, 110, 22, 35), arc(47, 35, 25, 25, 180, 330), line(68.7, 22.5, 47, 56), arc(52, 82, 30, 27, -100, 100), line(46.8, 108.6, 36, 108.6))],
};

const LATIN_ACCENTED: Record<string, Stroke[]> = {
  Ä: [...LATIN.A, ...DIAERESIS],
  Ö: [...O_SHAPE, ...DIAERESIS],
  Ü: [...LATIN.U, ...DIAERESIS],
  Õ: [...O_SHAPE, ...TILDE],
  Š: [...LATIN.S, ...CARON],
  Ž: [...LATIN.Z, ...CARON],
};

/** Russian capitals, keyed by code point (A = U+0410 ... YA = U+042F, YO = U+0401). */
const CYRILLIC: Record<string, Stroke[]> = {
  [cp(0x0410)]: LATIN.A,
  [cp(0x0411)]: [line(22, 10, 22, 110), line(22, 10, 78, 10), SOFT_BOWL(22, 28)],
  [cp(0x0412)]: B_SHAPE,
  [cp(0x0413)]: [line(25, 10, 25, 110), line(25, 10, 80, 10)],
  [cp(0x0414)]: [poly([38, 10], [30, 60], [18, 92]), poly([38, 10], [78, 10], [78, 92]), poly([10, 114], [10, 92], [90, 92], [90, 114])],
  [cp(0x0415)]: E_SHAPE,
  [cp(0x0401)]: [...E_SHAPE, ...DIAERESIS],
  [cp(0x0416)]: [line(50, 10, 50, 110), poly([14, 10], [50, 58], [14, 110]), poly([86, 10], [50, 58], [86, 110])],
  [cp(0x0417)]: ZE_SHAPE,
  [cp(0x0418)]: I_SHAPE,
  [cp(0x0419)]: [...I_SHAPE, ...BREVE],
  [cp(0x041a)]: LATIN.K,
  [cp(0x041b)]: [poly([12, 110], [34, 10], [80, 10], [80, 110])],
  [cp(0x041c)]: LATIN.M,
  [cp(0x041d)]: LATIN.H,
  [cp(0x041e)]: O_SHAPE,
  [cp(0x041f)]: [poly([22, 110], [22, 10], [78, 10], [78, 110])],
  [cp(0x0420)]: P_SHAPE,
  [cp(0x0421)]: LATIN.C,
  [cp(0x0422)]: LATIN.T,
  [cp(0x0423)]: [line(18, 10, 52, 64), line(82, 10, 36, 110)],
  [cp(0x0424)]: [line(50, 10, 50, 110), arc(50, 55, 38, 27, -90, -450)],
  [cp(0x0425)]: LATIN.X,
  [cp(0x0426)]: [poly([20, 10], [20, 96], [86, 96], [86, 116]), line(74, 10, 74, 96)],
  [cp(0x0427)]: [join(line(22, 10, 22, 42), arc(44, 42, 22, 18, 180, 90), line(44, 60, 78, 60)), line(78, 10, 78, 110)],
  [cp(0x0428)]: [poly([15, 10], [15, 110], [85, 110], [85, 10]), line(50, 10, 50, 110)],
  [cp(0x0429)]: [poly([14, 10], [14, 96], [90, 96], [90, 116]), line(46, 10, 46, 96), line(78, 10, 78, 96)],
  [cp(0x042a)]: [poly([10, 10], [32, 10], [32, 110]), SOFT_BOWL(32, 26)],
  [cp(0x042b)]: [line(18, 10, 18, 110), SOFT_BOWL(18, 20), line(84, 10, 84, 110)],
  [cp(0x042c)]: [line(25, 10, 25, 110), SOFT_BOWL(25, 27)],
  [cp(0x042d)]: [arc(48, 60, 34, 50, -140, 140), line(42, 60, 82, 60)],
  [cp(0x042e)]: [line(14, 10, 14, 110), line(14, 60, 38, 60), arc(64, 60, 24, 50, -90, -450)],
  [cp(0x042f)]: [line(78, 10, 78, 110), join(line(78, 10, 48, 10), arc(48, 36, 26, 26, -90, -270), line(48, 62, 78, 62)), line(52, 62, 18, 110)],
};

const DIGIT_GLYPHS: Record<string, Stroke[]> = {
  '0': [arc(50, 60, 30, 50, -90, -450)],
  '1': [poly([28, 32], [56, 10], [56, 110])],
  '2': [join(arc(50, 36, 28, 26, -165, 15), line(77, 42.7, 20, 110), line(20, 110, 82, 110))],
  '3': ZE_SHAPE,
  '4': [poly([64, 10], [16, 78], [86, 78]), line(64, 10, 64, 110)],
  '5': [join(line(30, 10, 28.8, 58.8), arc(50, 80, 30, 30, -135, 150)), line(30, 10, 78, 10)],
  '6': [join(arc(68, 62, 44, 52, -115, -180), line(24, 62, 24, 84), arc(50, 84, 26, 26, 180, -180))],
  '7': [poly([18, 10], [82, 10], [40, 110])],
  '8': [arc(50, 34, 24, 24, 90, 450), arc(50, 84, 26, 26, -90, 270)],
  '9': [join(arc(50, 36, 26, 26, 0, -360), line(76, 36, 76, 110))],
};

const GLYPHS: Record<string, Stroke[]> = { ...LATIN, ...LATIN_ACCENTED, ...CYRILLIC, ...DIGIT_GLYPHS };

/** The strokes of a capital letter or a digit; undefined for anything else. */
export function glyphStrokes(glyph: string): Stroke[] | undefined {
  return GLYPHS[glyph];
}

// --- geometry ----------------------------------------------------------------------------------------

function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Points every `step` units along the stroke, its start and end included. */
export function checkpoints(stroke: Stroke, step = CHECK_STEP): Point[] {
  if (stroke.length === 1) return [stroke[0]];
  const out: Point[] = [stroke[0]];
  let carried = 0;
  for (let i = 1; i < stroke.length; i++) {
    const a = stroke[i - 1];
    const b = stroke[i];
    const len = distance(a, b);
    let at = step - carried;
    while (at <= len) {
      const t = at / len;
      out.push([round(a[0] + (b[0] - a[0]) * t), round(a[1] + (b[1] - a[1]) * t)]);
      at += step;
    }
    carried = len - (at - step);
  }
  const end = stroke[stroke.length - 1];
  if (distance(out[out.length - 1], end) > step / 3) out.push(end);
  else out[out.length - 1] = end;
  return out;
}

/** SVG path data of a stroke (a dot is drawn by its round cap). */
export function pathOf(stroke: Stroke): string {
  if (stroke.length === 1) return `M ${stroke[0][0]} ${stroke[0][1]} l 0.01 0`;
  return stroke.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ');
}

/**
 * Follows a finger along one stroke: `reached` is how many checkpoints were passed, in order. A finger that
 * starts away from the first checkpoint reaches nothing; one that wanders far from the next checkpoint
 * loses the stroke (the child starts it again).
 */
export function follow(points: Point[], reached: number, finger: Point, tolerance = TOLERANCE): number {
  let next = reached;
  while (next < points.length && distance(points[next], finger) <= tolerance) next++;
  if (next === 0) return 0;
  if (next < points.length && distance(points[next], finger) > tolerance * 3 && distance(points[next - 1], finger) > tolerance * 2) {
    return -1;
  }
  return next;
}

/** Where a stroke starts and which way it goes first, for the numbered start arrow. */
export function startArrow(stroke: Stroke): { at: Point; angle: number } {
  const at = stroke[0];
  const to = stroke.find((p) => distance(p, at) > 3) ?? at;
  return { at, angle: (Math.atan2(to[1] - at[1], to[0] - at[0]) * 180) / Math.PI };
}
