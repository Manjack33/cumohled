/**
 * Choosing the ZIP to take in. At a desk the system's own window, starting in
 * Downloads. A remote cannot work that window for certain, so the TV layout
 * lists the ZIPs in Downloads itself, with "Other file…" for any other.
 */
import { useState, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import EditDialog from './EditDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { useTvMode } from './tv';
import { appLocale, t } from '../i18n';

const OTHER_KEY = 'zip-pick-other';
const rowKey = (path: string) => `zip-pick:${path}`;

/** As the core lists them: newest first, `modified` in seconds. */
type ZipFile = { path: string; name: string; modified: number };

type Listed = {
  zips: ZipFile[];
  folder: string;
  done: (path: string | null) => void;
  fail: (error: unknown) => void;
};

async function systemWindow(folder: string | undefined): Promise<string | null> {
  const path = await open({
    multiple: false,
    directory: false,
    defaultPath: folder,
    title: t('universes.transfer.pick.title'),
    filters: [{ name: t('universes.transfer.pick.kind'), extensions: ['zip'] }],
  });
  return typeof path === 'string' ? path : null;
}

/** `pick` answers with the chosen file, or null; `dialog` has to be drawn by the page. */
export function useZipPick(): { pick: () => Promise<string | null>; dialog: ReactNode } {
  const tv = useTvMode();
  const [listed, setListed] = useState<Listed | null>(null);

  const pick = async () => {
    if (!tv) {
      // Without the folder the window just starts where it likes.
      const folder = await invoke<string>('downloads_folder').catch(() => undefined);
      return systemWindow(folder);
    }
    const [zips, folder] = await Promise.all([invoke<ZipFile[]>('downloads_zips'), invoke<string>('downloads_folder')]);
    return new Promise<string | null>((done, fail) => setListed({ zips, folder, done, fail }));
  };

  const finish = (path: string | null) => {
    setListed(null);
    listed?.done(path);
  };

  /** Its window closed without a file: back at the list. */
  const other = () => {
    if (!listed) return;
    systemWindow(listed.folder)
      .then((path) => {
        if (path) finish(path);
      })
      .catch((e: unknown) => {
        setListed(null);
        listed.fail(e);
      });
  };

  const dialog = listed && (
    <EditDialog
      title={t('universes.transfer.pick.title')}
      current={listed.zips[0] ? rowKey(listed.zips[0].path) : OTHER_KEY}
      onClose={() => finish(null)}
    >
      <p className="muted universe-transfer-note">
        {listed.zips.length > 0 ? listed.folder : t('universes.transfer.pick.none', { folder: listed.folder })}
      </p>
      <FocusGroup kind="panel" className="shortcuts-list edit-list">
        {listed.zips.map((zip) => (
          <FocusButton key={zip.path} focusKey={rowKey(zip.path)} className="edit-row" onSelect={() => finish(zip.path)}>
            <span className="edit-row-words">
              <span className="universe-transfer-note">{zip.name}</span>
              <span className="muted">{new Date(zip.modified * 1000).toLocaleString(appLocale())}</span>
            </span>
          </FocusButton>
        ))}
      </FocusGroup>
      <FocusGroup kind="row" className="edit-dialog-foot" current={OTHER_KEY}>
        <FocusButton focusKey={OTHER_KEY} className="btn-secondary" onSelect={other}>
          {t('universes.transfer.pick.other')}
        </FocusButton>
        <FocusButton focusKey="zip-pick-cancel" className="btn-secondary" onSelect={() => finish(null)}>
          {t('common.cancel')}
        </FocusButton>
      </FocusGroup>
    </EditDialog>
  );

  return { pick, dialog };
}
