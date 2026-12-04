import { afterEach, describe, expect, it, vi } from 'vitest';
import { guardLeave, setLeaveGuard } from './leaveGuard';

afterEach(() => setLeaveGuard(null));

describe('leaving a page', () => {
  it('goes at once with no guard', () => {
    const proceed = vi.fn();
    guardLeave(proceed);
    expect(proceed).toHaveBeenCalledOnce();
  });

  it('goes only when the guard says so', () => {
    let held: (() => void) | undefined;
    setLeaveGuard((proceed) => {
      held = proceed;
    });
    const proceed = vi.fn();
    guardLeave(proceed);
    expect(proceed).not.toHaveBeenCalled();
    held!();
    expect(proceed).toHaveBeenCalledOnce();
  });
});
