import { describe, expect, it } from 'vitest';
import { inkOn } from './colors';

describe('inkOn', () => {
  it('uses dark text on light colours and white on dark ones', () => {
    expect(inkOn('#ffffff')).toBe('#0a0a0c');
    expect(inkOn('#ffd54a')).toBe('#0a0a0c');
    expect(inkOn('#101040')).toBe('#ffffff');
    expect(inkOn('#e23636')).toBe('#0a0a0c'); // WCAG: about 5:1 on dark vs 4:1 on white
  });
  it('accepts short hex and falls back to white for anything else', () => {
    expect(inkOn('#fff')).toBe('#0a0a0c');
    expect(inkOn('red')).toBe('#ffffff');
  });
});
