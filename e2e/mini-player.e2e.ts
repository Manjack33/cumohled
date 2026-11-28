/**
 * The mini-player (useMiniPlayer.ts): minimising while a film plays makes
 * the window a small player on top, and Restore, Back or Esc puts it back as
 * it was. By keys (a remote's arrows and OK along its row, Space, Back) and
 * by mouse, with Settings' switch off a plain minimise, a switched screen
 * left switched both ways. Settings' search: settingsIndex.test.ts.
 *
 * Against `dev:mock`: the window itself (its size, on top) is the backend's
 * (mini_player.rs), recorded here in `__kinemaMock.windowLog`; the real
 * window is checked through the Kinema MCP (round 13 D).
 */
import { expect, test, type Page } from '@playwright/test';
import { pause, press } from './kb';

interface Mock {
  windowLog: string[];
  screenLog: string[];
  settings: Map<string, string>;
  minimise: () => void;
}

const windowLog = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { __kinemaMock: Mock }).__kinemaMock.windowLog]);
const screenLog = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { __kinemaMock: Mock }).__kinemaMock.screenLog]);
const minimise = (page: Page) =>
  page.evaluate(() => (window as unknown as { __kinemaMock: Mock }).__kinemaMock.minimise());

function fakeMpv(page: Page): Promise<{ paused: boolean; position: number; volume: number }> {
  return page.evaluate(() => {
    const f = (window as unknown as { __fakeMpv: { paused: boolean; position: number; volume: number } })
      .__fakeMpv;
    return { paused: f.paused, position: f.position, volume: f.volume };
  });
}

function fullscreen(page: Page): Promise<boolean> {
  return page.evaluate(async (module) => {
    const engine = await import(/* @vite-ignore */ module);
    return (engine.isPictureFullscreen as () => Promise<boolean>)();
  }, '/src/player/engine.ts');
}

const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('.focused');
    return el?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? '';
  });

/** Home, the hero's film by keyboard (as player.e2e.ts), on Windows' terms. */
async function play(page: Page, settings: Record<string, string> = {}): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-10-02T12:00:00'));
  await page.addInitScript(() => localStorage.removeItem('kinemaMockSystem'));
  await page.goto('/');
  await expect.poll(() => focused(page)).toContain('Play');
  await page.evaluate((s) => {
    const m = (window as unknown as { __kinemaMock: Mock }).__kinemaMock;
    for (const [k, v] of Object.entries(s)) m.settings.set(k, v);
  }, settings);
  await page.keyboard.press('Enter');
  await expect(page.locator('.player')).toBeAttached();
  await page.clock.setSystemTime(new Date('2026-10-02T12:00:00'));
  await expect.poll(async () => (await fakeMpv(page)).position).toBeGreaterThan(0.5);
}

test('by keys: minimised in full screen it plays on small, the row walks by arrows, Back restores full screen', async ({
  page,
}) => {
  await play(page);
  await press(page, 'f');
  await expect.poll(() => fullscreen(page)).toBe(true);

  await minimise(page);
  await expect(page.locator('.player.player-mini')).toBeAttached();
  await expect.poll(() => windowLog(page)).toEqual(['minimised', 'mini on']);
  expect(await fullscreen(page)).toBe(false);
  // Its own row only: no top bar, no seek bar, and still playing.
  await expect(page.locator('.mini-controls')).toBeVisible();
  await expect(page.locator('.player-controls')).toHaveCount(0);
  await expect(page.locator('.player-top')).toBeHidden();
  expect((await fakeMpv(page)).paused).toBe(false);

  // The ring starts on Play/Pause; Left is Back 10 seconds, OK takes it.
  await expect.poll(() => focused(page)).toBe('Pause');
  await press(page, 'ArrowLeft');
  await expect.poll(() => focused(page)).toBe('Back 10 seconds');
  const at = (await fakeMpv(page)).position;
  await press(page, 'ArrowRight', 2);
  await expect.poll(() => focused(page)).toBe('Forward 10 seconds');
  await press(page, 'Enter');
  await expect.poll(async () => (await fakeMpv(page)).position).toBeGreaterThan(at + 8);
  await press(page, 'ArrowLeft', 2);
  await press(page, 'Enter');
  await expect.poll(async () => (await fakeMpv(page)).position).toBeLessThan(at + 5);

  // Space pauses and plays; the volume keys and Up/Down on the volume work.
  await press(page, ' ');
  await expect.poll(async () => (await fakeMpv(page)).paused).toBe(true);
  await press(page, ' ');
  await expect.poll(async () => (await fakeMpv(page)).paused).toBe(false);
  const volume = (await fakeMpv(page)).volume;
  await press(page, '-');
  await expect.poll(async () => (await fakeMpv(page)).volume).toBeLessThan(volume);
  await press(page, 'ArrowRight', 3);
  await expect(page.locator('.mini-controls .volume-control.focused')).toBeAttached();
  await press(page, 'ArrowUp');
  await expect.poll(async () => (await fakeMpv(page)).volume).toBe(volume);
  await press(page, 'ArrowRight');
  await expect.poll(() => focused(page)).toBe('Restore');

  // Back restores, to full screen, and the player's own controls are back.
  await press(page, 'Escape');
  await expect(page.locator('.player.player-mini')).toHaveCount(0);
  await expect.poll(() => windowLog(page)).toEqual(['minimised', 'mini on', 'mini off, full screen']);
  expect(await fullscreen(page)).toBe(true);
  await expect(page.locator('.player')).toBeAttached();
  expect((await fakeMpv(page)).paused).toBe(false);
  // Back again is the player's ladder, as before: out of full screen.
  await press(page, 'Escape');
  await expect.poll(() => fullscreen(page)).toBe(false);
  await expect(page.locator('.player')).toBeAttached();
});

