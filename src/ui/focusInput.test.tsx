/**
 * Whose Left and Right a text field's are: the text cursor's once the field
 * was clicked into, the focus ring's while the remote only passes over it.
 * No DOM here: the input element FocusInput renders is taken as it is and its
 * handlers are called in the order the browser calls them.
 */
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

/** The engine's own pointer handler, which puts the ring on a clicked field. */
const ringPointerDown = vi.fn();

vi.mock('./focusStore', () => ({
  useNavLeaf: () => ({
    focused: true,
    props: { 'data-nav-key': 'field', tabIndex: -1, onPointerDown: ringPointerDown },
  }),
}));
vi.mock('./focusGroups', () => ({ useNavKey: () => 'field' }));
vi.mock('./typing', () => ({ useTypingFocus: () => () => false }));

const { default: FocusInput } = await import('./FocusInput');

interface FieldProps {
  ref: { current: unknown };
  onPointerDown: (event: { button: number }) => void;
  onBlur: () => void;
  onKeyDown: (event: { key: string; stopPropagation: () => void }) => void;
}

/** A field holding `value`, with the text cursor at `caret`. */
function field(value: string, caret: number) {
  let element: ReactElement<FieldProps> | undefined;
  function Probe() {
    element = FocusInput({ value, onChange: () => undefined }) as ReactElement<FieldProps>;
    return null;
  }
  renderToStaticMarkup(<Probe />);
  const props = element!.props;
  props.ref.current = { value, selectionStart: caret, selectionEnd: caret, inputMode: '' };
  return props;
}

/** True when the field kept the key, so the ring does not move. */
function keeps(props: FieldProps, key: string): boolean {
  const stopPropagation = vi.fn();
  props.onKeyDown({ key, stopPropagation });
  return stopPropagation.mock.calls.length > 0;
}

describe('Left and Right in a text field', () => {
  it('move the ring over a field the remote only passes over', () => {
    const props = field('Alien', 3);
    expect(keeps(props, 'ArrowLeft')).toBe(false);
    expect(keeps(props, 'ArrowRight')).toBe(false);
  });

  it('move the text cursor right after a click into existing text', () => {
    const props = field('Alien', 3);
    props.onPointerDown({ button: 0 });
    expect(keeps(props, 'ArrowLeft')).toBe(true);
    expect(keeps(props, 'ArrowRight')).toBe(true);
  });

  it('still tell the focus engine about the click', () => {
    ringPointerDown.mockClear();
    const event = { button: 0 };
    field('Alien', 3).onPointerDown(event);
    expect(ringPointerDown).toHaveBeenCalledWith(event);
  });

  it("move the ring on from the text's edge", () => {
    const start = field('Alien', 0);
    start.onPointerDown({ button: 0 });
    expect(keeps(start, 'ArrowLeft')).toBe(false);
    const end = field('Alien', 5);
    end.onPointerDown({ button: 0 });
    expect(keeps(end, 'ArrowRight')).toBe(false);
  });

  it('are the ring’s again once the field is left', () => {
    const props = field('Alien', 3);
    props.onPointerDown({ button: 0 });
    props.onBlur();
    expect(keeps(props, 'ArrowLeft')).toBe(false);
  });
});
