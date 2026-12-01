// The app's name in the places that cannot read the language files while the
// app runs: the Android label, the Linux desktop entry, the Windows installer.
// The name is `app.name` in languages/<code>.json; this writes it out.
//
//   node scripts/app-name.mjs        write the files (npm run app-name; also
//                                    before `npm run dev` and `npm run build`)
//
// Program, package and file names are not the name: they are fixed `cumohled`.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENGLISH = 'en';
const ANDROID = 'src-tauri/gen/android/app/src/main/res';

/** `{ en: 'Name', cs: 'Name' }` from the files in `dir` that have the key. */
export function namesFrom(dir) {
  const names = {};
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.json')) continue;
    const name = JSON.parse(readFileSync(join(dir, file), 'utf-8'))['app.name'];
    if (typeof name === 'string' && name.trim()) names[file.slice(0, -'.json'.length)] = name.trim();
  }
  return names;
}

const xml = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll("'", "\\'")
    .replaceAll('"', '\\"');

/** In an NSIS string: `$` and `"` are written `$$` and `$\"`. */
const nsis = (text) => text.replaceAll('$', '$$$$').replaceAll('"', '$\\"');

const strings = (name) =>
  `<resources>\n    <string name="app_name">${xml(name)}</string>\n    <string name="main_activity_title">${xml(name)}</string>\n</resources>\n`;

/** The desktop entry Tauri fills in for the Linux packages (`{{…}}` is its). */
function desktop(names) {
  const others = Object.entries(names)
    .filter(([code]) => code !== ENGLISH)
    .map(([code, name]) => `Name[${code}]=${name}\n`)
    .join('');
  return `[Desktop Entry]
Categories={{categories}}
{{#if comment}}
Comment={{comment}}
{{/if}}
Exec={{exec}} %F
StartupWMClass={{exec}}
Icon={{icon}}
Name=${names[ENGLISH]}
${others}Keywords=Kinema;video;player;films;series;
Terminal=false
Type=Application
MimeType=video/x-matroska;video/webm;video/mp4;video/x-m4v;video/quicktime;video/x-msvideo;video/x-ms-wmv;video/x-flv;video/mpeg;video/mp2t;video/x-ogm+ogg;video/3gpp;application/vnd.rn-realmedia;application/x-cd-image;
`;
}

/** Path from the repository root → contents. */
export function render(names) {
  const english = names[ENGLISH];
  const files = {
    [`${ANDROID}/values/strings.xml`]: strings(english),
    'src-tauri/linux/cumohled.desktop': desktop(names),
    'src-tauri/windows/appname.nsh': `; Written by scripts/app-name.mjs from languages/en.json. Not edited by hand.\n!define APP_DISPLAY_NAME "${nsis(english)}"\n`,
  };
  for (const [code, name] of Object.entries(names)) {
    // Android's qualifier for a language with a region is another spelling; not here.
    if (code !== ENGLISH && /^[a-z]{2,3}$/.test(code)) files[`${ANDROID}/values-${code}/strings.xml`] = strings(name);
  }
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = namesFrom(join(root, 'languages'));
  if (!names[ENGLISH]) throw new Error('languages/en.json has no app.name');
  for (const [path, text] of Object.entries(render(names))) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}
