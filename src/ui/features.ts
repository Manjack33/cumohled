/**
 * Playlists are kept in the code (playlists.ts, the API, the database, the
 * pages) but not offered anywhere in the interface: no "Add to a playlist"
 * buttons or menu items, no Playlists tile on the Library page, no rail on
 * Home. Set this to true to bring every entry point back.
 */
export const SHOW_PLAYLISTS = false;

/**
 * Making one's own collection (a saved rule over the library, CollectionPage.tsx,
 * library/collections.ts) is not offered: no "New collection" on the Films and
 * TV shows pages and nothing to save a new one with. Those already kept stay on
 * Home and can be opened, changed and deleted. Set this to true to offer it again.
 */
export const SHOW_OWN_COLLECTIONS = false;
