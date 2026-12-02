import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playCorrect, speakAll, unlockAudio } from '../../lib/sound';
import { glyphPool, pickGlyphs, type GlyphItem } from './alphabet';
import { checkpoints, follow, glyphStrokes, pathOf, startArrow, VIEW_BOX, type Point } from './glyphs';
import { useLittle } from './LittleLayout';
import { NEXT_TASK_MS, RoundDone, RoundDots } from './LittleParts';

/** Glyphs in one tracing round: tracing takes longer than a tap, so a round is shorter. */
export const TRACING_ROUND = 3;

/** Draw a big letter or digit with a finger, stroke by stroke, along its dotted outline. */
export function TracingGame() {
  const { t } = useI18n();
  usePageTitle(t('little.games.TRACING'));
  const [round, setRound] = useState(0);
  return <TracingRound key={round} onAgain={() => setRound((r) => r + 1)} />;
}

function TracingRound({ onAgain }: { onAgain: () => void }) {
  const { alphabet, letters, digits, lang, record, finishRound, soundOn } = useLittle();
  // picked once per round, so progress saved during the round does not reshuffle it
  const [glyphs] = useState(() => pickGlyphs(glyphPool(alphabet, letters, digits), TRACING_ROUND));
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);
  const current = glyphs[step];

  useEffect(() => {
    if (soundOn && current) speakAll([{ text: current.item, lang }]);
  }, [current, lang, soundOn]);

  function traced() {
    record(current.kind, current.item, 'SEEN');
    if (soundOn) {
      playCorrect();
      setTimeout(() => speakAll([{ text: current.item, lang }]), 400);
    }
    setTimeout(() => {
      if (step + 1 >= glyphs.length) void finishRound('TRACING').then((s) => setDone(s));
      else setStep(step + 1);
    }, NEXT_TASK_MS);
  }

  if (done !== undefined) return <RoundDone sticker={done} onAgain={onAgain} />;
  return (
    <section className="little__game">
      <RoundDots done={step} total={glyphs.length} />
      <Tracer key={step} item={current} onDone={traced} />
    </section>
  );
}

/** Converts a pointer position to glyph units (the SVG keeps the view box's aspect ratio). */
function toGlyph(svg: SVGSVGElement, e: { clientX: number; clientY: number }): Point {
  const r = svg.getBoundingClientRect();
  const [x, y, w, h] = VIEW_BOX;
  return [x + ((e.clientX - r.left) / (r.width || 1)) * w, y + ((e.clientY - r.top) / (r.height || 1)) * h];
}

function Tracer({ item, onDone }: { item: GlyphItem; onDone: () => void }) {
  const { t } = useI18n();
  const strokes = glyphStrokes(item.glyph) ?? [];
  const points = useMemo(() => strokes.map((s) => checkpoints(s)), [strokes]);
  const [stroke, setStroke] = useState(0);
  const [reached, setReached] = useState(0);
  const drawing = useRef(false);
  const svg = useRef<SVGSVGElement>(null);
  const finished = stroke >= strokes.length;

  function move(e: ReactPointerEvent<SVGSVGElement>, starting: boolean) {
    if (finished || !svg.current || (!starting && !drawing.current)) return;
    const at = follow(points[stroke], starting ? 0 : reached, toGlyph(svg.current, e));
    if (at < 0) {
      // wandered off: this stroke starts again
      drawing.current = false;
      setReached(0);
      return;
    }
    if (starting) {
      if (at === 0) return;
      drawing.current = true;
      svg.current.setPointerCapture?.(e.pointerId);
    }
    if (at >= points[stroke].length) {
      drawing.current = false;
      setReached(0);
      setStroke(stroke + 1);
      if (stroke + 1 >= strokes.length) onDone();
    } else {
      setReached(at);
    }
  }

  function up() {
    if (!drawing.current) return;
    drawing.current = false;
    setReached(0);
  }

  const [x, y, w, h] = VIEW_BOX;
  const arrow = !finished ? startArrow(strokes[stroke]) : null;
  const partial = !finished && reached > 1 ? pathOf(points[stroke].slice(0, reached)) : null;
  return (
    <div className="little-trace">
      <svg
        ref={svg}
        className={`little-trace__glyph${finished ? ' is-done' : ''}`}
        viewBox={`${x} ${y} ${w} ${h}`}
        role="img"
        aria-label={t('little.traceLabel', { glyph: item.glyph })}
        onPointerDown={(e) => {
          unlockAudio();
          move(e, true);
        }}
        onPointerMove={(e) => move(e, false)}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {strokes.map((s, i) => (
          <path key={`track${i}`} className="little-trace__track" d={pathOf(s)} />
        ))}
        {strokes.map((s, i) =>
          i < stroke ? (
            <path key={`ink${i}`} className="little-trace__ink" d={pathOf(s)} />
          ) : (
            <path key={`guide${i}`} className={`little-trace__guide${i === stroke ? ' is-current' : ''}`} d={pathOf(s)} />
          ),
        )}
        {partial && <path className="little-trace__ink" d={partial} />}
        {arrow && (
          <g className="little-trace__start" transform={`translate(${arrow.at[0]} ${arrow.at[1]})`}>
            {strokes[stroke].length > 1 && (
              <path className="little-trace__arrow" transform={`rotate(${arrow.angle})`} d="M 10 -6 L 20 0 L 10 6 Z" />
            )}
            <circle r="8" />
            <text y="4">{stroke + 1}</text>
          </g>
        )}
      </svg>
      {item.emoji && (
        <span className="little-trace__emoji" aria-hidden="true">
          {item.emoji}
        </span>
      )}
    </div>
  );
}
