/**
 * Home's line about a folder the scan found empty where it held videos
 * (GitHub #33, scanTrouble.ts): "Remove these from the library" and "Don't
 * show again", by remote, each taking the line away with the ring back on
 * Play. That the line stays away at the next start is withoutIgnored's unit
 * test and a real-app `kinema_run` (round 13 F); the removal is
 * missing_file.rs `an_emptied_folder_is_taken_out_only_while_it_is_empty`.
 */
import { expect, test, type Page } from '@playwright/test';
import { focused, open, press } from './kb';

const LINE = 'folder now empty: 41 :: D:/Blu-Ray/Series';

async function home(page: Page): Promise<void> {
  await page.addInitScript((e) => localStorage.setItem('kinemaMockScanErrors', e), JSON.stringify([LINE]));
  await open(page, 'windows');
  await expect(page.locator('.home-notice-scan .home-notice-text')).toContainText(
    'D:/Blu-Ray/Series is empty where it held 41 videos'
  );
}

const notice = (page: Page) => page.locator('.home-notice-scan');

test('Remove these from the library: by remote, the folder taken out and the line gone', async ({ page }) => {
  await home(page);
  await press(page, 'ArrowDown');
  await expect.poll(() => focused(page)).toBe('Remove these from the library');
  await press(page, 'Enter');
  await expect(notice(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __emptiedRemoved?: string[] }).__emptiedRemoved)).toEqual([
    'D:/Blu-Ray/Series',
  ]);
  await expect(page.locator('.missing-file-removed')).toContainText('Removed 3 videos from the library');
  await expect.poll(() => focused(page)).toContain('Play');
});

test('Don’t show again: by remote, the line gone and the folder remembered', async ({ page }) => {
  await home(page);
  await press(page, 'ArrowDown');
  await press(page, 'ArrowRight');
  await expect.poll(() => focused(page)).toBe('Don’t show again');
  await press(page, 'Enter');
  await expect(notice(page)).toHaveCount(0);
  await expect.poll(() => focused(page)).toContain('Play');
  const stored = await page.evaluate(() =>
    (window as unknown as { __kinemaMock: { settings: Map<string, string> } }).__kinemaMock.settings.get(
      'emptied_folders_ignored'
    )
  );
  expect(JSON.parse(stored ?? '[]')).toEqual([LINE]);
});

test('the buttons are the mouse’s too', async ({ page }) => {
  await home(page);
  await notice(page).getByRole('button', { name: 'Don’t show again' }).click();
  await expect(notice(page)).toHaveCount(0);
});
