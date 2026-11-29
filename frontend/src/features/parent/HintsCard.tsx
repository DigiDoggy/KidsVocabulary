import { useState } from 'react';
import { updateHints } from '../../api/client';
import type { Child, Hints } from '../../api/types';
import { Card, ErrorMessage, useAction } from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';

const EXERCISES: (keyof Hints)[] = ['training', 'garden', 'wordSearch', 'toddler'];

/** Hints per exercise: each switch is saved right away. */
export function HintsCard({ child }: { child: Child }) {
  const { t } = useI18n();
  const [hints, setHints] = useState(child.hints);
  const [run, busy, error] = useAction();

  async function toggle(exercise: keyof Hints, on: boolean) {
    const saved = await run(() => updateHints(child.id, { ...hints, [exercise]: on }));
    if (saved) setHints(saved.hints);
  }

  return (
    <Card title={t('hints.title')}>
      <p className="muted">{t('hints.intro')}</p>
      <fieldset className="field">
        <legend className="visually-hidden">{t('hints.title')}</legend>
        {EXERCISES.map((e) => (
          <label key={e} className="check">
            <input type="checkbox" checked={hints[e]} disabled={busy} onChange={(ev) => toggle(e, ev.target.checked)} />{' '}
            {t(`hints.${e}`)}
          </label>
        ))}
      </fieldset>
      <ErrorMessage error={error} />
    </Card>
  );
}