test('by mouse: the buttons work, and Restore puts back a window that was not full screen', async ({ page }) => {
  await play(page);
  await minimise(page);
  await expect(page.locator('.player.player-mini')).toBeAttached();
  await page.setViewportSize({ width: 480, height: 270 });

  await page.mouse.move(240, 100);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect.poll(async () => (await fakeMpv(page)).paused).toBe(true);
  // A click on the picture is the window's to move, not a pause.
  await page.mouse.click(240, 80);
  await pause(page, 500, 'past the single-click wait');
  expect((await fakeMpv(page)).paused).toBe(true);
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await fakeMpv(page)).paused).toBe(false);
  const at = (await fakeMpv(page)).position;
  await page.getByRole('button', { name: 'Forward 10 seconds' }).click();
  await expect.poll(async () => (await fakeMpv(page)).position).toBeGreaterThan(at + 8);
  // Every control fits the small window.
  for (const name of ['Back 10 seconds', 'Play', 'Pause', 'Forward 10 seconds', 'Restore']) {
    const button = page.getByRole('button', { name, exact: true });
    if ((await button.count()) === 0) continue;
    const box = await button.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 480 && box.y + box.height <= 270).toBe(true);
  }

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect.poll(() => windowLog(page)).toEqual(['minimised', 'mini on', 'mini off']);
  expect(await fullscreen(page)).toBe(false);
  await expect(page.locator('.player.player-mini')).toHaveCount(0);

  // Minimised again from the small window's own title bar, it stays the
  // mini-player; leaving the player from it gives the window back.
  await minimise(page);
  await expect(page.locator('.player.player-mini')).toBeAttached();
  await page.locator('.mini-drag').dblclick();
  await expect(page.locator('.player.player-mini')).toHaveCount(0);
  await expect.poll(() => windowLog(page)).toHaveLength(6);
});

test('switch off: minimising is a plain minimise', async ({ page }) => {
  await play(page, { mini_player: 'off' });
  await minimise(page);
  await pause(page, 500, 'time for a mini-player to start, if it wrongly would');
  expect(await windowLog(page)).toEqual(['minimised']);
  await expect(page.locator('.player.player-mini')).toHaveCount(0);
});

test('a switched screen stays switched into the mini-player and back', async ({ page }) => {
  await play(page, { display_switch_refresh: 'on' });
  await page.evaluate(() => {
    Object.assign((window as unknown as { __fakeMpv: { extra: Record<string, unknown> } }).__fakeMpv.extra, {
      'video-params/gamma': 'bt.1886',
      'video-params/w': 3840,
      'video-params/h': 2160,
      'container-fps': 23.976,
    });
  });
  await press(page, 'f');
  await expect.poll(() => screenLog(page)).toEqual(['switch 3840x2160@23']);
  await expect.poll(() => fullscreen(page)).toBe(true);
  await minimise(page);
  await expect(page.locator('.player.player-mini')).toBeAttached();
  await expect.poll(() => focused(page)).toMatch(/^(Pause|Play)$/);
  await press(page, 'Escape');
  await expect.poll(() => fullscreen(page)).toBe(true);
  await pause(page, 800, 'time for a screen restore that must not come');
  expect(await screenLog(page)).toEqual(['switch 3840x2160@23']);
  // Leaving the player from the mini-player puts the screen back once.
  await minimise(page);
  await expect(page.locator('.player.player-mini')).toBeAttached();
  // A remote's Stop (Playwright has no such key to press).
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'MediaStop' })));
  await expect(page.locator('.player')).toHaveCount(0);
  await expect.poll(() => screenLog(page)).toEqual(['switch 3840x2160@23', 'restore']);
  await expect.poll(() => windowLog(page)).toEqual(['minimised', 'mini on', 'mini off, full screen', 'minimised', 'mini on', 'mini off']);
});
