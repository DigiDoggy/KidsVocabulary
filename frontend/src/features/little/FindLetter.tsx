import { useCallback, useEffect, useRef, useState } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playCorrect, playTryAgain, speakAll, unlockAudio } from '../../lib/sound';
import { countAnswer, letterTask, type LetterTask } from './alphabet';
import { sayLetter } from './LetterIntro';
import { useLittle } from './LittleLayout';
import { ListenButton, NEXT_TASK_MS, Option, ROUND_TASKS, RoundDone, RoundDots, useTaskState } from './LittleParts';

/** Letters to pick from in every task. */
const OPTIONS = 3;

/**
 * "Where is the letter M?" with three letters to pick from. Missed letters come back more often in the next
 * tasks and rounds, letters answered right less often (see letterWeights).
 */
export function FindLetter() {
  const { t } = useI18n();
  const ctx = useLittle();
  usePageTitle(t('little.games.FIND_LETTER'));
  const [round, setRound] = useState(0);
  // first-tap misses per letter, kept across rounds while the game is open
  const misses = useRef(new Map<string, number>());
  return <FindRound key={round} onAgain={() => setRound((r) => r + 1)} ctx={ctx} misses={misses.current} />;
}

function FindRound({
  onAgain,
  ctx,
  misses,
}: {
  onAgain: () => void;
  ctx: ReturnType<typeof useLittle>;
  misses: Map<string, number>;
}) {
  const { t } = useI18n();
  const { alphabet, letters, lang, uiLang, record, finishRound, soundOn } = ctx;
  const [step, setStep] = useState(0);
  const [task, setTask] = useState<LetterTask>(() => letterTask(alphabet, letters, OPTIONS, null, Math.random, misses));
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);
  const answer = useTaskState(task);

  const prompt = useCallback(() => {
    // "Kus on" + letter + "täht?": the words around the letter come from the child's UI language
    speakAll([
      { text: t('little.whereIs'), lang: uiLang },
      { text: task.target.lower, lang },
      { text: t('little.whereIsAfter'), lang: uiLang },
    ]);
  }, [t, task, uiLang, lang]);

  useEffect(() => {
    if (soundOn) prompt();
  }, [prompt, soundOn]);

  function tap(option: string) {
    unlockAudio();
    if (answer.solved) return;
    const target = task.target.lower;
    if (option === target) {
      if (answer.misses === 0) {
        record('LETTER', target, 'RIGHT');
        countAnswer(misses, target, true);
      }
      answer.setSolved(true);
      if (soundOn) {
        playCorrect();
        setTimeout(() => void sayLetter(task.target, lang), 400);
      }
      setTimeout(() => {
        if (step + 1 >= ROUND_TASKS) {
          void finishRound('FIND_LETTER').then((s) => setDone(s));
        } else {
          setStep(step + 1);
          setTask(letterTask(alphabet, letters, OPTIONS, target, Math.random, misses));
        }
      }, NEXT_TASK_MS);
    } else {
      if (answer.misses === 0) {
        record('LETTER', target, 'WRONG');
        countAnswer(misses, target, false);
      }
      answer.setMisses(answer.misses + 1);
      answer.setOops(option);
      if (soundOn) playTryAgain();
    }
  }

  if (done !== undefined) return <RoundDone sticker={done} onAgain={onAgain} />;
  return (
    <section className="little__game">
      <RoundDots done={step} />
      <p className="little__prompt">
        <span>
          {/* the letter is only heard, never shown: the child has to recognise it */}
          {t('little.whereIs')} <strong aria-hidden="true">…</strong>
          {t('little.whereIsAfter') && ` ${t('little.whereIsAfter')}`}?
        </span>
        <ListenButton onListen={prompt} />
      </p>
      <div className="little__options">
        {task.options.map((o) => (
          <Option
            key={o.lower}
            label={o.upper}
            state={answer.stateOf(o.lower, task.target.lower)}
            onTap={() => tap(o.lower)}
          >
            {o.upper}
          </Option>
        ))}
      </div>
    </section>
  );
}
