import { useCallback, useEffect, useRef, useState } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playCorrect, playTryAgain, speakAll, unlockAudio } from '../../lib/sound';
import { numberTask, type NumberTask } from './alphabet';
import { useLittle } from './LittleLayout';
import { ListenButton, NEXT_TASK_MS, Option, ROUND_TASKS, RoundDone, RoundDots, useTaskState } from './LittleParts';
import { Group } from './NumbersGame';
import { countingMax } from './youngest';

/** Time each object stays lit while it is counted aloud. */
export const COUNT_STEP_MS = 900;

/** Counting objects: each one lights up and is counted aloud, then the child picks the matching dots. */
export function CountingGame() {
  const { t } = useI18n();
  usePageTitle(t('little.games.COUNTING'));
  const [round, setRound] = useState(0);
  return <CountingRound key={round} onAgain={() => setRound((r) => r + 1)} />;
}

function CountingRound({ onAgain }: { onAgain: () => void }) {
  const { t } = useI18n();
  const { digits, lang, uiLang, finishRound, soundOn } = useLittle();
  const [max] = useState(() => countingMax(digits));
  const [step, setStep] = useState(0);
  const [task, setTask] = useState<NumberTask>(() => numberTask(max, null));
  const [lit, setLit] = useState(-1);
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);
  const answer = useTaskState(task);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const count = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (soundOn) speakAll([{ text: t('little.countWithMe'), lang: uiLang }]);
    for (let i = 0; i < task.answer; i++) {
      timers.current.push(
        setTimeout(() => {
          setLit(i);
          if (soundOn) speakAll([{ text: String(i + 1), lang }]);
        }, (i + 1) * COUNT_STEP_MS),
      );
    }
    timers.current.push(
      setTimeout(() => {
        setLit(-1);
        if (soundOn) speakAll([{ text: t('little.howMany'), lang: uiLang }]);
      }, (task.answer + 1) * COUNT_STEP_MS),
    );
  }, [t, task, lang, uiLang, soundOn]);

  useEffect(() => {
    count();
    return () => timers.current.forEach(clearTimeout);
  }, [count]);

  function tap(option: number) {
    unlockAudio();
    if (answer.solved) return;
    if (option !== task.answer) {
      answer.setMisses(answer.misses + 1);
      answer.setOops(String(option));
      if (soundOn) playTryAgain();
      return;
    }
    answer.setSolved(true);
    if (soundOn) {
      playCorrect();
      setTimeout(() => speakAll([{ text: String(task.answer), lang }]), 400);
    }
    setTimeout(() => {
      if (step + 1 >= ROUND_TASKS) {
        void finishRound('COUNTING').then((s) => setDone(s));
      } else {
        setStep(step + 1);
        setTask(numberTask(max, task.answer));
      }
    }, NEXT_TASK_MS);
  }

  if (done !== undefined) return <RoundDone sticker={done} onAgain={onAgain} />;
  return (
    <section className="little__game">
      <RoundDots done={step} />
      <p className="little__prompt">
        {t('little.howMany')}
        <ListenButton onListen={count} />
      </p>
      <div className="little-count" data-testid="shown">
        {Array.from({ length: task.answer }, (_, i) => (
          <span key={i} className={`little-count__thing${lit === i ? ' is-lit' : ''}`} aria-hidden="true">
            {task.emoji}
            {lit === i && <span className="little-count__number">{i + 1}</span>}
          </span>
        ))}
        <span className="visually-hidden">{t('little.groupLabel', { count: task.answer })}</span>
      </div>
      <div className="little__options">
        {task.options.map((n) => (
          <Option
            key={n}
            label={t('little.dotsLabel', { count: n })}
            state={answer.stateOf(String(n), String(task.answer))}
            onTap={() => tap(n)}
          >
            <Group count={n} emoji="🔵" />
          </Option>
        ))}
      </div>
    </section>
  );
}
