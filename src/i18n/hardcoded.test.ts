/**
 * Translated files stay translated: no words written straight into them.
 * A file joins the list as it is translated.
 */
import { describe, expect, it } from 'vitest';
import { findHardcoded } from './hardcoded';

/** From `src/`. */
const TRANSLATED = [
  'ui/AppLanguageRow.tsx',
  'ui/LanguageSection.tsx',
  'ui/DetailsLanguageRow.tsx',
  'ui/SubtitlesSettings.tsx',
  'ui/settingsIndex.ts',
  'ui/settingsSections.ts',
  'player/subtitleStyle.ts',
  'player/language.ts',
  'library/FixMatch.tsx',
  'library/FilesAndTitle.tsx',
  'library/WorthALookSection.tsx',
  'library/worthALook.ts',
  'library/plainReason.ts',
  'library/localTitle.ts',
  'library/pipeline.ts',
  'library/opened.ts',
  'metadata/match.ts',
  'metadata/importWatched.ts',
  'metadata/moving.ts',
  'metadata/api.ts',
  'ui/search.ts',
  'ui/CollectionPage.tsx',
  'ui/PlaylistsPages.tsx',
  'ui/PlaylistPicker.tsx',
  'ui/VideosPages.tsx',
  'ui/FoldersPage.tsx',
  'ui/FolderBrowser.tsx',
  'ui/AddFolder.tsx',
  'ui/NetworkPlaces.tsx',
  'library/collections.ts',
  'library/playlists.ts',
  'library/videos.ts',
  'library/folders.ts',
  'library/placing.ts',
  'library/PlaceChooser.tsx',
  'ui/TitleDetail.tsx',
  'ui/aboutTitle.ts',
  'ui/ageRating.ts',
  'ui/badges.ts',
  'ui/seasonBadges.ts',
  'ui/MediaBadges.tsx',
  'ui/FileInfo.tsx',
  'ui/VersionDialog.tsx',
  'ui/useVersions.ts',
  'ui/MissingFile.tsx',
  'ui/MovedOffer.tsx',
  'ui/MergeOffer.tsx',
  'ui/PosterChooser.tsx',
  'ui/PersonPage.tsx',
  'ui/CorrectFacts.tsx',
  'ui/CopyFactsButton.tsx',
  'ui/copyText.ts',
  'library/versions.ts',
  'library/release.ts',
  'library/posters.ts',
  'library/missingFile.ts',
  'library/person.ts',
  'library/stereo.ts',
  'library/myList.ts',
  'ui/badgeWords.ts',
  'App.tsx',
  'capabilities.ts',
  'library/scanWords.ts',
  'library/detectReport.ts',
  'ui/Browse.tsx',
  'ui/Home.tsx',
  'ui/HomeNotices.tsx',
  'ui/Card.tsx',
  'ui/CardGrid.tsx',
  'ui/CardMenu.tsx',
  'ui/cardMenuStore.ts',
  'ui/ContinueRail.tsx',
  'ui/Rail.tsx',
  'ui/RailTrack.tsx',
  'ui/TileGrid.tsx',
  'ui/gridSort.ts',
  'ui/hero.ts',
  'ui/history.ts',
  'ui/PlaySomething.tsx',
  'ui/somethingPick.ts',
  'ui/Shortcuts.tsx',
  'ui/contextMenu.ts',
  'ui/ConfirmButton.tsx',
  'ui/FocusInput.tsx',
  'ui/focusStore.ts',
  'ui/gamepad.ts',
  'ui/OnScreenKeyboard.tsx',
  'ui/LinkCard.tsx',
  'ui/links.ts',
  'ui/TrailerOverlay.tsx',
  'ui/trailer.ts',
  'ui/ErrorBoundary.tsx',
  'ui/PageEndedNotice.tsx',
  'ui/UpdateNotice.tsx',
  'ui/updates.ts',
  'ui/LeaveDialog.tsx',
  'ui/Art.tsx',
  'ui/DrawnPoster.tsx',
  'ui/RemoteImg.tsx',
  'ui/qualityNotice.ts',
  'ui/HeavyFileNotice.tsx',
  'ui/heavyFile.ts',
  'ui/scanTrouble.ts',
  'ui/ffmpegNotice.ts',
  'ui/FfmpegInstall.tsx',
  'ui/ffmpegInstallState.ts',
  'ui/lightLook.ts',
];

const sources = import.meta.glob('../**/*.{ts,tsx}', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

const texts = (source: string) => findHardcoded(source, 'x.tsx').map((f) => f.text);

describe('findHardcoded', () => {
  it.each([
    ['<p>Hello there</p>', 'Hello there'],
    ['<input placeholder="Search" />', 'Search'],
    ["const a = 'Add a folder';", 'Add a folder'],
    ["const o = { label: 'Off' };", 'Off'],
    ["<Row label={on ? 'Off' : x} />", 'Off'],
    ['const s = `${n} files left`;', '… files left'],
    ['<button aria-label="close">x</button>', 'close'],
  ])('reports %s', (source, text) => {
    expect(texts(source)).toContain(text);
  });

  it.each([
    "t('settings.language.appLanguage');",
    "console.warn('could not read it', e);",
    'console.warn(`could not read ${name} here`);',
    '<div className="choice row" />',
    '<div className={`choice row ${x}`} />',
    "import x from './a b';",
    "type A = 'Some Words';",
    "if (e.key === 'Enter') go();",
    "switch (k) { case 'Escape': break; }",
    "document.querySelector('.settings-content button');",
    "const o = { 'Some Key': 1 };",
    "const w = 'Pick this'; // i18n-ignore",
    "// i18n-ignore-start\nconst w = 'Pick this';\n// i18n-ignore-end",
    '<p>&ldquo;{name}&rdquo; · 4</p>',
    "const mode = 'outline-and-shadow';",
  ])('leaves %s alone', (source) => {
    expect(texts(source)).toEqual([]);
  });

  it('says on which line, and goes on after an ignored block', () => {
    const source = "// i18n-ignore-start\nconst a = 'Not this';\n// i18n-ignore-end\nconst b = 'But this';";
    expect(findHardcoded(source, 'x.ts')).toEqual([{ line: 4, text: 'But this' }]);
  });
});

describe('translated files', () => {
  it.each(TRANSLATED)('%s has no words of its own', (file) => {
    const source = sources[`../${file}`];
    expect(source, `${file} is not there`).toBeTypeOf('string');
    expect(findHardcoded(source, file)).toEqual([]);
  });
});
