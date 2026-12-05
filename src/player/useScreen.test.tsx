/**
 * Where the picture is mpv's own window (Linux), the player is never in a
 * window: F does not leave full screen, and Back or a double click on the
 * picture leaves the player at once.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialSession } from './session';

const mock = vi.hoisted(() => ({ ownWindow: true, fullscreen: true, set: vi.fn() }));
vi.mock('../capabilities', () => ({
  capabilitiesNow: () => ({ mpv_video: { own_window: mock.ownWindow } }),
}));
vi.mock('../ui/tv', () => ({ isTvMode: () => false }));
vi.mock('./displayHdr', () => ({ matchHdrToDisplay: async () => undefined }));
vi.mock('./displaySwitch', () => ({
  filmNow: async () => 'no-picture',
  mayswitch: async () => false,
  restoreScreen: async () => undefined,
  switchForFilm: async () => false,
}));
vi.mock('./engine', () => ({
  isPictureFullscreen: async () => mock.fullscreen,
  setPaused: async () => undefined,
  setPictureFullscreen: mock.set,
}));

const { isTvFullscreenNotice, useScreen } = await import('./useScreen');

function screen() {
  const onExit = vi.fn();
  const setNotice = vi.fn();
  let api!: ReturnType<typeof useScreen>;
  function Probe() {
    api = useScreen({ onExit, sessionRef: { current: initialSession('') } as never, setNotice });
    return null;
  }
  renderToStaticMarkup(<Probe />);
  const said = () => setNotice.mock.calls.map(([n]) => (typeof n === 'function' ? n(null) : n));
  return { api, onExit, said };
}

beforeEach(() => {
  mock.ownWindow = true;
  mock.fullscreen = true;
  mock.set.mockClear();
});

describe('a picture in mpv’s own window', () => {
  it('stays full screen on F, and says so', async () => {
    const { api, said } = screen();
    await api.toggleFullscreen();
    expect(mock.set).not.toHaveBeenCalled();
    expect(isTvFullscreenNotice(said()[0])).toBe(true);
  });

  it('leaves the player on a double click, as Back does', async () => {
    const { api, onExit } = screen();
    await api.doubleClick();
    expect(mock.set).not.toHaveBeenCalled();
    expect(onExit).toHaveBeenCalledOnce();
  });

  it('goes back to full screen on a double click if the desktop took it out', async () => {
    mock.fullscreen = false;
    const { api, onExit } = screen();
    await api.doubleClick();
    expect(mock.set).toHaveBeenCalledWith(true);
    expect(onExit).not.toHaveBeenCalled();
  });

  it('goes back to full screen if the desktop took it out', async () => {
    mock.fullscreen = false;
    await screen().api.toggleFullscreen();
    expect(mock.set).toHaveBeenCalledWith(true);
  });

  it('leaves the player on the first Back', async () => {
    const { api, onExit } = screen();
    await api.backOut();
    expect(mock.set).not.toHaveBeenCalled();
    expect(onExit).toHaveBeenCalledOnce();
  });
});

describe('a picture in the app’s window', () => {
  it('only toggles full screen on a double click', async () => {
    mock.ownWindow = false;
    const { api, onExit } = screen();
    await api.doubleClick();
    expect(mock.set).toHaveBeenCalledWith(false);
    expect(onExit).not.toHaveBeenCalled();
  });

  it('still leaves full screen first', async () => {
    mock.ownWindow = false;
    const { api, onExit } = screen();
    await api.backOut();
    expect(mock.set).toHaveBeenCalledWith(false);
    expect(onExit).not.toHaveBeenCalled();
  });
});
