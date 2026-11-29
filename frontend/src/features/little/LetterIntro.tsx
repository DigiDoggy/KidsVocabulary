import { useEffect, useRef, useState } from 'react';
import type { NewSticker } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { playFile, speakAll, unlockAudio } from '../../lib/sound';
import { soundUrl, type Letter } from './alphabet';
import { useLittle } from './LittleLayout';
import { ROUND_TASKS, RoundDone, RoundDots, TimeUp } from './LittleParts';

/** Plays a letter's recorded sound; without a recording, the letter and its first example word are spoken. */
export async function sayLetter(letter: Letter & { recorded?: boolean }, lang: string) {
  if (letter.recorded && (await playFile(soundUrl(lang, letter)))) return;
  speakAll([
    { text: letter.lower, lang },
    { text: letter.words[0]?.word ?? '', lang },
  ]);
}

/** One big letter at a time with its example words; five new letters make a round. */
export function LetterIntro() {
  const { t } = useI18n();
  const { alphabet, lang, letters, record, finishRound, soundOn, timeUp } = useLittle();
  usePageTitle(t('little.games.LETTER_INTRO'));
  const all = alphabet.letters;
  const [index, setIndex] = useState(() => Math.max(0, all.findIndex((l) => !letters.has(l.lower))));
  const seenNow = useRef(new Set<string>());
  const [seenCount, setSeenCount] = useState(0);
  const [done, setDone] = useState<NewSticker | null | undefined>(undefined);
  const letter = all[index];

  useEffect(() => {
    if (seenNow.current.has(letter.lower)) return;
    seenNow.current.add(letter.lower);
    record('LETTER', letter.lower, 'SEEN');
    setSeenCount(seenNow.current.size);
    if (seenNow.current.size % ROUND_TASKS === 0) {
      void finishRound('LETTER_INTRO').then((s) => setDone(s));
    }
  }, [letter, record, finishRound]);

  useEffect(() => {
    if (soundOn && done === undefined) void sayLetter(letter, lang);
  }, [letter, lang, soundOn, done]);

  if (done !== undefined) {
    return (
      <RoundDone
        sticker={done}
        onAgain={() => {
          setDone(undefined);
          setIndex((i) => (i + 1) % all.length);
        }}
      />
    );
  }
  if (timeUp) return <TimeUp />;

  function go(step: number) {
    unlockAudio();
    setIndex((i) => (i + step + all.length) % all.length);
  }

  return (
    <section className="little__game">
      <RoundDots done={seenCount % ROUND_TASKS} />
      <button
        type="button"
        className="little-letter"
        aria-label={t('little.letterLabel', { letter: letter.upper })}
        onClick={() => {
          unlockAudio();
          void sayLetter(letter, lang);
        }}
      >
        <span>{letter.upper}</span>
        <span className="little-letter__lower">{letter.lower}</span>
      </button>
      <ul className="little-words">
        {letter.words.map((w) => (
          <li key={w.word}>
            <button type="button" className="little-word" onClick={() => speakAll([{ text: w.word, lang }])}>
              <span className="little-word__emoji" aria-hidden="true">
                {w.emoji}
              </span>
              <span>{w.word}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="little__arrows">
        <button type="button" className="little__arrow" aria-label={t('little.prev')} onClick={() => go(-1)}>
          <span aria-hidden="true">⬅️</span>
        </button>
        <button type="button" className="little__arrow" aria-label={t('little.next')} onClick={() => go(1)}>
          <span aria-hidden="true">➡️</span>
        </button>
      </div>
    </section>
  );
}
