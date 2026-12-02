import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Outlet, useOutletContext } from 'react-router-dom';
import { addLittleTime, extendLittleTime, finishLittleRound, myLittle, recordLittleItem, saveColouring } from '../../api/client';
import type { Home, Little, NewSticker, ToddlerGame, ToddlerItemKind, ToddlerItemStatus, ToddlerResult } from '../../api/types';
import { ErrorMessage, Spinner } from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';
import { preloadClips, useSoundSetting } from '../../lib/sound';
import { useLoad } from '../../lib/useLoad';
import { useChildContext } from '../child/ChildLayout';
import { alphabetFor, statusMap, type Alphabet } from './alphabet';

/*
 * The toddler area (DESIGN.md §5.2): big pictures, every instruction spoken, no "wrong", short rounds that
 * end with a sticker, and the parent's daily time limit.
 */

/** How often the open screen reports play time. */
export const TIME_REPORT_MS = 15_000;

export interface LittleContext {
  /** the child's home data (the nested outlet hides the child layout's own context) */
  home: Home;
  little: Little;
  /** the language letters are learned in */
  lang: string;
  /** the language of spoken instructions (the child's UI language) */
  uiLang: string;
  alphabet: Alphabet;
  letters: Map<string, ToddlerItemStatus>;
  digits: Map<string, ToddlerItemStatus>;
  timeUp: boolean;
  soundOn: boolean;
  toggleSound: () => void;
  /** records a first answer (or a SEEN letter); failures are ignored, the game goes on */
  record: (kind: ToddlerItemKind, item: string, result: ToddlerResult) => void;
  /** a finished round earns a sticker */
  finishRound: (game: ToddlerGame) => Promise<NewSticker | null>;
  /** a finished colouring picture goes into the album and earns a sticker */
  saveColouring: (glyph: string, colours: number[]) => Promise<NewSticker | null>;
  /** the parent adds time with the PIN; errors (wrong PIN) are thrown */
  extend: (pin: string) => Promise<void>;
}

export function useLittle(): LittleContext {
  return useOutletContext<LittleContext>();
}

export function LittleLayout() {
  const little = useLoad(myLittle, []);
  if (little.error) return <ErrorMessage error={little.error} onRetry={little.reload} />;
  if (!little.data) return <Spinner />;
  if (!little.data.toddler) return <Navigate to="/child" replace />;
  return <LittleShell initial={little.data} />;
}

function LittleShell({ initial }: { initial: Little }) {
  const { t, lang: uiLang } = useI18n();
  const { home } = useChildContext();
  const [little, setLittle] = useState(initial);
  const [soundOn, toggleSound] = useSoundSetting();

  // clips for languages without a browser voice (Estonian): load the list before the first prompt
  useEffect(() => {
    preloadClips(little.lettersLang);
    preloadClips(uiLang);
  }, [little.lettersLang, uiLang]);

  // play time: reported while the page is visible; the server answers with what is left today
  useEffect(() => {
    if (initial.secondsLeft === null) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      addLittleTime(TIME_REPORT_MS / 1000)
        .then((r) => setLittle((l) => ({ ...l, secondsLeft: r.secondsLeft })))
        .catch(() => undefined);
    }, TIME_REPORT_MS);
    return () => clearInterval(timer);
  }, [initial.secondsLeft]);

  const record = useCallback((kind: ToddlerItemKind, item: string, result: ToddlerResult) => {
    recordLittleItem(kind, item, result)
      .then((r) =>
        setLittle((l) => ({
          ...l,
          items: [...l.items.filter((i) => !(i.kind === kind && i.item === item)), { kind, item, status: r.status }],
        })),
      )
      .catch(() => undefined);
  }, []);

  const finishRound = useCallback(async (game: ToddlerGame) => {
    try {
      const sticker = await finishLittleRound(game);
      setLittle((l) => ({ ...l, stickers: [...l.stickers, sticker.emoji] }));
      return sticker;
    } catch {
      return null;
    }
  }, []);

  const colour = useCallback(async (glyph: string, colours: number[]) => {
    try {
      const sticker = await saveColouring(glyph, colours);
      setLittle((l) => ({
        ...l,
        stickers: [...l.stickers, sticker.emoji],
        colourings: [...l.colourings, { glyph, colours }],
      }));
      return sticker;
    } catch {
      return null;
    }
  }, []);

  const extend = useCallback(async (pin: string) => {
    const r = await extendLittleTime(pin);
    setLittle((l) => ({ ...l, secondsLeft: r.secondsLeft }));
  }, []);

  const context = useMemo<LittleContext>(
    () => ({
      home,
      little,
      lang: little.lettersLang,
      uiLang,
      alphabet: alphabetFor(little.lettersLang),
      letters: statusMap(little.items, 'LETTER'),
      digits: statusMap(little.items, 'DIGIT'),
      timeUp: little.secondsLeft !== null && little.secondsLeft <= 0,
      soundOn,
      toggleSound,
      record,
      finishRound,
      saveColouring: colour,
      extend,
    }),
    [home, little, uiLang, soundOn, toggleSound, record, finishRound, colour, extend],
  );

  return (
    <div className="little" data-child={home.child.id}>
      <div className="little__bar">
        <Link className="little__icon" to="/child/little" aria-label={t('little.home')} title={t('little.home')}>
          <span aria-hidden="true">🏠</span>
        </Link>
        <button
          type="button"
          className="little__icon"
          aria-label={soundOn ? t('kid.soundOff') : t('kid.soundOn')}
          title={soundOn ? t('kid.soundOff') : t('kid.soundOn')}
          onClick={toggleSound}
        >
          <span aria-hidden="true">{soundOn ? '🔇' : '🔊'}</span>
        </button>
      </div>
      <Outlet context={context} />
    </div>
  );
}
