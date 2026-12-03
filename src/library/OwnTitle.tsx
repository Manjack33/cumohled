import { useState } from 'react';
import FocusButton from '../ui/FocusButton';
import FocusInput from '../ui/FocusInput';
import FocusGroup from '../ui/FocusGroup';
import { readLocalName, yearTyped } from './localTitle';
import { commonName, type NamedFile } from './placing';
import './fixmatch.css';
import { t } from '../i18n';

/** "Make it its own title…": a name and a year, then a card of its own. */
export default function OwnTitle({
  heading,
  files,
  nameKey,
  isSeries,
  busy,
  onCancel,
  onKeep,
}: {
  heading: string;
  files: ReadonlyArray<NamedFile>;
  /** The name box's, for landing on it. */
  nameKey: string;
  isSeries: boolean;
  busy: boolean;
  onCancel: () => void;
  onKeep: (name: string, year: number | null) => void;
}) {
  const [name, setName] = useState(() => commonName(files));
  const [year, setYear] = useState('');
  const [error, setError] = useState<string | null>(null);
  const keep = () => {
    const read = readLocalName(name, year);
    if (typeof read === 'string') {
      setError(read);
      return;
    }
    setError(null);
    onKeep(read.name, read.year);
  };
  return (
    <div className="fixmatch-local">
      <h2>{t('library.files.ownHeading', { folder: heading })}</h2>
      <p className="muted">
        {t(isSeries ? 'library.files.ownShows' : 'library.files.ownFilms', { n: files.length })}
      </p>
      <FocusGroup kind="row" className="fixmatch-search">
        <FocusInput
          focusKey={nameKey}
          className="fixmatch-input"
          value={name}
          onChange={setName}
          onEnter={keep}
          placeholder={t('detail.name')}
        />
        <FocusInput
          className="fixmatch-input fixmatch-year"
          value={year}
          onChange={(v) => setYear(yearTyped(v))}
          onEnter={keep}
          placeholder={t('detail.year')}
        />
      </FocusGroup>
      {error && <div className="fixmatch-error">{error}</div>}
      <FocusGroup kind="row" className="settings-row wrong-title-foot">
        <FocusButton className="primary" disabled={busy} onSelect={keep}>
          {t('library.files.own')}
        </FocusButton>
        <FocusButton className="btn-secondary" onSelect={onCancel}>
          {t('lists.browser.back')}
        </FocusButton>
      </FocusGroup>
    </div>
  );
}
