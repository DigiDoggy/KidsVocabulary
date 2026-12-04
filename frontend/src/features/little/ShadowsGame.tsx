import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playCorrect, playTryAgain, speakAll, unlockAudio } from '../../lib/sound';
import { alphabetFor } from './alphabet';
import { useLittle } from './LittleLayout';
import { ListenButton, NEXT_TASK_MS, Option, ROUND_TASKS, RoundDone, RoundDots, useTaskState } from './LittleParts';
import { picturesFor, shadowOptions, shadowTask, type ShadowTask } from './youngest';

/** Shadows: a picture and two or three silhouettes; the child taps the matching shadow. */
export function ShadowsGame() {
  const { t } = useI18n();
  usePageTitle(t('little.games.SHADOWS'));
  const [round, setRound] = useState(0);
  return <ShadowsRound key={round} onAgain={() => setRound((r) => r + 1)} />;
}

function ShadowsRound({ onAgain }: { onAgain: () => void }) {
  const { t } = useI18n();
  const { uiLang, soundOn, finishRound } = useLittle();
  const pictures = useMemo(() => picturesFor(alphabetFor(uiLang)), [uiLang]);
  const [step, setStep] = useState(0);
  const [task, setTask] = useState<ShadowTask>(() => shadowTask(pictures, shadowOptions(0), null));
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);
  const answer = useTaskState(task);

  const prompt = useCallback(() => {
    speakAll([
      { text: t('little.shadowPrompt'), lang: uiLang },
      { text: task.target.word, lang: uiLang },
    ]);
  }, [t, task, uiLang]);

  useEffect(() => {
    if (soundOn) prompt();
  }, [prompt, soundOn]);

  function tap(emoji: string) {
    unlockAudio();
    if (answer.solved) return;
    if (emoji !== task.target.emoji) {
      answer.setMisses(answer.misses + 1);
      answer.setOops(emoji);
      if (soundOn) playTryAgain();
      return;
    }
    answer.setSolved(true);
    if (soundOn) {
      playCorrect();
      setTimeout(() => speakAll([{ text: task.target.word, lang: uiLang }]), 400);
    }
    setTimeout(() => {
      if (step + 1 >= ROUND_TASKS) {
        void finishRound('SHADOWS').then((s) => setDone(s));
      } else {
        setStep(step + 1);
        setTask(shadowTask(pictures, shadowOptions(step + 1), task.target));
      }
    }, NEXT_TASK_MS);
  }

  if (done !== undefined) return <RoundDone sticker={done} onAgain={onAgain} />;
  return (
    <section className="little__game">
      <RoundDots done={step} />
      <p className="little__prompt">
        {t('little.shadowPrompt')}
        <ListenButton onListen={prompt} />
      </p>
      <div className="little__shown" data-testid="shown">
        <span className="little-shadow__picture" role="img" aria-label={task.target.word}>
          {task.target.emoji}
        </span>
      </div>
      <div className="little__options">
        {task.options.map((p, i) => (
          <Option
            key={p.emoji}
            label={t('little.shadowLabel', { n: i + 1 })}
            state={answer.stateOf(p.emoji, task.target.emoji)}
            onTap={() => tap(p.emoji)}
          >
            <span className={`little-shadow${answer.solved && p.emoji === task.target.emoji ? ' is-revealed' : ''}`}>
              {p.emoji}
            </span>
          </Option>
        ))}
      </div>
    </section>
  );
}
