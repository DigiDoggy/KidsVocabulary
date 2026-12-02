import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/http';
import type { NewSticker } from '../../api/types';
import { ErrorMessage, Modal, useAction } from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';
import { useLittle } from './LittleLayout';

/** Tasks in one round; a round ends with a sticker. */
export const ROUND_TASKS = 5;
/** Pause after a right answer before the next task. */
export const NEXT_TASK_MS = 1400;

export type OptionState = 'idle' | 'right' | 'oops' | 'hint';

/** A big answer tile: wobbles gently on a wrong tap, wiggles as a hint, pops when right. */
export function Option({
  label,
  state,
  onTap,
  children,
}: {
  label: string;
  state: OptionState;
  onTap: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className={`little-option little-option--${state}`} aria-label={label} onClick={onTap}>
      {children}
    </button>
  );
}

/**
 * Answer state of one task: wrong taps never cross anything out; after two misses the answer wiggles,
 * unless the parent turned hints off.
 */
export function useTaskState(taskKey: unknown) {
  const hintsOn = useLittle().little.hints;
  const [misses, setMisses] = useState(0);
  const [oops, setOops] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);
  useEffect(() => {
    setMisses(0);
    setOops(null);
    setSolved(false);
  }, [taskKey]);
  useEffect(() => {
    if (oops === null) return undefined;
    const timer = setTimeout(() => setOops(null), 600);
    return () => clearTimeout(timer);
  }, [oops]);
  function stateOf(option: string, answer: string): OptionState {
    if (solved && option === answer) return 'right';
    if (oops === option) return 'oops';
    if (hintsOn && !solved && misses >= 2 && option === answer) return 'hint';
    return 'idle';
  }
  return { misses, setMisses, setOops, solved, setSolved, stateOf };
}

/** Dots that show how far the round is. */
export function RoundDots({ done, total = ROUND_TASKS }: { done: number; total?: number }) {
  return (
    <div className="little__dots" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i < done ? 'is-done' : ''} />
      ))}
    </div>
  );
}

/** End of a round: the new sticker pops in. */
export function RoundDone({ sticker, onAgain }: { sticker: NewSticker | null; onAgain: () => void }) {
  const { t } = useI18n();
  const { timeUp } = useLittle();
  if (timeUp) return <TimeUp />;
  return (
    <section className="little__done" aria-live="polite">
      <h1 className="little__title">{t('little.wellDone')}</h1>
      {sticker && (
        <>
          <p className="little__sticker" aria-hidden="true">
            {sticker.emoji}
          </p>
          <p className="little__note">{sticker.pageComplete ? t('little.pageComplete') : t('little.newSticker')}</p>
        </>
      )}
      <div className="little__actions">
        <button type="button" className="btn btn--accent btn--huge" onClick={onAgain}>
          <span aria-hidden="true">🔁</span> {t('little.again')}
        </button>
        <Link className="btn btn--ghost btn--huge" to="/child/little">
          <span aria-hidden="true">🏠</span> {t('little.home')}
        </Link>
      </div>
    </section>
  );
}

/**
 * The daily time is used up: a calm goodbye. Only a parent leaves this screen: with the PIN, either to
 * parent mode or by giving 10 more minutes here.
 */
export function TimeUp() {
  const { t } = useI18n();
  const [extending, setExtending] = useState(false);
  // the dialog sits outside the animated section, which would otherwise draw over its backdrop
  return (
    <>
      <section className="little__done little__timeup" aria-live="polite">
        <p className="little__sticker" aria-hidden="true">
          🌙
        </p>
        <h1 className="little__title">{t('little.timeUp')}</h1>
        <p className="little__note">{t('little.timeUpNote')}</p>
        <button type="button" className="btn btn--ghost little__extend" onClick={() => setExtending(true)}>
          <span aria-hidden="true">🔒</span> {t('little.extend')}
        </button>
      </section>
      {extending && <ExtendDialog onClose={() => setExtending(false)} />}
    </>
  );
}

/** The parent PIN gives 10 more minutes; the device stays in child mode. */
function ExtendDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { extend } = useLittle();
  const [pin, setPin] = useState('');
  const [run, busy, error] = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const done = await run(async () => {
      await extend(pin);
      return true;
    });
    if (done) onClose();
    else setPin('');
  }

  const locked = error instanceof ApiError && error.code === 'PIN_LOCKED';
  return (
    <Modal title={t('little.extendTitle')} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <input
          className="pin-input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={6}
          aria-label={t('kid.pinLabel')}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
        />
        <ErrorMessage error={error} />
        <div className="form__actions">
          <button className="btn btn--primary" disabled={busy || locked || pin.length < 4}>
            {t('little.extendConfirm')}
          </button>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** A big "listen again" button for the spoken instruction. */
export function ListenButton({ onListen }: { onListen: () => void }) {
  const { t } = useI18n();
  return (
    <button type="button" className="little__listen" aria-label={t('little.listen')} title={t('little.listen')} onClick={onListen}>
      <span aria-hidden="true">🔊</span>
    </button>
  );
}
