import { describe, expect, it } from 'vitest';
import { qrSource } from './links';

describe('qrSource', () => {
  /** An image source, never markup put into the page. */
  it('turns the QR code into a data URL', () => {
    const src = qrSource('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1"/></svg>');
    expect(src?.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(src).not.toContain('<');
  });

  it('is nothing when there is no QR code', () => {
    expect(qrSource(null)).toBeNull();
  });
});
