/** The right button on a tile: its other thing, or, where there is none, nothing at all. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { useHoldPress } from './useHoldPress';

function rightClick(rightButton?: boolean) {
  const onHold = vi.fn();
  const onPress = vi.fn();
  const preventDefault = vi.fn();
  let menu: (e: { preventDefault: () => void }) => void = () => {};
  function Tile() {
    menu = useHoldPress({ focused: false, onPress, onHold, rightButton }).onContextMenu;
    return null;
  }
  renderToStaticMarkup(<Tile />);
  menu({ preventDefault });
  return { onHold, onPress, preventDefault };
}

describe('the right button on a tile', () => {
  it('does what holding OK does', () => {
    expect(rightClick().onHold).toHaveBeenCalledTimes(1);
  });

  it('does nothing where the tile asks for that, and brings up no menu', () => {
    const done = rightClick(false);
    expect(done.onHold).not.toHaveBeenCalled();
    expect(done.onPress).not.toHaveBeenCalled();
    expect(done.preventDefault).toHaveBeenCalled();
  });
});
