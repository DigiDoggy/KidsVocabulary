import { useCallback, useEffect, useRef, useState } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playCorrect, playTryAgain, speakAll, unlockAudio } from '../../lib/sound';
import { countAnswer, digitTask, type DigitTask } from './alphabet';
import { useLittle } from './LittleLayout';
import { ListenButton, NEXT_TASK_MS, Option, ROUND_TASKS, RoundDone, RoundDots, useTaskState } from './LittleParts';

/** Digits to pick from in every task. */
const OPTIONS = 3;

/**
 * "Where is five?" with three digits to pick from; the digit is only heard. Works like "find the letter":
 * missed digits come back more often, first-tap results count for the digit's progress.
 */
export function FindNumber() {
  const { t } = useI18n();
  const ctx = useLittle();
  usePageTitle(t('little.games.FIND_NUMBER'));
  const [round, setRound] = useState(0);
  // first-tap misses per digit, kept across rounds while the game is open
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
  const { digits, lang, uiLang, record, finishRound, soundOn } = ctx;
  const [step, setStep] = useState(0);
  const [task, setTask] = useState<DigitTask>(() => digitTask(digits, OPTIONS, null, Math.random, misses));
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);
  const answer = useTaskState(task);

  const prompt = useCallback(() => {
    speakAll([
      { text: t('little.whereIsNumber'), lang: uiLang },
      { text: task.target, lang },
      { text: t('little.whereIsNumberAfter'), lang: uiLang },
    ]);
  }, [t, task, uiLang, lang]);

  useEffect(() => {
    if (soundOn) prompt();
  }, [prompt, soundOn]);

  function tap(option: string) {
    unlockAudio();
    if (answer.solved) return;
    const target = task.target;
    if (option === target) {
      if (answer.misses === 0) {
        record('DIGIT', target, 'RIGHT');
        countAnswer(misses, target, true);
      }
      answer.setSolved(true);
      if (soundOn) {
        playCorrect();
        setTimeout(() => speakAll([{ text: target, lang }]), 400);
      }
      setTimeout(() => {
        if (step + 1 >= ROUND_TASKS) {
          void finishRound('FIND_NUMBER').then((s) => setDone(s));
        } else {
          setStep(step + 1);
          setTask(digitTask(digits, OPTIONS, target, Math.random, misses));
        }
      }, NEXT_TASK_MS);
    } else {
      if (answer.misses === 0) {
        record('DIGIT', target, 'WRONG');
        countAnswer(misses, target, false);
      }
      answer.setMisses(answer.misses + 1);
      answer.setOops(option);
      if (soundOn) playTryAgain();
    }
  }

  if (done !== undefined) return <RoundDone sticker={done} onAgain={onAgain} />;
  const after = t('little.whereIsNumberAfter');
  return (
    <section className="little__game">
      <RoundDots done={step} />
      <p className="little__prompt">
        <span>
          {/* the digit is only heard, never shown: the child has to recognise it */}
          {t('little.whereIsNumber')} <strong aria-hidden="true">…</strong>
          {after && ` ${after}`}?
        </span>
        <ListenButton onListen={prompt} />
      </p>
      <div className="little__options">
        {task.options.map((d) => (
          <Option key={d} label={d} state={answer.stateOf(d, task.target)} onTap={() => tap(d)}>
            <span className="little__digit">{d}</span>
          </Option>
        ))}
      </div>
    </section>
  );
}
