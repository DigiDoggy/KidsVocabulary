import { useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import { usePageTitle } from '../../lib/a11y';
import { ColouredGlyph } from './ColouringGame';
import { useLittle } from './LittleLayout';

export const PAGE_SIZE = 12;

/** The sticker album: twelve to a page, the newest page first. */
export function StickerAlbum() {
  const { t } = useI18n();
  const { little } = useLittle();
  usePageTitle(t('little.album'));
  const pages = Math.max(1, Math.ceil(little.stickers.length / PAGE_SIZE));
  const [page, setPage] = useState(pages - 1);
  const shown = little.stickers.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  return (
    <section className="little__game">
      <h1 className="little__title">{t('little.album')}</h1>
      {little.stickers.length === 0 && <p className="little__note">{t('little.albumEmpty')}</p>}
      <ol className="little-album" aria-label={t('little.albumPage', { page: page + 1 })}>
        {Array.from({ length: PAGE_SIZE }, (_, i) => (
          <li key={i} className={shown[i] ? 'is-filled' : ''}>
            {shown[i] ?? ''}
          </li>
        ))}
      </ol>
      {pages > 1 && (
        <div className="little__arrows">
          <button
            type="button"
            className="little__arrow"
            aria-label={t('little.prev')}
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            <span aria-hidden="true">⬅️</span>
          </button>
          <span className="little__note">
            {page + 1} / {pages}
          </span>
          <button
            type="button"
            className="little__arrow"
            aria-label={t('little.next')}
            disabled={page === pages - 1}
            onClick={() => setPage(page + 1)}
          >
            <span aria-hidden="true">➡️</span>
          </button>
        </div>
      )}
      {little.colourings.length > 0 && (
        <>
          <h2 className="little__title">{t('little.pictures')}</h2>
          <ul className="little-pictures">
            {[...little.colourings].reverse().map((c, i) => (
              <li key={i}>
                <ColouredGlyph glyph={c.glyph} colours={c.colours} label={t('little.pictureOf', { glyph: c.glyph })} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
