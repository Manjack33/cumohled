/**
 * Settings → Privacy: "What leaves your computer".
 *
 * `src/trust/whatLeaves.json` lists the services and their hosts, and a test
 * keeps it in step with every host the code contacts; the words about each are
 * in the language files, under its id. This adds only what the page knows
 * live: whether each switchable service is in use now, and a button to the
 * setting that stops it (owner, 2026-10-23: one place for each switch, never a
 * second copy here).
 */
import { useEffect, useState } from 'react';
import page from '../trust/whatLeaves.json';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { getSetting } from '../metadata/api';
import { INTRODB_APP_ENABLED_KEY, INTRODB_ENABLED_KEY, lookupOn } from '../library/api';
import { UPDATE_CHECK_KEY } from './updates';
import { useOfflineState } from '../net/offline';
import { t, useAppLanguage, type MessageKey } from '../i18n';
import { SECTIONS, sectionName, type SectionId } from './settingsSections';

/** One of a service's texts: what it is called, sends, when, and what stops it. */
const words = (id: string, part: 'name' | 'sends' | 'when' | 'stop') =>
  t(`privacy.service.${id}.${part}` as MessageKey);

/** What a link in the browser is for. */
const linkWords = (host: string) => t(`privacy.link.${host.split('.').join('_')}` as MessageKey);

type Service = (typeof page.services)[number] & {
  section?: string;
  state?: string;
  /** In Keep everything on this computer: "stops" (the default) or "imdb" (its own switches). */
  offline?: string;
};

/** Each switchable service's state now: on, off, or not known yet. */
type States = Record<string, boolean>;

async function readStates(): Promise<States> {
  const read = (key: string, isOn: (stored: string | null) => boolean) =>
    getSetting(key).then(isOn).catch(() => null);
  const [introDb, introDbApp, updates] = await Promise.all([
    read(INTRODB_ENABLED_KEY, lookupOn),
    read(INTRODB_APP_ENABLED_KEY, lookupOn),
    read(UPDATE_CHECK_KEY, (v) => v !== 'off'),
  ]);
  const states: Record<string, boolean | null> = {
    theintrodb: introDb,
    introdb_app: introDbApp,
    updates,
  };
  return Object.fromEntries(
    Object.entries(states).filter((e): e is [string, boolean] => e[1] !== null)
  );
}

/** What the state says. */
function stateWords(on: boolean): string {
  return t(on ? 'privacy.state.on' : 'privacy.state.off');
}

/** In Keep everything on this computer, IMDb's two files have their own switches. */
function imdbWords(titles: boolean, ratings: boolean): string {
  if (titles && ratings) return t('privacy.state.onBoth');
  if (titles) return t('privacy.state.onList');
  return t(ratings ? 'privacy.state.onRatings' : 'privacy.state.off');
}

export default function WhatLeavesSection({
  onGo,
}: {
  onGo: (section: string) => void;
}) {
  useAppLanguage();
  const privacy = useOfflineState();
  const [states, setStates] = useState<States>({});
  useEffect(() => {
    let live = true;
    void readStates().then((s) => live && setStates(s));
    return () => {
      live = false;
    };
  }, []);

  const services = page.services as Service[];

  return (
    <section className="settings-section what-leaves">
      <h2>{t('settings.privacy.whatLeaves')}</h2>
      <p className="settings-intro">{t('privacy.intro')}</p>
      <p className="settings-intro">{t('privacy.basedOn')}</p>
      <p className="settings-intro">{t('privacy.keep')}</p>
      {/* Above the list, not after it: past the last button a remote has
          nothing to land on that would scroll them into view. */}
      <p className="settings-intro">{t('privacy.local')}</p>
      <p className="settings-intro">{t('privacy.links.intro')}</p>
      <p className="muted what-leaves-hosts">
        {page.links.hosts.map((l) => `${l.host} (${linkWords(l.host)})`).join(' · ')}
      </p>
      <ul className="what-leaves-list">
        {services.map((s) => (
          <li key={s.id}>
            <div className="what-leaves-head">
              <strong>{words(s.id, 'name')}</strong>
              {privacy?.offline && (s.offline ?? 'stops') === 'stops' ? (
                <span className="what-leaves-state off">{t('privacy.state.keptOff')}</span>
              ) : privacy?.offline && s.offline === 'imdb' ? (
                <span className={`what-leaves-state ${privacy.imdbTitles || privacy.imdbRatings ? 'on' : 'off'}`}>
                  {imdbWords(privacy.imdbTitles, privacy.imdbRatings)}
                </span>
              ) : (
                s.state &&
                s.state in states && (
                <span className={`what-leaves-state ${states[s.state] ? 'on' : 'off'}`}>
                  {stateWords(states[s.state])}
                </span>
                )
              )}
            </div>
            <dl>
              <dt>{t('privacy.sends')}</dt>
              <dd>{words(s.id, 'sends')}</dd>
              <dt>{t('privacy.when')}</dt>
              <dd>{words(s.id, 'when')}</dd>
              <dt>{t('privacy.stops')}</dt>
              <dd>{words(s.id, 'stop')}</dd>
            </dl>
            {s.hosts.length > 0 && <p className="muted what-leaves-hosts">{s.hosts.join(' · ')}</p>}
            {s.section && SECTIONS.includes(s.section as SectionId) && (
              <FocusGroup kind="row" className="settings-row">
                <FocusButton
                  className="btn-secondary"
                  label={t('privacy.goToFor', {
                    section: sectionName(s.section as SectionId),
                    service: words(s.id, 'name'),
                  })}
                  onSelect={() => onGo(s.section!)}
                >
                  {t('privacy.goTo', { section: sectionName(s.section as SectionId) })}
                </FocusButton>
              </FocusGroup>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
