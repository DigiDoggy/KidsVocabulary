import { useEffect, useMemo, useState } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playCorrect, speakAll, unlockAudio } from '../../lib/sound';
import { alphabetFor } from './alphabet';
import { useLittle } from './LittleLayout';
import { NEXT_TASK_MS, RoundDone, RoundDots } from './LittleParts';
import { MEMORY_BOARDS, memoryBoard, picturesFor, type Card } from './youngest';

/** Two open cards that do not match stay open this long. */
export const MISMATCH_MS = 1200;

/** Memory pairs: turn two cards; a pair stays open and its word is spoken. 4 cards, then 6. */
export function MemoryGame() {
  const { t } = useI18n();
  usePageTitle(t('little.games.MEMORY'));
  const [round, setRound] = useState(0);
  return <MemoryRound key={round} onAgain={() => setRound((r) => r + 1)} />;
}

function MemoryRound({ onAgain }: { onAgain: () => void }) {
  const { t } = useI18n();
  const { uiLang, soundOn, finishRound } = useLittle();
  const pictures = useMemo(() => picturesFor(alphabetFor(uiLang)), [uiLang]);
  const [board, setBoard] = useState(0);
  const [cards, setCards] = useState<Card[]>(() => memoryBoard(pictures, MEMORY_BOARDS[0]));
  const [open, setOpen] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);

  useEffect(() => {
    if (soundOn) speakAll([{ text: t('little.memoryPrompt'), lang: uiLang }]);
  }, [t, uiLang, soundOn]);

  // two cards that do not match turn back after a moment
  useEffect(() => {
    if (open.length < 2) return undefined;
    const timer = setTimeout(() => setOpen([]), MISMATCH_MS);
    return () => clearTimeout(timer);
  }, [open]);

  function turn(card: Card) {
    unlockAudio();
    if (matched.includes(card.id) || open.includes(card.id) || open.length >= 2) return;
    if (soundOn) speakAll([{ text: card.picture.word, lang: uiLang }]);
    if (open.length === 0) {
      setOpen([card.id]);
      return;
    }
    const first = cards.find((c) => c.id === open[0])!;
    if (first.picture.emoji !== card.picture.emoji) {
      setOpen([first.id, card.id]);
      return;
    }
    const now = [...matched, first.id, card.id];
    setMatched(now);
    setOpen([]);
    if (soundOn) playCorrect();
    if (now.length < cards.length) return;
    setTimeout(() => {
      if (board + 1 >= MEMORY_BOARDS.length) {
        void finishRound('MEMORY').then((s) => setDone(s));
      } else {
        setBoard(board + 1);
        setCards(memoryBoard(pictures, MEMORY_BOARDS[board + 1]));
        setMatched([]);
      }
    }, NEXT_TASK_MS);
  }

  if (done !== undefined) return <RoundDone sticker={done} onAgain={onAgain} />;
  return (
    <section className="little__game">
      <RoundDots done={board} total={MEMORY_BOARDS.length} />
      <p className="little__prompt">{t('little.memoryPrompt')}</p>
      <div className={`little-memory little-memory--${cards.length}`}>
        {cards.map((card, i) => {
          const shown = open.includes(card.id) || matched.includes(card.id);
          return (
            <button
              key={`${board}-${card.id}`}
              type="button"
              className={`little-card${shown ? ' is-open' : ''}${matched.includes(card.id) ? ' is-matched' : ''}`}
              aria-label={shown ? card.picture.word : t('little.card', { n: i + 1 })}
              onClick={() => turn(card)}
            >
              <span aria-hidden="true">{shown ? card.picture.emoji : '❓'}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
