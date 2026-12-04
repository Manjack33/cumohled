import { useMemo } from 'react';
import { t, useAppLanguage, type MessageKey } from '../i18n';
import { findUniverse } from './registry';
import { useUniverseEntries } from './store';
import type { UniverseDef, UniverseGroup, UniverseItem, UniverseSection } from './types';

/**
 * Names of universes, groups and sections come from the language files
 * (`universe.<id>.name`, `universe.<id>.group.<gid>.name|short`,
 * `universe.<id>.section.<sid>`). What a language lacks falls back to the name
 * in the definition itself, which is all a universe the user makes will have,
 * and all a name the user changed keeps.
 * Titles of works are not translated here: they come from TMDB.
 */
export type TextLookup = (key: string) => string | undefined;

/** Looks a key up in the language shown; undefined when no language file has it. */
export const appText: TextLookup = (key) => {
  const text = t(key as MessageKey);
  return text === key ? undefined : text;
};

/** Every section of a definition, grouped or flat. */
const sectionsOf = (def: UniverseDef): UniverseSection[] =>
  def.groups ? def.groups.flatMap((g) => g.sections) : (def.sections ?? []);

/**
 * A copy of the universe with its names in the language `lookup` speaks.
 * `original` is the shipped definition `def` was made from: left out, `def` is
 * that one and everything is translated; null, there is none (the user's own)
 * and nothing is; otherwise only the names still as shipped are.
 */
export function localizeUniverse(def: UniverseDef, lookup: TextLookup, original?: UniverseDef | null): UniverseDef {
  if (original === null) return def;
  const translated = <T extends string | undefined>(key: string, name: T, shipped: boolean): T | string =>
    (shipped ? lookup(key) : undefined) ?? name;
  const section = (s: UniverseSection): UniverseSection => {
    const shipped = !original || sectionsOf(original).some((o) => o.id === s.id && o.name === s.name);
    const name = translated(`universe.${def.id}.section.${s.id}`, s.name, shipped);
    return name === s.name ? s : { ...s, name };
  };
  const group = (g: UniverseGroup): UniverseGroup => {
    const was = original?.groups?.find((o) => o.id === g.id);
    return {
      ...g,
      name: translated(`universe.${def.id}.group.${g.id}.name`, g.name, !original || was?.name === g.name),
      shortName: translated(`universe.${def.id}.group.${g.id}.short`, g.shortName, !original || was?.shortName === g.shortName),
      sections: g.sections.map(section),
    };
  };
  return {
    ...def,
    name: translated(`universe.${def.id}.name`, def.name, !original || original.name === def.name),
    ...(def.groups ? { groups: def.groups.map(group) } : {}),
    ...(def.sections ? { sections: def.sections.map(section) } : {}),
  };
}

/** The shipped and saved universes with names in the language shown; renews when either changes. */
export function useUniverses(): UniverseDef[] {
  const language = useAppLanguage();
  const entries = useUniverseEntries();
  return useMemo(
    () =>
      entries.map(({ def, origin }) =>
        localizeUniverse(def, appText, origin === 'builtin' ? undefined : (findUniverse(def.id) ?? null))
      ),
    [entries, language] // eslint-disable-line react-hooks/exhaustive-deps
  );
}

/**
 * The name to show for a work: the stored title (from TMDB, in the language of the details) when
 * there is one, else the preset's own. A season item is named as its series: which seasons it
 * stands for is said apart from the name (seasons.ts).
 */
export function workTitle(item: UniverseItem, stored: { title: string } | null | undefined): string {
  return stored?.title ?? item.title;
}
