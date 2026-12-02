import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playCorrect, playTryAgain, speakAll, unlockAudio } from '../../lib/sound';
import { countAnswer, letterTask, type Alphabet, type ExampleWord, type LetterTask } from './alphabet';
import { sayLetter } from './LetterIntro';
import { useLittle } from './LittleLayout';
import { ListenButton, NEXT_TASK_MS, Option, ROUND_TASKS, RoundDone, RoundDots, useTaskState } from './LittleParts';

/** Letters to pick from in every task. */
const OPTIONS = 2;

/** Letters that start an example word: only these can be asked. */
export function firstSoundAlphabet(alphabet: Alphabet): Alphabet {
  return {
    ...alphabet,
    letters: alphabet.letters.filter((l) => l.sound !== false && l.initial !== false && l.words.length > 0),
  };
}

interface Task extends LetterTask {
  word: ExampleWord;
}

function nextTask(
  alphabet: Alphabet,
  statuses: Parameters<typeof letterTask>[1],
  previous: string | null,
  misses: Map<string, number>,
): Task {
  const task = letterTask(alphabet, statuses, OPTIONS, previous, Math.random, misses);
  const words = task.target.words;
  return { ...task, word: words[Math.floor(Math.random() * words.length)] };
}

/**
 * "First sound": a picture and its word are spoken, the child picks the letter it starts with out of two.
 * Each letter plays its sound when tapped; first taps count for the letter's progress.
 */
export function FirstSound() {
  const { t } = useI18n();
  const ctx = useLittle();
  usePageTitle(t('little.games.FIRST_SOUND'));
  const [round, setRound] = useState(0);
  const misses = useRef(new Map<string, number>());
  return <SoundRound key={round} onAgain={() => setRound((r) => r + 1)} ctx={ctx} misses={misses.current} />;
}

function SoundRound({
  onAgain,
  ctx,
  misses,
}: {
  onAgain: () => void;
  ctx: ReturnType<typeof useLittle>;
  misses: Map<string, number>;
}) {
  const { t } = useI18n();
  const { alphabet: full, letters, lang, record, finishRound, soundOn } = ctx;
  const alphabet = useMemo(() => firstSoundAlphabet(full), [full]);
  const [step, setStep] = useState(0);
  const [task, setTask] = useState<Task>(() => nextTask(alphabet, letters, null, misses));
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);
  const answer = useTaskState(task);

  const prompt = useCallback(() => speakAll([{ text: task.word.word, lang }]), [task, lang]);

  useEffect(() => {
    if (soundOn) prompt();
  }, [prompt, soundOn]);

  function tap(option: string) {
    unlockAudio();
    if (answer.solved) return;
    const target = task.target.lower;
    const tapped = task.options.find((o) => o.lower === option)!;
    if (option === target) {
      if (answer.misses === 0) {
        record('LETTER', target, 'RIGHT');
        countAnswer(misses, target, true);
      }
      answer.setSolved(true);
      if (soundOn) {
        playCorrect();
        setTimeout(() => {
          void sayLetter(tapped, lang);
        }, 400);
      }
      setTimeout(() => {
        if (step + 1 >= ROUND_TASKS) {
          void finishRound('FIRST_SOUND').then((s) => setDone(s));
        } else {
          setStep(step + 1);
          setTask(nextTask(alphabet, letters, target, misses));
        }
      }, NEXT_TASK_MS);
    } else {
      if (answer.misses === 0) {
        record('LETTER', target, 'WRONG');
        countAnswer(misses, target, false);
      }
      answer.setMisses(answer.misses + 1);
      answer.setOops(option);
      if (soundOn) {
        playTryAgain();
        setTimeout(() => {
          void sayLetter(tapped, lang);
        }, 300);
      }
    }
  }

  if (done !== undefined) return <RoundDone sticker={done} onAgain={onAgain} />;
  return (
    <section className="little__game">
      <RoundDots done={step} />
      <p className="little__prompt">
        <span>{t('little.firstSound')}</span>
        <ListenButton onListen={prompt} />
      </p>
      <button
        type="button"
        className="little-picture"
        aria-label={t('little.pictureLabel')}
        onClick={() => {
          unlockAudio();
          prompt();
        }}
      >
        <span aria-hidden="true">{task.word.emoji}</span>
      </button>
      <div className="little__options">
        {task.options.map((o) => (
          <Option key={o.lower} label={o.upper} state={answer.stateOf(o.lower, task.target.lower)} onTap={() => tap(o.lower)}>
            {o.upper}
          </Option>
        ))}
      </div>
    </section>
  );
}
