/**
 * A file in a list of files (Needs attention, "Here more than once"): what it
 * is on a line of its own, under it its path and what can be done with it.
 */
import type { ReactNode } from 'react';
import FocusGroup from '../ui/FocusGroup';
import FocusButton from '../ui/FocusButton';
import FilePath from './FilePath';
import { t } from '../i18n';
import './fixmatch.css';

interface Props {
  /** Resolution, size and the like; empty while they are read. */
  words: string;
  path: string;
  missing?: boolean;
  /** Play's key: where arriving on the row lands, and where Back from the player returns. */
  playKey: string;
  onPlay: () => void;
  /** More buttons after Play. */
  children?: ReactNode;
}

export default function FileEntry({ words, path, missing = false, playKey, onPlay, children }: Props) {
  return (
    <div className="files-entry">
      <div className="files-label">{t('library.files.fileLabel')}</div>
      {/* The line keeps its height while the facts are read, so nothing moves. */}
      <div className="files-words">{words || '\u00a0'}</div>
      <FocusGroup kind="row" className="files-file" current={playKey}>
        <FilePath path={path} opens>
          {missing && <span className="files-path-more">{t('library.files.notFound')}</span>}
        </FilePath>
        <FocusButton focusKey={playKey} disabled={missing} onSelect={onPlay}>
          {t('common.play')}
        </FocusButton>
        {children}
      </FocusGroup>
    </div>
  );
}
