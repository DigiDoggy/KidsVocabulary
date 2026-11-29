import { useEffect, useState, type FormEvent } from 'react';
import { extendToddlerTime, saveToddlerSettings, toddlerReport } from '../../api/client';
import type { Child, ToddlerArea, ToddlerGame, ToddlerItemStatus, ToddlerReport } from '../../api/types';
import { Card, ErrorMessage, Spinner, useAction } from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';
import { useLoad } from '../../lib/useLoad';
import { alphabetFor, DIGITS, statusMap } from '../little/alphabet';
import { GAME_ICONS, LITTLE_GAMES } from '../little/LittleHome';
import { useSoundMissing } from '../../lib/sound';

const AREAS: ToddlerArea[] = ['AUTO', 'TODDLER', 'SCHOOL'];
/** Languages with an alphabet in the toddler area (the same list as the server's). */
const LETTER_LANGUAGES = ['ru', 'et', 'en', 'de'];

/** The child's native and target language first, then the others. */
function letterLanguages(child: Child): string[] {
  const own = [child.nativeLang, child.targetLang];
  return [...own, ...LETTER_LANGUAGES.filter((l) => !own.includes(l))];
}

/** Toddler area of a child: settings (area, letters language, time limit, games) and what the child knows. */
export function ToddlerCard({ child }: { child: Child }) {
  const { t } = useI18n();
  const report = useLoad(() => toddlerReport(child.id), [child.id]);
  return (
    <Card title={t('toddler.title')}>
      <p className="muted">{t('toddler.hint')}</p>
      {report.error ? (
        <ErrorMessage error={report.error} onRetry={report.reload} />
      ) : !report.data ? (
        <Spinner />
      ) : (
        <ToddlerBody child={child} initial={report.data} />
      )}
    </Card>
  );
}

function ToddlerBody({ child, initial }: { child: Child; initial: ToddlerReport }) {
  const { t } = useI18n();
  const [report, setReport] = useState(initial);
  const [area, setArea] = useState(initial.area);
  const [lettersLang, setLettersLang] = useState(initial.lettersLang);
  const [minutes, setMinutes] = useState(String(initial.dailyMinutes));
  const [games, setGames] = useState<ToddlerGame[]>(initial.games);
  const [saved, setSaved] = useState(false);
  const [run, busy, error] = useAction();
  const [runExtend, extending, extendError] = useAction();
  const soundMissing = useSoundMissing(lettersLang);
  useEffect(() => setSaved(false), [area, lettersLang, minutes, games]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const next = await run(() =>
      saveToddlerSettings(child.id, {
        area,
        lettersLang,
        dailyMinutes: Math.min(120, Math.max(0, Number(minutes) || 0)),
        games,
      }),
    );
    if (next) {
      setReport(next);
      setSaved(true);
    }
  }

  async function extend() {
    const next = await runExtend(() => extendToddlerTime(child.id));
    if (next) setReport(next);
  }

  function toggleGame(game: ToddlerGame, on: boolean) {
    setGames((g) => (on ? [...g, game] : g.filter((x) => x !== game)));
  }

  return (
    <>
      <p>
        <strong>{report.toddler ? t('toddler.nowToddler') : t('toddler.nowSchool')}</strong>
      </p>
      {report.toddler && (
        <p className="muted">
          {t('toddler.playedToday', { minutes: Math.round(report.secondsPlayedToday / 60) })} ·{' '}
          {t('toddler.stickers', { count: report.stickerCount })}
        </p>
      )}
      {report.secondsLeftToday !== null && (
        <div className="toddler-time">
          <span>
            {t('toddler.leftToday', { minutes: Math.ceil(report.secondsLeftToday / 60) })}
            {report.extraSecondsToday > 0 &&
              ` (${t('toddler.extraToday', { minutes: Math.round(report.extraSecondsToday / 60) })})`}
          </span>
          <button type="button" className="btn btn--ghost btn--small" disabled={extending} onClick={extend}>
            {t('toddler.extend')}
          </button>
        </div>
      )}
      <ErrorMessage error={extendError} />
      <form className="form" onSubmit={save}>
        <label className="field">
          <span className="field__label">{t('toddler.area')}</span>
          <select value={area} onChange={(e) => setArea(e.target.value as ToddlerArea)}>
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {t(`toddler.areas.${a}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">{t('toddler.lettersLang')}</span>
          <select value={lettersLang} onChange={(e) => setLettersLang(e.target.value)}>
            {letterLanguages(child).map((l) => (
              <option key={l} value={l}>
                {t(`languages.name.${l}`)}
              </option>
            ))}
          </select>
        </label>
        {soundMissing && (
          <p className="alert alert--warn" role="status">
            {t('toddler.noSound', { language: t(`languages.name.${lettersLang}`) })}
          </p>
        )}
        <label className="field">
          <span className="field__label">{t('toddler.dailyMinutes')}</span>
          <input
            type="number"
            min={0}
            max={120}
            inputMode="numeric"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </label>
        <fieldset className="field">
          <legend className="field__label">{t('toddler.games')}</legend>
          {LITTLE_GAMES.map((g) => (
            <label key={g} className="check">
              <input type="checkbox" checked={games.includes(g)} onChange={(e) => toggleGame(g, e.target.checked)} />{' '}
              <span aria-hidden="true">{GAME_ICONS[g]}</span> {t(`little.games.${g}`)}
            </label>
          ))}
        </fieldset>
        <ErrorMessage error={error} />
        <div className="form__actions">
          <button className="btn btn--primary" disabled={busy}>
            {t('common.save')}
          </button>
          {saved && (
            <span className="muted" role="status">
              {t('toddler.saved')}
            </span>
          )}
        </div>
      </form>
      <ToddlerProgress report={report} />
    </>
  );
}

const STATUS_ORDER: ToddlerItemStatus[] = ['NOT_MET', 'HARD', 'SEEN', 'KNOWN'];

function ToddlerProgress({ report }: { report: ToddlerReport }) {
  const { t } = useI18n();
  const letters = statusMap(report.items, 'LETTER');
  const digits = statusMap(report.items, 'DIGIT');
  const alphabet = alphabetFor(report.lettersLang);
  const cell = (key: string, shown: string, status: ToddlerItemStatus) => (
    <li key={key} className={`toddler-cell toddler-cell--${status}`} title={t(`toddler.status.${status}`)}>
      <span aria-hidden="true">{shown}</span>
      <span className="visually-hidden">
        {shown}: {t(`toddler.status.${status}`)}
      </span>
    </li>
  );
  return (
    <div className="toddler-progress">
      <h3>{t('toddler.letters')}</h3>
      <ul className="toddler-grid">
        {alphabet.letters.map((l) => cell(l.lower, l.upper, letters.get(l.lower) ?? 'NOT_MET'))}
      </ul>
      <h3>{t('toddler.digits')}</h3>
      <ul className="toddler-grid">{DIGITS.map((d) => cell(d, d, digits.get(d) ?? 'NOT_MET'))}</ul>
      <p className="toddler-legend">
        {STATUS_ORDER.map((s) => (
          <span key={s} className={`toddler-cell toddler-cell--${s} toddler-legend__item`}>
            {t(`toddler.status.${s}`)}
          </span>
        ))}
      </p>
    </div>
  );
}
