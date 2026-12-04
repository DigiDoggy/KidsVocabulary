import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playCorrect, playTryAgain, speakAll, unlockAudio } from '../../lib/sound';
import { alphabetFor, shuffled } from './alphabet';
import { Draggable } from './Drag';
import { useLittle } from './LittleLayout';
import { NEXT_TASK_MS, RoundDone, RoundDots } from './LittleParts';
import { picturesFor, pieceGrid, PUZZLE_PIECES, trayOrder, type Picture } from './youngest';

/** Puzzle: a picture cut into 2, 3 and then 4 pieces; each piece goes back to its place. */
export function PuzzleGame() {
  const { t } = useI18n();
  usePageTitle(t('little.games.PUZZLE'));
  const [round, setRound] = useState(0);
  return <PuzzleRound key={round} onAgain={() => setRound((r) => r + 1)} />;
}

/** One piece of the picture: the whole picture moved behind a window of the piece's size. */
function Piece({ emoji, index, pieces }: { emoji: string; index: number; pieces: number }) {
  const { cols, rows } = pieceGrid(pieces);
  const style = {
    '--cols': cols,
    '--rows': rows,
    '--col': index % cols,
    '--row': Math.floor(index / cols),
  } as CSSProperties;
  return (
    <span className="little-piece" style={style} aria-hidden="true">
      <span className="little-piece__picture">{emoji}</span>
    </span>
  );
}

function PuzzleRound({ onAgain }: { onAgain: () => void }) {
  const { t } = useI18n();
  const { uiLang, soundOn, finishRound, little } = useLittle();
  const [pictures] = useState<Picture[]>(() =>
    shuffled(picturesFor(alphabetFor(uiLang)), Math.random).slice(0, PUZZLE_PIECES.length),
  );
  const [step, setStep] = useState(0);
  const pieces = PUZZLE_PIECES[step];
  const picture = pictures[step];
  const tray = useMemo(() => trayOrder(pieces), [pieces]);
  const [placed, setPlaced] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [oops, setOops] = useState<number | null>(null);
  const [misses, setMisses] = useState<Record<number, number>>({});
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);
  const complete = placed.length === pieces;
  const { cols } = pieceGrid(pieces);

  useEffect(() => {
    if (soundOn) speakAll([{ text: t('little.puzzlePrompt'), lang: uiLang }]);
  }, [t, uiLang, soundOn]);

  useEffect(() => {
    if (oops === null) return undefined;
    const timer = setTimeout(() => setOops(null), 600);
    return () => clearTimeout(timer);
  }, [oops]);

  function put(piece: number, slot: number | null) {
    unlockAudio();
    setSelected(null);
    if (slot === null) return;
    if (slot !== piece) {
      setOops(piece);
      setMisses((m) => ({ ...m, [piece]: (m[piece] ?? 0) + 1 }));
      if (soundOn) playTryAgain();
      return;
    }
    const now = [...placed, piece];
    setPlaced(now);
    if (now.length < pieces) return;
    if (soundOn) {
      playCorrect();
      setTimeout(() => speakAll([{ text: picture.word, lang: uiLang }]), 400);
    }
    setTimeout(() => {
      if (step + 1 >= PUZZLE_PIECES.length) {
        void finishRound('PUZZLE').then((s) => setDone(s));
      } else {
        setStep(step + 1);
        setPlaced([]);
        setMisses({});
      }
    }, NEXT_TASK_MS);
  }

  const hinted = little.hints ? tray.find((p) => !placed.includes(p) && (misses[p] ?? 0) >= 2) : undefined;

  if (done !== undefined) return <RoundDone sticker={done} onAgain={onAgain} />;
  return (
    <section className="little__game">
      <RoundDots done={step} total={PUZZLE_PIECES.length} />
      <p className="little__prompt">{t('little.puzzlePrompt')}</p>
      <div
        className={`little-puzzle${complete ? ' is-done' : ''}`}
        style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}
        role="group"
        aria-label={complete ? picture.word : t('little.puzzleBoard')}
      >
        {Array.from({ length: pieces }, (_, slot) => (
          <button
            key={`${step}-${slot}`}
            type="button"
            data-drop={slot}
            aria-label={t('little.slotLabel', { n: slot + 1 })}
            className={`little-puzzle__slot${placed.includes(slot) ? ' is-filled' : ''}${hinted === slot ? ' little-option--hint' : ''}`}
            onClick={() => selected !== null && put(selected, slot)}
          >
            <span className={placed.includes(slot) ? '' : 'little-puzzle__guide'}>
              <Piece emoji={picture.emoji} index={slot} pieces={pieces} />
            </span>
          </button>
        ))}
      </div>
      <div className="little-puzzle__tray">
        {tray
          .filter((p) => !placed.includes(p))
          .map((p) => (
            <Draggable
              key={`${step}-${p}`}
              label={t('little.pieceLabel', { n: tray.indexOf(p) + 1 })}
              className={oops === p ? 'little-option--oops' : ''}
              selected={selected === p}
              onTap={() => {
                unlockAudio();
                setSelected(selected === p ? null : p);
              }}
              onDrop={(target) => put(p, target === null ? null : Number(target))}
            >
              <Piece emoji={picture.emoji} index={p} pieces={pieces} />
            </Draggable>
          ))}
      </div>
    </section>
  );
}
