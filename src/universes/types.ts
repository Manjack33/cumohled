/** Reference to a TMDB entry. */
export type TmdbRef = { type: 'movie' | 'tv'; id: number };

export interface UniverseItem {
  /** Global id derived from TMDB: `movie:ID`, `tv:ID` or `tv:ID:sN`. */
  id: string;
  kind: 'movie' | 'show' | 'season';
  tmdb: TmdbRef;
  /** Season number, required when `kind` is `season`. */
  season?: number;
  title: string;
  year: number | null;
  hints?: { required?: string[]; optional?: string[]; references?: string[] };
}

export interface UniverseSection {
  id: string;
  name: string;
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
  groups?: UniverseGroup[];
  sections?: UniverseSection[];
}
