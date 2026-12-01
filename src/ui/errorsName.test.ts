/** The name in an error is read when the error is described, not when the file loads. */
import { describe, expect, it, vi } from 'vitest';

let name = 'First';
vi.mock('../i18n', async (original) => ({
  ...(await original<typeof import('../i18n')>()),
  appName: () => name,
}));

const { describeError } = await import('./errors');

describe('describeError', () => {
  it('names the app as it is called now', () => {
    expect(describeError('database is locked')).toContain('First');
    name = 'Second';
    expect(describeError('database is locked')).toContain('Second');
    expect(describeError('os error 2')).toContain('Second');
    expect(describeError('HTTP 429')).toContain('Second');
  });
});
