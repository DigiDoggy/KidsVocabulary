import { useCallback, useEffect, useState } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playCorrect, playTryAgain, speakAll, unlockAudio } from '../../lib/sound';
import { PALETTE, PALETTE_NAMES } from './ColouringGame';
import { Draggable } from './Drag';
import { useLittle } from './LittleLayout';
import { ListenButton, NEXT_TASK_MS, RoundDone, RoundDots } from './LittleParts';
import { SORT_ORDER, sortTask, type Basket, type Shape, type SortObject, type SortTask } from './youngest';

/** Sorting: things go into two baskets by colour, then by size, then by shape. */
export function SortingGame() {
  const { t } = useI18n();
  usePageTitle(t('little.games.SORTING'));
  const [round, setRound] = useState(0);
  return <SortingRound key={round} onAgain={() => setRound((r) => r + 1)} />;
}

const SHAPE_PATHS: Record<Shape, string> = {
  circle: 'M 50 8 A 42 42 0 1 1 49.9 8 Z',
  square: 'M 12 12 H 88 V 88 H 12 Z',
  triangle: 'M 50 8 L 94 90 H 6 Z',
};

export function ShapeView({ shape, colour, outline = false }: { shape: Shape; colour?: number; outline?: boolean }) {
  return (
    <svg className={`little-shape${outline ? ' little-shape--outline' : ''}`} viewBox="0 0 100 100" aria-hidden="true">
      <path d={SHAPE_PATHS[shape]} style={colour === undefined ? undefined : { fill: PALETTE[colour] }} />
    </svg>
  );
}

function ObjectView({ object }: { object: SortObject }) {
  if (object.emoji) {
    return (
      <span className={`little-sort__emoji${object.big ? ' is-big' : ''}`} aria-hidden="true">
        {object.emoji}
      </span>
    );
  }
  return <ShapeView shape={object.shape!} colour={object.colour} />;
}

function useLabels() {
  const { t } = useI18n();
  const colourName = (c: number) => t(`little.colours.${PALETTE_NAMES[c]}`);
  const object = (o: SortObject) =>
    o.emoji
      ? t(o.big ? 'little.sizes.big' : 'little.sizes.small')
      : t('little.shapeLabel', { colour: colourName(o.colour!), shape: t(`little.shapes.${o.shape}`) });
  const basket = (b: Basket) =>
    t('little.basket', {
      what:
        b.colour !== undefined
          ? colourName(b.colour)
          : b.shape
            ? t(`little.shapes.${b.shape}`)
            : t(b.big ? 'little.sizes.big' : 'little.sizes.small'),
    });
  return { object, basket };
}

function SortingRound({ onAgain }: { onAgain: () => void }) {
  const { t } = useI18n();
  const { uiLang, soundOn, finishRound, little } = useLittle();
  const labels = useLabels();
  const [step, setStep] = useState(0);
  const [task, setTask] = useState<SortTask>(() => sortTask(SORT_ORDER[0]));
  const [placed, setPlaced] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [oops, setOops] = useState<number | null>(null);
  const [misses, setMisses] = useState<Record<number, number>>({});
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);

  const prompt = useCallback(() => {
    speakAll([{ text: t(`little.sort.${task.kind}`), lang: uiLang }]);
  }, [t, task, uiLang]);

  useEffect(() => {
    if (soundOn) prompt();
  }, [prompt, soundOn]);

  useEffect(() => {
    if (oops === null) return undefined;
    const timer = setTimeout(() => setOops(null), 600);
    return () => clearTimeout(timer);
  }, [oops]);

  function put(object: SortObject, basket: number | null) {
    unlockAudio();
    setSelected(null);
    if (basket === null) return;
    if (basket !== object.basket) {
      setOops(object.id);
      setMisses((m) => ({ ...m, [object.id]: (m[object.id] ?? 0) + 1 }));
      if (soundOn) playTryAgain();
      return;
    }
    const now = [...placed, object.id];
    setPlaced(now);
    if (soundOn) playCorrect();
    if (now.length < task.objects.length) return;
    setTimeout(() => {
      if (step + 1 >= SORT_ORDER.length) {
        void finishRound('SORTING').then((s) => setDone(s));
      } else {
        setStep(step + 1);
        setTask(sortTask(SORT_ORDER[step + 1]));
        setPlaced([]);
        setMisses({});
      }
    }, NEXT_TASK_MS);
  }

  // after two misses with one thing its basket wiggles (unless the parent turned hints off)
  const hinted = little.hints
    ? task.objects.find((o) => !placed.includes(o.id) && (misses[o.id] ?? 0) >= 2)
    : undefined;
  const waiting = task.objects.filter((o) => !placed.includes(o.id));
  const chosen = task.objects.find((o) => o.id === selected);

  if (done !== undefined) return <RoundDone sticker={done} onAgain={onAgain} />;
  return (
    <section className="little__game">
      <RoundDots done={step} total={SORT_ORDER.length} />
      <p className="little__prompt">
        {t(`little.sort.${task.kind}`)}
        <ListenButton onListen={prompt} />
      </p>
      <div className="little-sort__things" data-testid="things">
        {waiting.map((o) => (
          <Draggable
            key={`${step}-${o.id}`}
            label={labels.object(o)}
            className={`little-sort__thing${oops === o.id ? ' little-option--oops' : ''}`}
            selected={selected === o.id}
            onTap={() => {
              unlockAudio();
              setSelected(selected === o.id ? null : o.id);
            }}
            onDrop={(target) => put(o, target === null ? null : Number(target))}
          >
            <ObjectView object={o} />
          </Draggable>
        ))}
      </div>
      <div className="little-sort__baskets">
        {task.baskets.map((b, i) => (
          <button
            key={i}
            type="button"
            data-drop={i}
            aria-label={labels.basket(b)}
            className={`little-basket${hinted?.basket === i ? ' little-option--hint' : ''}`}
            onClick={() => chosen && put(chosen, i)}
          >
            <span className="little-basket__sample" aria-hidden="true">
              {b.colour !== undefined ? (
                <span className="little-basket__swatch" style={{ background: PALETTE[b.colour] }} />
              ) : b.shape ? (
                <ShapeView shape={b.shape} outline />
              ) : (
                <span className={`little-basket__size${b.big ? ' is-big' : ''}`}>{task.objects[0].emoji}</span>
              )}
            </span>
            <span className="little-basket__inside" aria-hidden="true">
              {task.objects
                .filter((o) => o.basket === i && placed.includes(o.id))
                .map((o) => (
                  <span key={o.id} className="little-basket__item">
                    <ObjectView object={o} />
                  </span>
                ))}
            </span>
            <span className="little-basket__icon" aria-hidden="true">
              🧺
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
