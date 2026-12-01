import { describe, expect, it } from 'vitest';
import { lookupOn } from './api';

describe('lookupOn', () => {
  it('is off unless switched on', () => {
    expect([null, 'off', '', 'on'].map(lookupOn)).toEqual([false, false, false, true]);
  });
});
