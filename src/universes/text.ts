import { useMemo } from 'react';
import { t, useAppLanguage, type MessageKey } from '../i18n';
import { UNIVERSES } from './registry';
import type { UniverseDef, UniverseGroup, UniverseItem, UniverseSection } from './types';

/**
 * Names of universes, groups and sections come from the language files
 * (`universe.<id>.name`, `universe.<id>.group.<gid>.name|short`,
 * `universe.<id>.section.<sid>`). What a language lacks falls back to the name
 * in the definition itself, which is all a universe the user makes will have.
 * Titles of works are not translated here: they come from TMDB.
 */
export type TextLookup = (key: string) => string | undefined;

/** Looks a key up in the language shown; undefined when no language file has it. */
export const appText: TextLookup = (key) => {
  const text = t(key as MessageKey);
  return text === key ? undefined : text;
};

/** A copy of the universe with its names in the language `lookup` speaks. */
export function localizeUniverse(def: UniverseDef, lookup: TextLookup): UniverseDef {
  const section = (s: UniverseSection): UniverseSection => {
    const name = lookup(`universe.${def.id}.section.${s.id}`);
    return name === undefined ? s : { ...s, name };
  };
  const group = (g: UniverseGroup): UniverseGroup => ({
    ...g,
    name: lookup(`universe.${def.id}.group.${g.id}.name`) ?? g.name,
    shortName: lookup(`universe.${def.id}.group.${g.id}.short`) ?? g.shortName,
    sections: g.sections.map(section),
  });
  return {
    ...def,
    name: lookup(`universe.${def.id}.name`) ?? def.name,
    ...(def.groups ? { groups: def.groups.map(group) } : {}),
    ...(def.sections ? { sections: def.sections.map(section) } : {}),
  };
}

/** The shipped universes with names in the language shown; renews when the language changes. */
export function useUniverses(): UniverseDef[] {
  const language = useAppLanguage();
  return useMemo(() => UNIVERSES.map((def) => localizeUniverse(def, appText)), [language]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * The name to show for a work: the stored title (from TMDB, in the language of the details) when
 * there is one, else the preset's own. A season item keeps the preset's title, since the stored
 * row is the whole series.
 */
export function workTitle(item: UniverseItem, stored: { title: string } | null | undefined): string {
  return item.kind === 'season' ? item.title : (stored?.title ?? item.title);
}
