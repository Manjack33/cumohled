/**
 * Subtitles above the player's controls (GitHub #32, subtitleLift.ts):
 * while the bar shows, mpv's `sub-pos` is lowered by the share of the screen
 * the bar really takes; when it hides, back to mpv's own place. On Android
 * the subtitle layer is moved by the same share (`set_subtitle_lift`).
 * The real mpv moving the lines: a `kinema_run` (round 13 F).
 */
import { expect, test, type Page } from '@playwright/test';
import { press } from './kb';

interface Fake {
  position: number;
  paused: boolean;
  subPos: number;
  commands: { name: string; args: unknown[] }[];
}

const fake = (page: Page) =>
  page.evaluate(() => {
    const f = (window as unknown as { __fakeMpv: Fake }).__fakeMpv;
    return { ...f, commands: [...f.commands] };
  });

const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('.focused');
    return el?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? '';
  });

/** The share of the player the seek row and everything below it take, as subtitleLift.ts measures it. */
const barShare = (page: Page) =>
  page.evaluate(() => {
    const shell = document.querySelector('.player')!.getBoundingClientRect();
    const row = document.querySelector('.player-controls .player-seek-row')!.getBoundingClientRect();
    return (shell.bottom - row.top) / shell.height;
  });

test('desktop: subtitles go up while the controls show and back when they hide', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-02T12:00:00'));
  await page.addInitScript(() => localStorage.removeItem('kinemaMockSystem'));
  await page.goto('/');
  await expect.poll(() => focused(page), { timeout: 30_000 }).toContain('Play');
  await page.keyboard.press('Enter');
  await expect(page.locator('.player')).toBeAttached();
  await page.clock.setSystemTime(new Date('2026-10-02T12:00:00'));
  await expect.poll(async () => (await fake(page)).position).toBeGreaterThan(0.5);

  // Playing, the controls step away by themselves: mpv's own place.
  await expect(page.locator('.player.osd-hidden')).toBeAttached({ timeout: 10_000 });
  await expect.poll(async () => (await fake(page)).subPos).toBe(100);

  // Paused, the bar stays up: the lines sit above it, by its own height.
  await press(page, 'Space');
  await expect(page.locator('.player.osd-hidden')).toHaveCount(0);
  const share = await barShare(page);
  expect(share).toBeGreaterThan(0.05);
  await expect.poll(async () => (await fake(page)).subPos).toBeLessThan(100);
  const lifted = (await fake(page)).subPos;
  // Covered: the bar plus a few pixels of air, never less than the bar.
  expect(100 - lifted).toBeGreaterThanOrEqual(Math.floor(share * 100));
  expect(100 - lifted).toBeLessThanOrEqual(Math.ceil(share * 100) + 2);

  // Playing again, the bar goes and so does the lift.
  await press(page, 'Space');
  await expect(page.locator('.player.osd-hidden')).toBeAttached({ timeout: 10_000 });
  await expect.poll(async () => (await fake(page)).subPos).toBe(100);
});
