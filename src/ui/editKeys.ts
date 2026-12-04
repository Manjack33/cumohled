/** Focus keys of the universe editor's grid and tabs (UniverseEditGrid.tsx). */
export const editCardKey = (groupId: string, itemId: string) => `edit:${groupId}:${itemId}`;
export const editTabKey = (groupId: string) => `edit-tab:${groupId}`;
export const addTileKey = (groupId: string, sectionId: string) => `edit-add:${groupId}:${sectionId}`;
