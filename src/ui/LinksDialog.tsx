/**
 * What to watch before a work: the universe's groups, under an open one its
 * other works, and beside the work picked the kinds of link, of which it takes
 * one or none. Every choice changes the draft at once (draft.ts).
 *
 * A group opens and closes by its heading only. The two buttons beside the list
 * step from heading to heading, from wherever the ring or the wheel has got to
 * (headingJump.ts); they stay put while the list scrolls. The ring stays on
 * them, except going up to the first heading: it goes onto that one.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import EditDialog from './EditDialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { glide, MOTION_MS } from './focusScroll';
import { navFocus } from './focusStore';
import { headingAt, headingPassed, headingScroll, headingStep, landsOnHeading } from './headingJump';
import LinkIcon from './LinkIcon';
import { changeDraft } from '../universes/draft';
import { linksOf, setLink } from '../universes/editOps';
import { groupsOf } from '../universes/groups';
import { RELATION_KEY, RELATIONS } from '../universes/links';
import { seasonRangeOf, seasonRangeText } from '../universes/seasons';
import { workTitle } from '../universes/text';
import type { LibraryRows } from '../universes/useLibraryRows';
import type { UniverseDef, UniverseItem } from '../universes/types';
import { t } from '../i18n';
import './universes.css';

const CLOSE_KEY = 'edit-links-close';
const LIST_KEY = 'edit-links-list';
const PREV_KEY = 'edit-links-prev';
const NEXT_KEY = 'edit-links-next';
const headingKey = (groupId: string) => `edit-links-group:${groupId}`;
/** A work can be listed in several groups: a line is a work in a group. */
const lineOf = (groupId: string, itemId: string) => `${groupId}:${itemId}`;

interface Props {
  /** The universe as shown. */
  def: UniverseDef;
  /** The work whose links these are. */
  item: UniverseItem;
  /** The group it is being edited in: open from the start. */
  groupId: string;
  rows: Pick<LibraryRows, 'rowOf'>;
  onClose: () => void;
}

