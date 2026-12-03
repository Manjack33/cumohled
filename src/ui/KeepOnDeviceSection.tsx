/**
 * Settings → Privacy: "Keep everything on this computer" (PRIVATE-MODE.md §2;
 * the owner chose every recommended option, 2026-11-21; Discussion #9).
 *
 * The switch, the note (wording a), and while it is on: IMDb's two files, each
 * with its own switch (both off = fully offline, names from files only), and
 * "Remove pictures and details fetched online", a separate press that asks
 * first. Off: the list goes, and every title matched on this computer moves to
 * TMDB by its IMDb number in one background run (choice 4a), said here while
 * it runs.
 */
import { useCallback, useEffect, useState } from 'react';
import ChoiceRow from './ChoiceRow';
import ConfirmButton from './ConfirmButton';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { userError } from './errors';
import { formatBytes } from './format';
import { imdbTitlesStatus, refreshImdbTitles, type ImdbTitlesStatus } from '../metadata/imdbOffline';
import { upgradeFallbackTitles } from '../metadata/match';
import { cacheArtwork } from '../metadata/api';
import {
  keepOnDevice,
  leaveDevice,
  removeFetchedOnline,
  setImdbFile,
  useOfflineState,
} from '../net/offline';
import { formatDate, formatNumber } from '../i18n/format';
import { t } from '../i18n';

/** The way back online, kept while Settings closes: one run for the whole library. */
let backOnline: string | null = null;
const backListeners = new Set<(s: string | null) => void>();
function sayBack(text: string | null) {
  backOnline = text;
  backListeners.forEach((l) => l(text));
}

/** Every title matched on this computer to TMDB by its IMDb number, then its pictures. */
export async function goBackOnline(): Promise<void> {
  sayBack(t('settings.keep.moving'));
  try {
    const moved = await upgradeFallbackTitles({ all: true });
    await cacheArtwork().catch(() => undefined);
    const done = moved.films + moved.shows;
    const first = done === 0 ? t('settings.keep.noneMoved') : t('settings.keep.moved', { n: done });
    const said = [
      moved.left > 0 ? `${first}; ${t('settings.keep.left', { n: moved.left })}` : `${first}.`,
      moved.errors.length > 0 ? t('settings.keep.someFailed', { error: moved.errors[0] }) : null,
    ];
    sayBack(said.filter(Boolean).join(' '));
  } catch (e) {
    sayBack(t('settings.keep.moveStopped', { error: userError(e) }));
  }
}

function useBackOnline(): string | null {
  const [text, setText] = useState(backOnline);
  useEffect(() => {
    backListeners.add(setText);
    return () => {
      backListeners.delete(setText);
    };
  }, []);
  return text;
}

function listWords(s: ImdbTitlesStatus | null): string {
  if (!s) return '';
  if (s.progress) {
    const share = s.progress.total ? ` ${Math.floor((100 * s.progress.done) / s.progress.total)} %` : '';
    return t(
      s.progress.phase === 'ratings' ? 'settings.keep.gettingRatings' : 'settings.keep.gettingTitles',
      { share }
    );
  }
  if (!s.present) return t('settings.keep.notYet');
  const when = s.builtAt ? formatDate(new Date(s.builtAt * 1000)) : null;
  const params = { n: s.rows, count: formatNumber(s.rows), size: formatBytes(s.bytes) };
  return when ? t('settings.keep.listFrom', { ...params, date: when }) : t('settings.keep.list', params);
}

