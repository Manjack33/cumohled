/** Reference to a TMDB entry. */
export type TmdbRef = { type: 'movie' | 'tv'; id: number };

export interface UniverseItem {
  /** Global id derived from TMDB: `movie:ID`, `tv:ID` or `tv:ID:sN`. */
  id: string;
  kind: 'movie' | 'show' | 'season';
  tmdb: TmdbRef;
  /** Season number, required when `kind` is `season`. With `seasonTo` it is the first season of a range. */
  season?: number;
  /**
   * Last season of a range (a `season` item of a series, `seasonTo` >= `season`): one tile for several
   * seasons. The id stays that of the first season (`tv:ID:sN`), so ids stay unique and hints to the
   * first season keep working.
   */
  seasonTo?: number;
  title: string;
  year: number | null;
  hints?: { required?: string[]; optional?: string[]; references?: string[] };
}

/** A run of seasons of one series, both ends included (one season: `from` = `to`). */
export interface SeasonRange {
  from: number;
  to: number;
}

/** How a work's detail page was reached, from a universe or a release list: which season and episode to show and which group's colours to use. */
export interface DetailOpts {
  /** A season item opens the whole series on this season. */
  season?: number;
  /** The last season of a range item: the page opens on the first of `season`..`seasonTo` still to be watched. */
  seasonTo?: number;
  /** An episode of `season`: the page lands on its row. */
  episode?: number;
  universeId?: string;
  groupId?: string;
}

export interface UniverseSection {
  id: string;
  /** Heading of the section. May be empty or absent only when it is the only section of its group: no heading is drawn then. */
  name?: string;
  items: UniverseItem[];
}

export interface UniverseGroup {
  id: string;
  name: string;
  shortName: string;
  color: string;
  sections: UniverseSection[];
}

/** A portable universe definition: either `groups` or flat `sections`, never both. */
export interface UniverseDef {
  id: string;
  name: string;
  version: number;
  /** Used only when a logo file `logos/<id>.<ext>` exists (src/universes/logos.ts). CSS colour filling the logo tile around the (contained) logo; should match the logo's own background. */
  logoBackground?: string;
  /** Absent: the logo file of this id (or of `logoId`), if any. A file name: the universe's own picture. Null: no poster, the name shows. */
  poster?: string | null;
  /** Another universe's id whose logo file this one shows: a copy keeps the logo of what it was copied from. */
  logoId?: string;
  /** Place of a shipped universe in the list, ascending; those without one follow, by name. */
  order?: number;
  groups?: UniverseGroup[];
  sections?: UniverseSection[];
}
