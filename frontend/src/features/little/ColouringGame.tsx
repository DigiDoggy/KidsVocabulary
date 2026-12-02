import { useEffect, useState } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playCorrect, speakAll, unlockAudio } from '../../lib/sound';
import { glyphPool, pickGlyphs, type GlyphItem } from './alphabet';
import { glyphStrokes, pathOf, VIEW_BOX, type Point } from './glyphs';
import { useLittle } from './LittleLayout';
import { RoundDone } from './LittleParts';

/** The child's colours; the server keeps their indexes, so the order never changes. */
export const PALETTE = ['#e8453c', '#ff9f1c', '#ffd23f', '#3bb273', '#4cc9f0', '#3a6ea5', '#9b5de5', '#f15bb5'];
export const PALETTE_NAMES = ['red', 'orange', 'yellow', 'green', 'lightBlue', 'blue', 'purple', 'pink'];

function star(cx: number, cy: number, r: number): string {
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = ((-90 + i * 36) * Math.PI) / 180;
    const len = i % 2 === 0 ? r : r * 0.45;
    return [Math.round((cx + len * Math.cos(a)) * 10) / 10, Math.round((cy + len * Math.sin(a)) * 10) / 10] as Point;
  });
  return `M ${points.map((p) => p.join(' ')).join(' L ')} Z`;
}

/** Background shapes behind the letter, coloured before its strokes. */
const BACKGROUND = [
  'M 50 -10 A 56 70 0 1 1 49.9 -10 Z',
  star(4, -16, 12),
  star(96, 118, 12),
];

/** Regions of a picture: the background shapes, then every stroke of the glyph. */
export function regionCount(glyph: string): number {
  return BACKGROUND.length + (glyphStrokes(glyph)?.length ?? 0);
}

/** A glyph split into regions, each filled with a palette colour (or empty); tappable while colouring. */
export function ColouredGlyph({
  glyph,
  colours,
  onRegion,
  label,
  className = '',
}: {
  glyph: string;
  colours: (number | null)[];
  onRegion?: (region: number) => void;
  label: string;
  className?: string;
}) {
  const { t } = useI18n();
  const strokes = glyphStrokes(glyph) ?? [];
  const [x, y, w, h] = VIEW_BOX;
  const fillOf = (i: number) => (colours[i] == null ? undefined : PALETTE[colours[i]!]);
  const regions = [
    ...BACKGROUND.map((d) => ({ d, stroke: false })),
    ...strokes.map((s) => ({ d: pathOf(s), stroke: true })),
  ];
  function region(r: { d: string; stroke: boolean }, i: number) {
    const colour = fillOf(i);
    const props = r.stroke
      ? { className: `little-colour__stroke${colour ? ' is-filled' : ''}`, style: colour ? { stroke: colour } : undefined }
      : { className: `little-colour__shape${colour ? ' is-filled' : ''}`, style: colour ? { fill: colour } : undefined };
    if (!onRegion) return <path key={i} d={r.d} {...props} />;
    return (
      <path
        key={i}
        d={r.d}
        {...props}
        role="button"
        tabIndex={0}
        aria-label={t('little.regionLabel', { n: i + 1 })}
        onClick={() => onRegion(i)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onRegion(i);
          }
        }}
      />
    );
  }

  return (
    <svg className={`little-colour ${className}`} viewBox={`${x} ${y} ${w} ${h}`} role={onRegion ? 'group' : 'img'} aria-label={label}>
      {/* background shapes first, then the dark outline of the strokes, then the strokes themselves */}
      {regions.map((r, i) => (r.stroke ? null : region(r, i)))}
      {strokes.map((s, i) => (
        <path key={`edge${i}`} className="little-colour__edge" d={pathOf(s)} />
      ))}
      {regions.map((r, i) => (r.stroke ? region(r, i) : null))}
    </svg>
  );
}

/** Colouring: tap a colour, then tap a part of the big letter; a finished picture goes into the album. */
export function ColouringGame() {
  const { t } = useI18n();
  usePageTitle(t('little.games.COLOURING'));
  const [round, setRound] = useState(0);
  return <Picture key={round} onAgain={() => setRound((r) => r + 1)} />;
}

function Picture({ onAgain }: { onAgain: () => void }) {
  const { t } = useI18n();
  const { alphabet, letters, digits, lang, soundOn, saveColouring } = useLittle();
  const [item] = useState<GlyphItem>(() => pickGlyphs(glyphPool(alphabet, letters, digits), 1)[0]);
  const [colours, setColours] = useState<(number | null)[]>(() => Array(regionCount(item.glyph)).fill(null));
  const [colour, setColour] = useState(0);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);
  const complete = colours.every((c) => c !== null);

  useEffect(() => {
    if (soundOn) speakAll([{ text: item.item, lang }]);
  }, [item, lang, soundOn]);

  async function finish() {
    unlockAudio();
    setSaving(true);
    const sticker = await saveColouring(item.glyph, colours as number[]);
    if (soundOn) playCorrect();
    setDone(sticker);
  }

  if (done !== undefined) return <RoundDone sticker={done} onAgain={onAgain} />;
  return (
    <section className="little__game">
      <div className="little-colouring">
        <ColouredGlyph
          glyph={item.glyph}
          colours={colours}
          label={t('little.colourLabel', { glyph: item.glyph })}
          onRegion={(i) => {
            unlockAudio();
            setColours((all) => all.map((c, k) => (k === i ? colour : c)));
          }}
        />
        {item.emoji && (
          <span className="little-trace__emoji" aria-hidden="true">
            {item.emoji}
          </span>
        )}
      </div>
      <div className="little-palette" role="radiogroup" aria-label={t('little.palette')}>
        {PALETTE.map((c, i) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={colour === i}
            aria-label={t(`little.colours.${PALETTE_NAMES[i]}`)}
            className={`little-palette__swatch${colour === i ? ' is-picked' : ''}`}
            style={{ background: c }}
            onClick={() => setColour(i)}
          />
        ))}
      </div>
      {complete && (
        <button type="button" className="btn btn--accent btn--huge" disabled={saving} onClick={() => void finish()}>
          <span aria-hidden="true">✅</span> {t('little.ready')}
        </button>
      )}
    </section>
  );
}