export default function KeepOnDeviceSection() {
  const state = useOfflineState();
  const back = useBackOnline();
  const [list, setList] = useState<ImdbTitlesStatus | null>(null);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const on = state?.offline ?? false;

  const readList = useCallback(() => {
    void imdbTitlesStatus()
      .then(setList)
      .catch(() => setList(null));
  }, []);

  // While a download runs, its progress, every second or so.
  const building = list?.progress != null;
  useEffect(() => {
    if (!on) return;
    readList();
    if (!building) return;
    const timer = setInterval(readList, 1500);
    return () => clearInterval(timer);
  }, [on, building, readList]);

  async function switchOn() {
    setMessage(null);
    try {
      await keepOnDevice();
      setMessage({ text: t('settings.keep.turnedOn'), bad: false });
      // Start the list now rather than at the next scan; progress is shown below.
      void refreshImdbTitles().catch(() => undefined);
      setTimeout(readList, 500);
    } catch (e) {
      setMessage({ text: userError(e), bad: true });
    }
  }

  async function switchOff() {
    setMessage(null);
    try {
      const freed = await leaveDevice();
      setMessage({
        text:
          freed > 0
            ? `${t('settings.keep.turnedOff')} ${t('settings.keep.listRemoved', { size: formatBytes(freed) })}`
            : t('settings.keep.turnedOff'),
        bad: false,
      });
      void goBackOnline();
    } catch (e) {
      setMessage({ text: userError(e), bad: true });
    }
  }

  async function setFile(which: 'ratings' | 'titles', value: boolean) {
    try {
      const freed = await setImdbFile(which, value);
      if (which === 'titles' && value) void refreshImdbTitles().catch(() => undefined);
      setMessage(
        freed > 0 ? { text: t('settings.keep.listRemoved', { size: formatBytes(freed) }), bad: false } : null
      );
      setTimeout(readList, 500);
    } catch (e) {
      setMessage({ text: userError(e), bad: true });
    }
  }

  async function removeOnline() {
    try {
      const removed = await removeFetchedOnline();
      setMessage({
        text: t('settings.keep.removed', {
          titles: t('settings.keep.removedTitles', { n: removed.titles }),
          pictures: t('settings.keep.removedPictures', { n: removed.pictures }),
          size: formatBytes(removed.bytes),
        }),
        bad: false,
      });
    } catch (e) {
      setMessage({ text: userError(e), bad: true });
    }
  }

  return (
    <section className="settings-section keep-on-device">
      <h2>{t('settings.privacy.keep')}</h2>
      <ChoiceRow
        label={t('settings.privacy.keep')}
        choices={[
          { value: 'on', label: t('settings.value.on') },
          { value: 'off', label: t('settings.value.off') },
        ]}
        value={state === null ? '' : on ? 'on' : 'off'}
        onChange={(v) => void (v === 'on' ? switchOn() : switchOff())}
        note={t('settings.keep.note')}
      />
      {message && (
        <p className={message.bad ? 'settings-error' : 'muted'} role="status">
          {message.text}
        </p>
      )}
      {back && !on && (
        <p className="muted" role="status">
          {back}
        </p>
      )}
      {on && state && (
        <>
          <ChoiceRow
            label={t('settings.keep.titles')}
            choices={[
              { value: 'on', label: t('settings.value.on') },
              { value: 'off', label: t('settings.value.off') },
            ]}
            value={state.imdbTitles ? 'on' : 'off'}
            onChange={(v) => void setFile('titles', v === 'on')}
            note={
              state.imdbTitles
                ? t('settings.keep.matched', { status: listWords(list) })
                : t('settings.keep.filesOnly')
            }
          />
          {state.imdbTitles && list?.present && !building && (
            <FocusGroup kind="row" className="settings-row">
              <FocusButton
                className="btn-secondary"
                onSelect={() =>
                  void refreshImdbTitles(true)
                    .catch((e: unknown) => setMessage({ text: userError(e), bad: true }))
                    .finally(readList)
                }
              >
                {t('settings.keep.newCopy')}
              </FocusButton>
            </FocusGroup>
          )}
          <ChoiceRow
            label={t('settings.keep.ratings')}
            choices={[
              { value: 'on', label: t('settings.value.on') },
              { value: 'off', label: t('settings.value.off') },
            ]}
            value={state.imdbRatings ? 'on' : 'off'}
            onChange={(v) => void setFile('ratings', v === 'on')}
            note={t('settings.keep.ratingsNote')}
          />
          <FocusGroup kind="row" className="settings-row">
            <ConfirmButton
              className="btn-secondary"
              confirmLabel={t('settings.keep.removeYes')}
              onConfirm={() => void removeOnline()}
            >
              {t('settings.privacy.remove')}
            </ConfirmButton>
          </FocusGroup>
          <p className="muted">
            {t('settings.keep.removeHint')}
          </p>
        </>
      )}
    </section>
  );
}
