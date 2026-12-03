/**
 * The network in Skrin's own folder browser (`FolderBrowser.tsx`), where
 * Skrin opens network shares itself (capability `network_shares`, Android).
 *
 * First the servers: those Skrin keeps a sign-in for, then those that
 * announce themselves on the network (most NAS boxes do), and Type an address
 * for the rest — most Windows PCs never announce themselves; a typed one is
 * checked before anything more is asked. A server with no login asks for a
 * user name and password, kept locked on the device (share_logins.rs). Then the server's shares; a share opens in the browser
 * as a drive does, folder by folder.
 *
 * The browser owns where it is (`NetStep`) and Back; this draws each step and
 * puts the remote's ring on its first control.
 */
import { useEffect, useMemo, useState } from 'react';
import { navFocus, navFocused } from './focusStore';
import FocusButton from './FocusButton';
import FocusInput from './FocusInput';
import FocusGroup from './FocusGroup';
import { rawError, userError } from './errors';
import { carryKeyboard } from './typing';
import {
  checkServer,
  findServers,
  listShares,
  saveShareLogin,
  shareLogins,
  type Place,
  type Server,
} from '../library/folders';
import { t } from '../i18n';
import { coreInEnglish } from '../i18n/coreText';

export type NetStep =
  | { step: 'servers' }
  | { step: 'address' }
  | { step: 'sign-in'; server: Server }
  | { step: 'shares'; server: Server };

const netKey = (i: number) => `net-item-${i}`;
const TYPE_KEY = 'net-type';

interface Props {
  step: NetStep;
  onStep: (next: NetStep) => void;
  onOpen: (place: Place) => void;
}

export default function NetworkPlaces({ step, onStep, onOpen }: Props) {
  switch (step.step) {
    case 'servers':
      return <Servers onStep={onStep} />;
    case 'address':
      return <Address onStep={onStep} />;
    case 'sign-in':
      return <SignIn server={step.server} onStep={onStep} />;
    case 'shares':
      return <Shares server={step.server} onStep={onStep} onOpen={onOpen} />;
  }
}

function Servers({ onStep }: { onStep: (next: NetStep) => void }) {
  const [kept, setKept] = useState<string[] | null>(null);
  const [found, setFound] = useState<Server[] | null>(null);

  useEffect(() => {
    let live = true;
    shareLogins()
      .then((l) => live && setKept(l.map((x) => x.server)))
      .catch(() => live && setKept([]));
    findServers()
      .then((s) => live && setFound(s))
      .catch(() => live && setFound([]));
    return () => {
      live = false;
    };
  }, []);

  // Signed in to first — they open at once — then the ones that announced
  // themselves, each server once.
  const servers = useMemo<Server[]>(
    () => [
      ...(kept ?? []).map((host) => ({ host, name: found?.find((f) => f.host === host)?.name ?? host })),
      ...(found ?? []).filter((f) => !kept?.includes(f.host)),
    ],
    [kept, found]
  );

  // The ring once the kept ones are known. Servers found later appear above
  // it; if it is still waiting on Type an address, it moves to the first of
  // them — never away from anything the person moved to.
  const ready = kept !== null;
  useEffect(() => {
    if (ready) void navFocus(servers.length > 0 ? netKey(0) : TYPE_KEY);
    // Only on arriving: `servers` grows while the network answers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  const anyFound = (found?.length ?? 0) > 0;
  useEffect(() => {
    if (ready && anyFound && navFocused() === TYPE_KEY) void navFocus(netKey(0));
  }, [ready, anyFound]);

  return (
    <>
      <ul className="folder-list">
        {servers.map((server, i) => {
          const signedIn = kept?.includes(server.host);
          return (
            <li key={server.host}>
              <FocusButton
                focusKey={netKey(i)}
                className="folder-item"
                onSelect={() => onStep({ step: signedIn ? 'shares' : 'sign-in', server })}
              >
                <span className="folder-name">{server.name}</span>
                <span className="muted">
                  {signedIn ? t('lists.network.signedIn') : server.name !== server.host ? server.host : ''}
                </span>
              </FocusButton>
            </li>
          );
        })}
        <li>
          <FocusButton
            focusKey={TYPE_KEY}
            className="folder-item"
            onSelect={() => onStep({ step: 'address' })}
          >
            <span className="folder-name">{t('lists.network.type')}</span>
            <span className="muted">{t('lists.network.notListed')}</span>
          </FocusButton>
        </li>
      </ul>
      <p className="muted folder-note">
        {t('lists.network.what')}
      </p>
      {found === null ? (
        <p className="muted folder-note">{t('lists.network.looking')}</p>
      ) : (
        found.length === 0 && (
          <p className="muted folder-note">
            {t('lists.network.none')}
          </p>
        )
      )}
    </>
  );
}

function Address({ onStep }: { onStep: (next: NetStep) => void }) {
  const [address, setAddress] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void navFocus('net-address'), []);
  // Forgiving of the forms people copy: smb://nas/films, \\nas\films.
  const host = address
    .trim()
    .replace(/^smb:/i, '')
    .replace(/^[/\\]+/, '')
    .split(/[/\\]/)[0];
  // Whether anything answers there, before a user name and password are
  // typed for it on a remote (owner, 2026-10-04).
  const next = async () => {
    if (!host || checking) return;
    setChecking(true);
    setError(null);
    try {
      await checkServer(host);
      onStep({ step: 'sign-in', server: { host, name: host } });
    } catch (e) {
      setError(userError(e));
      setChecking(false);
    }
  };
  return (
    <div className="folder-note">
      <label className="settings-field">
        <span>{t('lists.network.address')}</span>
        <FocusInput
          focusKey="net-address"
          className="settings-input"
          value={address}
          onChange={setAddress}
          placeholder="192.168.1.20"
          onEnter={() => void navFocus('net-next')}
        />
      </label>
      {error && <p className="leave-error">{error}</p>}
      <FocusButton
        focusKey="net-next"
        className="btn-primary"
        onSelect={() => void next()}
      >
        {t(checking ? 'lists.network.checking' : 'lists.network.next')}
      </FocusButton>
    </div>
  );
}

function SignIn({ server, onStep }: { server: Server; onStep: (next: NetStep) => void }) {
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => void navFocus('net-user'), []);

  const connect = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await saveShareLogin(server.host, user, password);
      onStep({ step: 'shares', server });
    } catch (e) {
      setError(userError(e));
      setBusy(false);
    }
  };

  // The fields first, then the button, then the words: the system's
  // keyboard covers the lower half of the screen while one is typed in.
  // The keyboard's Enter moves on — from the password to Connect, which it
  // leaves for the person to press once they have looked (owner, 2026-10-04).
  return (
    <div className="folder-note">
      <label className="settings-field">
        <span>{t('lists.network.user')}</span>
        <FocusInput
          focusKey="net-user"
          className="settings-input"
          value={user}
          onChange={setUser}
          onEnter={() => {
            carryKeyboard();
            void navFocus('net-password');
          }}
        />
      </label>
      <div className="settings-field">
        <span>{t('settings.library.password')}</span>
        {/* A row: Right from the password's end is Show, Down is Connect. */}
        <FocusGroup kind="row" className="folder-password" current="net-password">
          <FocusInput
            focusKey="net-password"
            className="settings-input"
            type={shown ? 'text' : 'password'}
            value={password}
            onChange={setPassword}
            onEnter={() => void navFocus('net-connect')}
          />
          <FocusButton
            className="btn-secondary"
            onSelect={() => setShown((s) => !s)}
          >
            {t(shown ? 'lists.network.hide' : 'lists.network.show')}
          </FocusButton>
        </FocusGroup>
      </div>
      {error && <p className="leave-error">{error}</p>}
      <FocusButton
        focusKey="net-connect"
        className="btn-primary"
        onSelect={() => void connect()}
      >
        {t(busy ? 'lists.network.connecting' : 'lists.network.connect')}
      </FocusButton>
      <p className="muted">
        {t('lists.network.credentials', { server: server.name })}
      </p>
    </div>
  );
}

