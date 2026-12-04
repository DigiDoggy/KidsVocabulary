import { Link } from 'react-router-dom';
import type { ToddlerGame } from '../../api/types';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { useLittle } from './LittleLayout';
import { TimeUp } from './LittleParts';

export const LITTLE_GAMES: ToddlerGame[] = [
  'LETTER_INTRO',
  'FIND_LETTER',
  'FIRST_SOUND',
  'TRACING',
  'COLOURING',
  'NUMBERS',
  'FIND_NUMBER',
  'SORTING',
  'COUNTING',
  'MEMORY',
  'PUZZLE',
  'SHADOWS',
];
export const GAME_ICONS: Record<ToddlerGame, string> = {
  LETTER_INTRO: '🔤',
  FIND_LETTER: '🔍',
  NUMBERS: '🔢',
  FIND_NUMBER: '🔟',
  TRACING: '✏️',
  FIRST_SOUND: '👂',
  COLOURING: '🎨',
  SORTING: '🧺',
  COUNTING: '🍎',
  MEMORY: '🃏',
  PUZZLE: '🧩',
  SHADOWS: '👤',
};
const GAME_PATHS: Record<ToddlerGame, string> = {
  LETTER_INTRO: 'letters',
  FIND_LETTER: 'find',
  NUMBERS: 'numbers',
  FIND_NUMBER: 'find-number',
  TRACING: 'trace',
  FIRST_SOUND: 'first-sound',
  COLOURING: 'colouring',
  SORTING: 'sorting',
  COUNTING: 'counting',
  MEMORY: 'memory',
  PUZZLE: 'puzzle',
  SHADOWS: 'shadows',
};

export function LittleHome() {
  const { t } = useI18n();
  const { home, little, timeUp } = useLittle();
  usePageTitle(home.child.name);
  if (timeUp) return <TimeUp />;
  const games = LITTLE_GAMES.filter((g) => little.games.includes(g));
  return (
    <section className="little__home">
      <h1 className="little__title">{t('little.hello', { name: home.child.name })}</h1>
      <nav className="little__tiles" aria-label={t('little.gamesLabel')}>
        {games.map((g) => (
          <Link key={g} className={`little-tile little-tile--${GAME_PATHS[g]}`} to={`/child/little/${GAME_PATHS[g]}`}>
            <span className="little-tile__icon" aria-hidden="true">
              {GAME_ICONS[g]}
            </span>
            <span className="little-tile__name">{t(`little.games.${g}`)}</span>
          </Link>
        ))}
        <Link className="little-tile little-tile--album" to="/child/little/stickers">
          <span className="little-tile__icon" aria-hidden="true">
            📒
          </span>
          <span className="little-tile__name">{t('little.album')}</span>
        </Link>
      </nav>
    </section>
  );
}
