/**
 * Settings → Privacy: "Send Skrin's lookups through a proxy".
 *
 * For someone who wants posters but not TMDB seeing their own address: a
 * VPN's or Tor's local proxy (HTTP(S) or SOCKS5). Off by default. The rule
 * behind every sentence here: with it on, nothing goes direct. A bad address
 * is refused when it is typed, and one that stops working makes lookups fail
 * — said, never silently direct (net.rs). What the proxy does not cover is
 * said below the row, in plain words.
 */
import { useEffect, useState } from 'react';
import { getSetting } from '../metadata/api';
import {
  checkProxy,
  normaliseProxy,
  PROXY_ADDRESS_KEY,
  PROXY_ENABLED_KEY,
  saveProxy,
} from '../net/proxy';
import ChoiceRow from './ChoiceRow';
import { userError } from './errors';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import FocusInput from './FocusInput';
import { t } from '../i18n';
import { translateCore } from '../i18n/coreText';

export default function ProxySection() {
  const [on, setOn] = useState(false);
  const [address, setAddress] = useState('');
  const [saved, setSaved] = useState('');
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void Promise.all([getSetting(PROXY_ENABLED_KEY), getSetting(PROXY_ADDRESS_KEY)]).then(
      ([enabled, where]) => {
        if (!live) return;
        setOn(enabled === 'on');
        setAddress(where ?? '');
        setSaved(where ?? '');
      }
    );
    return () => {
      live = false;
    };
  }, []);

  const say = (text: string, bad = false) => setMessage({ text, bad });

  /** Validate, then keep. Off with a bad address stays off. */
  async function apply(enabled: boolean) {
    try {
      let kept = address.trim();
      if (enabled) kept = await normaliseProxy(address);
      await saveProxy(enabled, enabled ? kept : address);
      if (enabled) setAddress(kept);
      setSaved(enabled ? kept : address.trim());
      setOn(enabled);
      say(
        enabled
          ? t('settings.proxy.saidOn')
          : t('settings.proxy.saidOff')
      );
    } catch (e) {
      setOn(false);
      say(userError(e), true);
    }
  }

  async function check() {
    if (busy) return;
    setBusy(true);
    say(t('settings.proxy.asking'));
    try {
      say(translateCore(await checkProxy(address)));
    } catch (e) {
      say(userError(e), true);
    } finally {
      setBusy(false);
    }
  }

  const edited = on && address.trim() !== saved.trim();

  return (
    <section className="settings-section proxy-section">
      <h2>{t('settings.privacy.proxy')}</h2>
      <ChoiceRow
        label={t('settings.privacy.proxyRow')}
        choices={[
          { value: 'off', label: t('settings.value.off') },
          { value: 'on', label: t('settings.value.on') },
        ]}
        value={on ? 'on' : 'off'}
        onChange={(v) => void apply(v === 'on')}
        note={t('settings.proxy.note')}
        hint={t('settings.proxy.hint')}
      />
      <label className="settings-field">
        <span>
          {t('settings.proxy.address')}{' '}
          <span className="muted">{t('settings.proxy.addressNote')}</span>
        </span>
        <FocusInput
          className="settings-input"
          value={address}
          onChange={setAddress}
          placeholder="127.0.0.1:8080"
          onEnter={() => void apply(on)}
        />
      </label>
      <FocusGroup kind="row" className="settings-row">
        <FocusButton className="btn-secondary" onSelect={() => void check()}>
          {t('settings.proxy.check')}
        </FocusButton>
        {edited && (
          <FocusButton className="btn-secondary" onSelect={() => void apply(on)}>
            {t('settings.proxy.use')}
          </FocusButton>
        )}
      </FocusGroup>
      {message && (
        <p className={message.bad ? 'settings-error' : 'settings-note'} role="status">
          {message.text}
        </p>
      )}
    </section>
  );
}