function Shares({
  server,
  onStep,
  onOpen,
}: {
  server: Server;
  onStep: (next: NetStep) => void;
  onOpen: (place: Place) => void;
}) {
  const [shares, setShares] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    let live = true;
    listShares(server.host)
      .then((s) => live && setShares(s))
      .catch((e: unknown) => {
        if (!live) return;
        // A kept login the server no longer takes asks again. On the raw text:
        // the words shown for it say what was refused, not this.
        if (coreInEnglish(rawError(e)).includes('needs a sign-in')) onStep({ step: 'sign-in', server }); // i18n-ignore: the core's words
        else {
          setError(userError(e));
          setShares([]);
        }
      });
    return () => {
      live = false;
    };
  }, [server, onStep, asked]);

  useEffect(() => {
    if (shares) void navFocus(shares.length > 0 ? netKey(0) : error ? 'net-share' : 'net-again');
  }, [shares, error]);

  const open = (share: string) =>
    onOpen({
      path: `smb://${server.host}/${share}`,
      name: t('lists.network.shareOn', { share, server: server.name }),
      removable: false,
      server,
    });

  if (!shares) return <p className="muted folder-note">{t('lists.network.asking', { server: server.name })}</p>;
  if (shares.length > 0) {
    return (
      <ul className="folder-list">
        {shares.map((share, i) => (
          <li key={share}>
            <FocusButton
              focusKey={netKey(i)}
              className="folder-item"
              onSelect={() => open(share)}
            >
              <span className="folder-name">{share}</span>
            </FocusButton>
          </li>
        ))}
      </ul>
    );
  }
  const typedShare = typed.trim().replace(/^[/\\]+|[/\\]+$/g, '');
  // A path on the other computer is not a share's name: what a person types
  // when that computer shares nothing (a tester typed a Downloads path).
  const typedPath = /[/\\]/.test(typedShare) || /^[a-z]:/i.test(typedShare);
  const lastPart = typedShare.split(/[/\\:]/).filter(Boolean).pop() ?? '';
  // The server answered and shares nothing a person would pick.
  const none = !error;
  return (
    <div className="folder-note">
      {none && (
        <>
          <p>
            {t('lists.network.noShares', { server: server.name })}
          </p>
          <FocusButton
            focusKey="net-again"
            className="btn-secondary"
            onSelect={() => {
              setShares(null);
              setError(null);
              setAsked((n) => n + 1);
            }}
          >
            {t('common.tryAgain')}
          </FocusButton>
        </>
      )}
      <label className="settings-field">
        <span>{t('lists.network.typeShare', { server: server.name })}</span>
        <FocusInput
          focusKey="net-share"
          className="settings-input"
          value={typed}
          onChange={setTyped}
          onEnter={() => void navFocus('net-open')}
        />
      </label>
      {typedPath && (
        <p className="leave-error">
          {t('lists.network.isPath', {
            such: lastPart ? t('lists.network.suchAs', { name: lastPart }) : '',
            server: server.name,
          })}
        </p>
      )}
      {error && <p className="leave-error">{error}</p>}
      <FocusButton
        focusKey="net-open"
        className="btn-primary"
        onSelect={() => typedShare && !typedPath && open(typedShare)}
      >
        {t('common.open')}
      </FocusButton>
    </div>
  );
}
