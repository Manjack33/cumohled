/**
 * 3D films shown in 2D (notes/3D.md, phase 1): the film's own stereo tag gives
 * a "3D" tile with its layout on the detail page, the player cuts out the
 * left eye (`video-crop`, stereoView.ts), and the details panel (`i`) says
 * so. A 2D film gets none of it, and the crop is taken off again.
 * Against `dev:mock` with `kinemaMock3D` (mockBackend.ts: the film as a half
 * side-by-side file). Keys only in the player.
 */
import { expect, test, type Page } from '@playwright/test';
import { focused, press } from './kb';

async function open(page: Page, threeD: boolean, day = '2026-10-02T12:00:00'): Promise<void> {
  await page.clock.setFixedTime(new Date(day));
  await page.addInitScript((on) => {
    localStorage.removeItem('kinemaMockSystem');
    if (on) localStorage.setItem('kinemaMock3D', '1');
    else localStorage.removeItem('kinemaMock3D');
  }, threeD);
  await page.goto('/');
  await expect.poll(() => focused(page)).toContain('Play');
}

/** The `set` commands the player sent mpv for `name`, in order. */
function sets(page: Page, name: string): Promise<string[]> {
  return page.evaluate((property) => {
    const f = (window as unknown as { __fakeMpv: { commands: { name: string; args: unknown[] }[] } })
      .__fakeMpv;
    return f.commands
      .filter((c) => c.name === 'set' && c.args[0] === property)
      .map((c) => String(c.args[1]));
  }, name);
}

test('a 3D film’s tile says its layout; a 2D film has none', async ({ page }) => {
  await open(page, true);
  await page.getByRole('button', { name: 'Movies' }).first().click();
  await page.locator('.search .card', { hasText: 'Example Film' }).first().click();
  await expect(page.locator('.detail h1')).toHaveText('Example Film');
  const tile = page.locator('.media-badges li', { hasText: '3D' });
  await expect(tile.locator('.media-badge-value')).toHaveText('Side by side · half');

  await open(page, false);
  await page.getByRole('button', { name: 'Movies' }).first().click();
  await page.locator('.search .card', { hasText: 'Example Film' }).first().click();
  await expect(page.locator('.media-badges')).toBeVisible();
  await expect(page.locator('.media-badge-label', { hasText: /^3D$/ })).toHaveCount(0);
});

test('the player shows the left eye and the details panel says so', async ({ page }) => {
  await open(page, true);
  await press(page, 'Enter');
  await expect(page.locator('.player')).toBeAttached();
  await page.clock.setSystemTime(new Date('2026-10-02T12:00:00'));
  await expect.poll(() => sets(page, 'video-crop')).toEqual(['960x1080+0+0']);
  expect(await sets(page, 'video-aspect-override')).toEqual([((16 / 9) * 2).toFixed(6)]);

  await press(page, 'i');
  const panel = page.locator('.stats-panel');
  await expect(panel).toContainText('3D film, shown in 2D (left eye)');
  // The layout is the row's note: in the tab with the source (3), said on
  // the line under the body when the row is pointed at.
  await expect(page.locator('.sw-tab', { hasText: 'Picture' })).toBeVisible();
  await press(page, '3');
  await page.locator('.sw-row', { hasText: '3D film, shown in 2D' }).hover();
  await expect(page.locator('.sw-why')).toContainText('side by side · half');
});

test('a 2D film takes the last film’s crop off', async ({ page }) => {
  await open(page, false);
  await press(page, 'Enter');
  await expect(page.locator('.player')).toBeAttached();
  await page.clock.setSystemTime(new Date('2026-10-02T12:00:00'));
  await expect.poll(() => sets(page, 'video-crop')).toEqual(['']);
  expect(await sets(page, 'video-aspect-override')).toEqual(['no']);
  await press(page, 'i');
  await expect(page.locator('.stats-panel')).toBeVisible();
  await expect(page.locator('.stats-panel')).not.toContainText('3D');
});
