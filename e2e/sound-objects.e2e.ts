/**
 * The stats panel's Sound objects tab (notes/OBJECT-AUDIO.md, step B): there
 * for a TrueHD Atmos track, reached by its number key like the other tabs,
 * a dot per sounding object in both views, and the dots move as the film
 * plays. Against `dev:mock`, whose `sound_objects` circles four objects
 * (mockBackend.ts). Keys only.
 */
import { expect, test } from '@playwright/test';
import { focused, press } from './kb';

test('a TrueHD Atmos film shows its objects moving', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('kinemaMockSystem'));
  await page.goto('/');
  await expect.poll(() => focused(page)).toContain('Play');
  await press(page, 'Enter');
  await expect(page.locator('.player')).toBeAttached();

  await press(page, 'i');
  const tab = page.locator('.sw-tab', { hasText: 'Sound objects' });
  await expect(tab).toBeVisible();
  // Its place in the row is its number key.
  // Again if the first press came before the panel's first reading was in
  // (a cold WebKit run).
  await expect(async () => {
    const names = await page.locator('.sw-tab').allTextContents();
    await press(page, String(names.findIndex((n) => n.includes('Sound objects')) + 1));
    await expect(tab).toHaveClass(/current/, { timeout: 1000 });
  }).toPass({ timeout: 15000 });

  const body = page.locator('.sw-body[data-tab="objects"]');
  await expect(body).toContainText('4 objects and 1 fixed channel');
  // The room in perspective: a dot per sounding object.
  const dots = body.locator('.sw-object-dot');
  await expect(dots).toHaveCount(4);

  const where = () => dots.first().evaluate((d) => `${d.getAttribute('cx')},${d.getAttribute('cy')}`);
  const before = await where();
  await expect.poll(where, { timeout: 5000 }).not.toBe(before);

  // Larger by its number again (keyboard and remote): the tab grows and the
  // flat views join; the same number puts it back. Then the pointer's way.
  const small = await body.evaluate((b) => b.getBoundingClientRect().height);
  const number = ((await tab.textContent()) ?? '').replace(/\D/g, '');
  await press(page, number);
  await expect(dots).toHaveCount(12);
  expect(await body.evaluate((b) => b.getBoundingClientRect().height)).toBeGreaterThan(small * 1.5);
  await press(page, number);
  await expect(dots).toHaveCount(4);
  await body.getByRole('button', { name: /Larger/ }).click();
  await expect(dots).toHaveCount(12);
  await body.getByRole('button', { name: /Smaller/ }).click();
  await expect(dots).toHaveCount(4);
});
