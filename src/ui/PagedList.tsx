/**
 * A long list in pages (Needs attention, "Here more than once"): above it a bar
 * with the button that hides or shows the list, with more than one page
 * Previous, the page numbers and Next, and at its right end how many items
 * there are, how many a page holds and whatever the list adds (`end`). An
 * empty list keeps only the count and `end`. The bar stays under the top bar while
 * the list is read, and leaves with the list's end (CSS sticky: the bar's
 * container is the list). `data-sticky-list` is how the one scroll rule keeps
 * the ring in the list clear of it (focusScroll.ts).
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import PageSizeSelect from './PageSizeSelect';
import { glide, pageOf } from './focusScroll';
import { navFocus, navFocused } from './focusStore';
import { pageCount, pageItems, pageTurnScroll } from './pagination';
import { t } from '../i18n';
import '../library/fixmatch.css';

interface Props {
  /** Starts the bar's focus keys. */
  name: string;
  /** Items in the whole list. */
  total: number;
  /** The page shown, from 1. */
  page: number;
  onPage: (page: number) => void;
  /** Items a page holds, and another number chosen. */
  size: number;
  onSize: (size: number) => void;
  /** Controls at the bar's right end; they stay when the list is hidden or empty. */
  end?: ReactNode;
  open: boolean;
  onOpen: (open: boolean) => void;
  /** The shown page's items; drawn while the list is open. */
  children?: ReactNode;
}

export default function PagedList({
  name,
  total,
  page,
  onPage,
  size,
  onSize,
  end,
  open,
  onOpen,
  children,
}: Props) {
  const list = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const count = pageCount(total, size);
  const paged = open && total > size;
  const toggleKey = `${name}-toggle`;
  const prevKey = `${name}-prev`;
  const nextKey = `${name}-next`;
  const pageKey = (n: number) => `${name}-page-${n}`;

  // Where the bar sticks: under the page's top bar, as tall as it is drawn.
  const [stickAt, setStickAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const top = bar.current?.closest('.browse')?.querySelector<HTMLElement>('[data-sticky-top]');
    if (!top) return;
    const measure = () => setStickAt(top.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(top);
    return () => watch.disconnect();
  }, []);

  /** A page was pressed for: once it is drawn, the ring and the view follow. */
  const turned = useRef(false);
  const turn = (to: number) => {
    turned.current = true;
    onPage(to);
  };
  const resize = (to: number) => {
    turned.current = true;
    onSize(to);
  };
  useLayoutEffect(() => {
    if (!turned.current) return;
    turned.current = false;
    // Previous on the first page, or Next on the last, can no longer hold the ring.
    const at = navFocused();
    if ((at === prevKey && page === 1) || (at === nextKey && page === count)) {
      navFocus(`${name}-page-${page}`);
    }
    const node = list.current;
    const view = node && pageOf(node);
    if (!node || !view || !bar.current) return;
    const to = pageTurnScroll(
      view.scrollTop,
      node.getBoundingClientRect().top - view.getBoundingClientRect().top,
      parseFloat(getComputedStyle(bar.current).top) || 0,
      view.clientHeight
    );
    if (to !== null) glide(view, 'y', to, 0);
  }, [page, count, size, name, prevKey, nextKey]);

  return (
    <div ref={list} className="paged-list">
      <FocusGroup kind="panel" className="paged-list-body">
        <div ref={bar} className="pager-bar" data-sticky-list="" style={stickAt === null ? undefined : { top: stickAt }}>
          <FocusGroup kind="row" className="pager" current={paged ? pageKey(page) : toggleKey}>
            {total > 0 && (
              <FocusButton focusKey={toggleKey} className="pager-toggle" onSelect={() => onOpen(!open)}>
                {t(open ? 'common.list.hide' : 'common.list.show')}
              </FocusButton>
            )}
            {paged && (
              <>
                <FocusButton focusKey={prevKey} disabled={page === 1} onSelect={() => turn(page - 1)}>
                  {t('common.list.previous')}
                </FocusButton>
                <span className="pager-numbers">
                  {pageItems(page, count).map((item) =>
                    typeof item === 'number' ? (
                      <FocusButton
                        key={item}
                        focusKey={pageKey(item)}
                        className={item === page ? 'pager-number chosen' : 'pager-number'}
                        label={t('common.list.page', { page: item })}
                        onSelect={() => {
                          if (item !== page) turn(item);
                        }}
                      >
                        {item}
                      </FocusButton>
                    ) : (
                      <span key={item} className="pager-gap">
                        …
                      </span>
                    )
                  )}
                </span>
                <FocusButton focusKey={nextKey} disabled={page === count} onSelect={() => turn(page + 1)}>
                  {t('common.list.next')}
                </FocusButton>
              </>
            )}
            <span className="pager-end">
              <span className="pager-total">{t('common.list.total', { n: total })}</span>
              {total > 0 && <PageSizeSelect name={name} size={size} onSize={resize} />}
              {end}
            </span>
          </FocusGroup>
        </div>
        {open && children}
      </FocusGroup>
    </div>
  );
}
