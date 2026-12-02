/**
 * The file's details on a title's page, folded away until asked for: its name,
 * folder, size, container, bitrate and languages (aboutTitle.ts), from what
 * the scan and the probe read. The text can be selected and copied.
 */
import { useEffect, useState } from 'react';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { fileFacts } from './badges';
import { fileInfoRows, type FileInfoRow } from './aboutTitle';
import { t } from '../i18n';

interface Props {
  /** The page's area key (TitleDetail.tsx). */
  focusKey: string;
  /** The file Play would start; nothing is shown without one. */
  fileId: number | null;
  /** "film" or "episode": what the button names. */
  what: string;
}

/** The file's detail rows, read once `open` is true; null until they arrive. */
export function useFileInfoRows(open: boolean, fileId: number | null): FileInfoRow[] | null {
  const [rows, setRows] = useState<{
    fileId: number;
    rows: FileInfoRow[];
  } | null>(null);

  useEffect(() => {
    if (!open || fileId === null) return;
    let cancelled = false;
    fileFacts(fileId)
      .then((facts) => !cancelled && facts && setRows({ fileId, rows: fileInfoRows(facts) }))
      .catch((e) => console.warn('file details not read', e));
    return () => {
      cancelled = true;
    };
  }, [open, fileId]);

  return fileId !== null && rows?.fileId === fileId ? rows.rows : null;
}

/** The rows as a list, text that can be selected and copied. */
export function FileInfoList({ rows }: { rows: FileInfoRow[] }) {
  return (
    <dl className="file-info-list">
      {rows.map((row) => (
        <div className="file-info-row" key={row.heading}>
          <dt>{row.heading}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function FileInfo({ focusKey, fileId, what }: Props) {
  const [open, setOpen] = useState(false);
  const shown = useFileInfoRows(open, fileId);
  if (fileId === null) return null;
  return (
    <section className="file-info">
      <FocusGroup kind="row" focusKey={focusKey}>
        <FocusButton
          className="btn-secondary"
          label={t(
            what === 'episode'
              ? open
                ? 'detail.hideEpisode'
                : 'detail.showEpisode'
              : open
                ? 'detail.hideFilm'
                : 'detail.showFilm'
          )}
          onSelect={() => setOpen(!open)}
        >
          {open ? '▾' : '▸'} {t('detail.fileDetails')}
        </FocusButton>
      </FocusGroup>
      {open && shown && <FileInfoList rows={shown} />}
    </section>
  );
}