export default function LinksDialog({ def, item, groupId, rows, onClose }: Props) {
  const [opened, setOpened] = useState(() => new Set([groupId]));
  /** The line whose buttons show. */
  const [picked, setPicked] = useState<string | null>(null);
  /** The group the person is at: where the ring, a jump or a hand scroll last got to. */
  const [at, setAt] = useState(groupId);
  /** Where the list is entered: the control the ring last had in it, or the heading gone to past it. */
  const [spot, setSpot] = useState(() => headingKey(groupId));
  /** Gone to `at` past the ring (a jump, a hand scroll): its heading is marked. */
  const [marked, setMarked] = useState(false);
  /** Past the heading of `at`: up goes back to it first. */
  const [past, setPast] = useState(false);
  /** The list was last touched by the wheel or the pointer: its scrolls are the person's. */
  const byHand = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // On the window: the wheel over any part of the dialog scrolls the list (modalWheel.ts).
    const onWheel = () => {
      byHand.current = true;
    };
    window.addEventListener('wheel', onWheel, { capture: true, passive: true });
    return () => window.removeEventListener('wheel', onWheel, true);
  }, []);
  const links = useMemo(() => linksOf(def, item.id), [def, item.id]);
  const groups = groupsOf(def)
    .map((group) => ({ group, works: group.sections.flatMap((s) => s.items).filter((i) => i.id !== item.id) }))
    .filter(({ works }) => works.length > 0);
  const start = groups.find(({ group }) => group.id === groupId) ?? groups[0];

  /** The ring, or a press, on a control of a group. */
  const reached = (id: string, key: string) => {
    byHand.current = false;
    setAt(id);
    setSpot(key);
    setMarked(false);
    setPast(key !== headingKey(id));
  };
  /** At a group without the ring: its heading marked, and gone past or not. */
  const goneTo = (id: string, beyond = false) => {
    setAt(id);
    setSpot(headingKey(id));
    setMarked(true);
    setPast(beyond);
  };
  const toggle = (id: string) => {
    reached(id, headingKey(id));
    setOpened((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const scroller = () => list.current?.firstElementChild as HTMLElement | null | undefined;
  /** The headings' places in the list's content. */
  const headingTops = (box: HTMLElement) => {
    const origin = box.getBoundingClientRect().top - box.scrollTop;
    return Array.from(box.querySelectorAll('[data-links-heading]'), (el) => el.getBoundingClientRect().top - origin);
  };
  const scrolled = () => {
    const box = scroller();
    if (!box || !byHand.current) return;
    const tops = headingTops(box);
    const index = headingAt(tops, box.scrollTop, box.clientHeight, box.scrollHeight - box.clientHeight);
    if (groups[index]) goneTo(groups[index].group.id, headingPassed(tops, index, box.scrollTop));
  };
  const jump = (by: 1 | -1) => {
    const here = Math.max(0, groups.findIndex(({ group }) => group.id === at));
    const index = headingStep(groups.length, here, by, past);
    if (index === null) return;
    const id = groups[index].group.id;
    byHand.current = false;
    if (landsOnHeading(index, by)) navFocus(headingKey(id));
    // After the ring's arrival there: the mark stays, for a pointer, whose ring is not drawn.
    goneTo(id);
    // Over the ring's own scroll, which only brings the heading into sight.
    const box = scroller();
    if (box) glide(box, 'y', headingScroll(headingTops(box), index), MOTION_MS);
  };
  const sideButton = (key: string, by: 1 | -1, label: string) => (
    <FocusButton
      focusKey={key}
      className="btn-secondary edit-links-jump"
      label={label}
      title={label}
      onSelect={() => jump(by)}
    >
      <span aria-hidden="true">{by < 0 ? '↑' : '↓'}</span>
    </FocusButton>
  );

  const nameOf = (work: UniverseItem) => workTitle(work, rows.rowOf(work));
  const factsOf = (work: UniverseItem) => {
    const seasons = seasonRangeOf(work);
    if (seasons) return seasonRangeText(seasons);
    const row = rows.rowOf(work);
    return String(row?.year ?? work.year ?? '');
  };
  const named = (work: UniverseItem) => [nameOf(work), factsOf(work)].filter(Boolean).join(', ');
  const seasons = seasonRangeOf(item);

  return (
    <EditDialog
      title={t('universes.edit.links.title')}
      current={start ? headingKey(start.group.id) : CLOSE_KEY}
      className="edit-links"
      onClose={onClose}
    >
      <p className="muted">{seasons ? named(item) : nameOf(item)}</p>
      <FocusGroup kind="row" className="edit-links-body" current={LIST_KEY}>
        <FocusGroup kind="list" current={NEXT_KEY} className="edit-links-side">
          {sideButton(PREV_KEY, -1, t('universes.edit.links.prev'))}
          {sideButton(NEXT_KEY, 1, t('universes.edit.links.next'))}
        </FocusGroup>
        <div
          className="edit-links-scroll"
          ref={list}
          onScrollCapture={scrolled}
          onPointerDownCapture={() => (byHand.current = true)}
        >
          <FocusGroup kind="panel" focusKey={LIST_KEY} current={spot} className="shortcuts-list edit-list">
            {groups.length === 0 && <p className="muted">{t('universes.edit.links.none')}</p>}
            {groups.map(({ group, works }) => {
              const open = opened.has(group.id);
              const count = works.filter((w) => links.has(w.id)).length;
              return (
                <div key={group.id} className="edit-links-block" style={{ '--group-color': group.color } as CSSProperties}>
                  <div className={`edit-links-heading ${marked && at === group.id ? 'current' : ''}`} data-links-heading>
                    <FocusButton
                      focusKey={headingKey(group.id)}
                      className="edit-row"
                      expanded={open}
                      label={count > 0 ? t('universes.edit.links.group', { group: group.name, n: count }) : group.name}
                      onSelect={() => toggle(group.id)}
                      onHighlight={() => reached(group.id, headingKey(group.id))}
                    >
                      <span className="edit-check" aria-hidden="true">
                        {open ? '▾' : '▸'}
                      </span>
                      <span className="edit-swatch-dot" aria-hidden="true" />
                      <span>{group.name}</span>
                      {count > 0 && <span className="edit-links-count">{count}</span>}
                    </FocusButton>
                  </div>
                  {open &&
                    works.map((work) => {
                      const line = lineOf(group.id, work.id);
                      const workKey = `edit-links-work:${line}`;
                      const set = links.get(work.id);
                      return (
                        <FocusGroup key={line} kind="row" current={workKey} className="edit-links-line">
                          <FocusButton
                            focusKey={workKey}
                            className={`edit-row edit-links-work ${picked === line ? 'chosen' : ''}`}
                            expanded={picked === line}
                            label={set ? `${named(work)}, ${t(RELATION_KEY[set])}` : named(work)}
                            onSelect={() => {
                              reached(group.id, workKey);
                              setPicked((p) => (p === line ? null : line));
                            }}
                            onHighlight={() => reached(group.id, workKey)}
                          >
                            <span className="edit-row-words">
                              <span>{nameOf(work)}</span>
                              <span className="muted">{factsOf(work)}</span>
                            </span>
                            {set && (
                              <span className={`edit-links-set rel-${set}`}>
                                <LinkIcon relation={set} label={t(RELATION_KEY[set])} />
                                {t(RELATION_KEY[set])}
                              </span>
                            )}
                          </FocusButton>
                          {picked === line &&
                            RELATIONS.map((relation) => {
                              const on = set === relation;
                              return (
                                <FocusButton
                                  key={relation}
                                  focusKey={`edit-links-kind:${line}:${relation}`}
                                  className={`edit-row edit-links-kind ${on ? 'chosen' : ''}`}
                                  label={`${t(RELATION_KEY[relation])}${on ? ' ✓' : ''}`}
                                  onHighlight={() => reached(group.id, workKey)}
                                  onSelect={() => changeDraft((d) => setLink(d, item.id, work.id, on ? null : relation))}
                                >
                                  <span className={`rel-${relation}`}>{t(RELATION_KEY[relation])}</span>
                                  {on && <span aria-hidden="true">✓</span>}
                                </FocusButton>
                              );
                            })}
                        </FocusGroup>
                      );
                    })}
                </div>
              );
            })}
          </FocusGroup>
        </div>
      </FocusGroup>
      <FocusButton focusKey={CLOSE_KEY} className="btn-primary" onSelect={onClose}>
        {t('common.close')}
      </FocusButton>
    </EditDialog>
  );
}
