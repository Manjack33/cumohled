import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHoldPress, HOLD_MS, NO_RELEASE_MS } from './useHoldPress';

describe('OK pressed or held on a tile', () => {
  let now = 0;
  let down = false;
  const onPress = vi.fn();
  const onHold = vi.fn();
  const onHoldWhileDown = vi.fn();
  const make = () =>
    createHoldPress({ onPress, onHold, onHoldWhileDown, stillHeld: () => down, now: () => now });
  const wait = (ms: number) => {
    now += ms;
    vi.advanceTimersByTime(ms);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    now = 1000;
    down = false;
    vi.clearAllMocks();
  });
  afterEach(() => vi.useRealTimers());

  it('is a press when let go early, decided on the release', () => {
    const press = make();
    press.keyDown(false);
    expect(onPress).not.toHaveBeenCalled();
    wait(HOLD_MS - 1);
    press.keyUp();
    expect(onPress).toHaveBeenCalledTimes(1);
    wait(NO_RELEASE_MS);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onHold).not.toHaveBeenCalled();
  });

  it('is a hold at the first repeat late enough, once', () => {
    const press = make();
    press.keyDown(false);
    wait(HOLD_MS / 2);
    press.keyDown(true);
    expect(onHold).not.toHaveBeenCalled();
    wait(HOLD_MS / 2);
    press.keyDown(true);
    wait(60);
    press.keyDown(true);
    press.keyUp();
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onHoldWhileDown).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('is a hold when released late with no repeats, and nothing is left held', () => {
    const press = make();
    press.keyDown(false);
    wait(HOLD_MS);
    press.keyUp();
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onHoldWhileDown).not.toHaveBeenCalled();
    expect(onPress).not.toHaveBeenCalled();
  });

  it('is a press from a remote that sends neither release nor repeats', () => {
    const press = make();
    press.keyDown(false);
    wait(NO_RELEASE_MS);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onHold).not.toHaveBeenCalled();
  });

  it('is a hold when a controller’s A is still down as that time runs out', () => {
    const press = make();
    down = true;
    press.keyDown(false);
    wait(NO_RELEASE_MS);
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onHoldWhileDown).toHaveBeenCalledTimes(1);
    wait(2000);
    press.keyUp();
    expect(onPress).not.toHaveBeenCalled();
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it('ignores the tail of a hold begun elsewhere', () => {
    const press = make();
    press.keyDown(true);
    wait(NO_RELEASE_MS);
    press.keyUp();
    expect(onPress).not.toHaveBeenCalled();
    expect(onHold).not.toHaveBeenCalled();
  });

  it('does nothing once cancelled', () => {
    const press = make();
    press.keyDown(false);
    press.cancel();
    wait(NO_RELEASE_MS);
    press.keyUp();
    expect(onPress).not.toHaveBeenCalled();
    expect(onHold).not.toHaveBeenCalled();
  });
});
