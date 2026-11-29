import { useCallback, useEffect, useState } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playCorrect, playTryAgain, speakAll, unlockAudio } from '../../lib/sound';
import { maxAmount, numberTask, type NumberTask } from './alphabet';
import { useLittle } from './LittleLayout';
import { ListenButton, NEXT_TASK_MS, Option, ROUND_TASKS, RoundDone, RoundDots, useTaskState } from './LittleParts';

/** Digits as amounts: a digit and groups to pick from, or a group and digits to pick from. */
export function NumbersGame() {
  const { t } = useI18n();
  const ctx = useLittle();
  usePageTitle(t('little.games.NUMBERS'));
  const [round, setRound] = useState(0);
  return <NumbersRound key={round} onAgain={() => setRound((r) => r + 1)} ctx={ctx} />;
}

export function Group({ count, emoji }: { count: number; emoji: string }) {
  return (
    <span className="little-group" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i}>{emoji}</span>
      ))}
    </span>
  );
}

function NumbersRound({ onAgain, ctx }: { onAgain: () => void; ctx: ReturnType<typeof useLittle> }) {
  const { t } = useI18n();
  const { digits, lang, uiLang, record, finishRound, soundOn } = ctx;
  const [max] = useState(() => maxAmount(digits));
  const [step, setStep] = useState(0);
  const [task, setTask] = useState<NumberTask>(() => numberTask(max, null));
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);
  const answer = useTaskState(task);

  const prompt = useCallback(() => {
    speakAll(
      task.kind === 'digit'
        ? [
            { text: t('little.findAmount'), lang: uiLang },
            { text: String(task.answer), lang },
          ]
        : [{ text: t('little.howMany'), lang: uiLang }],
    );
  }, [t, task, uiLang, lang]);

  useEffect(() => {
    if (soundOn) prompt();
  }, [prompt, soundOn]);

  function tap(option: number) {
    unlockAudio();
    if (answer.solved) return;
    const digit = String(task.answer);
    if (option === task.answer) {
      if (answer.misses === 0) record('DIGIT', digit, 'RIGHT');
      answer.setSolved(true);
      if (soundOn) {
        playCorrect();
        setTimeout(() => speakAll([{ text: digit, lang }]), 400);
      }
      setTimeout(() => {
        if (step + 1 >= ROUND_TASKS) {
          void finishRound('NUMBERS').then((s) => setDone(s));
        } else {
          setStep(step + 1);
          setTask(numberTask(max, task.answer));
        }
      }, NEXT_TASK_MS);
    } else {
      if (answer.misses === 0) record('DIGIT', digit, 'WRONG');
      answer.setMisses(answer.misses + 1);
      answer.setOops(String(option));
      if (soundOn) playTryAgain();
    }
  }

  if (done !== undefined) return <RoundDone sticker={done} onAgain={onAgain} />;
  return (
    <section className="little__game">
      <RoundDots done={step} />
      <p className="little__prompt">
        {task.kind === 'digit' ? t('little.findAmount') : t('little.howMany')}
        <ListenButton onListen={prompt} />
      </p>
      <div className="little__shown" data-testid="shown">
        {task.kind === 'digit' ? (
          <span className="little__digit">{task.answer}</span>
        ) : (
          <>
            <Group count={task.answer} emoji={task.emoji} />
            <span className="visually-hidden">{t('little.groupLabel', { count: task.answer })}</span>
          </>
        )}
      </div>
      <div className="little__options">
        {task.options.map((n) => (
          <Option
            key={n}
            label={task.kind === 'digit' ? t('little.groupLabel', { count: n }) : String(n)}
            state={answer.stateOf(String(n), String(task.answer))}
            onTap={() => tap(n)}
          >
            {task.kind === 'digit' ? <Group count={n} emoji={task.emoji} /> : <span className="little__digit">{n}</span>}
          </Option>
        ))}
      </div>
    </section>
  );
}
