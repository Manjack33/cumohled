import { afterEach, describe, expect, it } from 'vitest';
import { coreInEnglish, coreMessage, translateCore } from './coreText';
import { showLanguageForTest } from '.';

// The same inputs as the tests in src-tauri/src/ui_text.rs.
const noStart = (error: string) =>
  `⟦{"k":"core.updates.noStart","p":{"error":${JSON.stringify(error).replace(/⟧/g, '\\u27e7')}}}⟧`;
const noSum = '⟦{"k":"core.updates.noSum"}⟧';

describe('translateCore', () => {
  afterEach(() => showLanguageForTest('en'));

  it('says a marker in the middle of a line and leaves the rest', () => {
    expect(translateCore(`disk: ${noStart('x')} (1)`)).toBe('disk: The download did not start: x (1)');
  });

  it('keeps a value with a closing bracket as it was', () => {
    const value = 'C:\\a ⟧ b {error} ⟦';
    expect(translateCore(noStart(value))).toBe(`The download did not start: ${value}`);
  });

  it('says a marker inside a value too', () => {
    expect(translateCore(noStart(noSum))).toBe(
      "The download did not start: The release's checksum file could not be read."
    );
  });

  it('survives a broken marker and an unknown key', () => {
    expect(translateCore('a ⟦ b')).toBe('a ⟦ b');
    expect(translateCore('a ⟦{nonsense⟧ b')).toBe('a ⟦{nonsense⟧ b');
    expect(translateCore('⟦null⟧')).toBe('⟦null⟧');
    expect(translateCore('⟦{"k":"core.no.such"}⟧')).toBe('core.no.such');
    expect(translateCore(`⟦ ${noSum}`)).toBe("⟦ The release's checksum file could not be read.");
  });

  it('leaves text without a marker alone', () => {
    expect(translateCore('plain {x} text')).toBe('plain {x} text');
  });

  it('follows the app’s language, and stays English when asked', () => {
    const analysed = (n: number) => `⟦{"k":"core.detect.analysed","p":{"n":"${n}"}}⟧`;
    showLanguageForTest('cs');
    expect(translateCore(analysed(3))).toBe('rozpoznané značky: 3 díly');
    expect(translateCore(analysed(5))).toBe('rozpoznané značky: 5 dílů');
    expect(coreInEnglish(analysed(1))).toBe('analysed 1 episode with markers');
    expect(translateCore(coreMessage('core.updates.noSum'))).not.toMatch(/checksum|⟦/);
  });
});
