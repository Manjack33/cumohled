/**
 * The name where the app cannot read its language files: the Android label,
 * the Linux desktop entry, the Windows installer. They are written from
 * `languages/*.json` by `scripts/app-name.mjs`; a rename is a change to those
 * files and `npm run app-name`, and this test says when the second is missing.
 */
import { describe, expect, it } from 'vitest';
import { namesFrom, render } from '../../scripts/app-name.mjs';
import en from '../../languages/en.json';
import cs from '../../languages/cs.json';
import tauri from '../../src-tauri/tauri.conf.json';
import installer from '../../src-tauri/tauri.installer.conf.json';

const written = import.meta.glob(
  [
    '../../src-tauri/gen/android/app/src/main/res/values*/strings.xml',
    '../../src-tauri/linux/cumohled.desktop',
    '../../src-tauri/windows/appname.nsh',
  ],
  { eager: true, query: '?raw', import: 'default' }
) as Record<string, string>;
const onDisk = (path: string) => written[`../../${path}`];

const names = { en: en['app.name'], cs: cs['app.name'] };

describe('the generated files', () => {
  it('read the names from the language files', () => {
    expect(namesFrom('languages')).toMatchObject(names);
  });

  it.each(Object.entries(render(names)))('%s is as the language files say', (path, text) => {
    expect(onDisk(path), `run npm run app-name to write ${path}`).toBe(text);
  });

  it('changes with the names', () => {
    const renamed = render({ en: 'Pixel & <Co>', cs: 'Pixlík' });
    const android = renamed['src-tauri/gen/android/app/src/main/res/values/strings.xml'];
    expect(android).toContain('Pixel &amp; &lt;Co&gt;');
    expect(renamed['src-tauri/gen/android/app/src/main/res/values-cs/strings.xml']).toContain('Pixlík');
    const desktop = renamed['src-tauri/linux/cumohled.desktop'];
    expect(desktop).toContain('\nName=Pixel & <Co>\n');
    expect(desktop).toContain('\nName[cs]=Pixlík\n');
    expect(desktop).toContain('StartupWMClass={{exec}}');
    expect(renamed['src-tauri/windows/appname.nsh']).toContain('!define APP_DISPLAY_NAME "Pixel & <Co>"');
  });

  it('puts a quote or a dollar in the installer safely', () => {
    const nsh = render({ en: 'A "b" $c' })['src-tauri/windows/appname.nsh'];
    expect(nsh).toContain('!define APP_DISPLAY_NAME "A $\\"b$\\" $$c"');
  });

  it('is the one place the generated paths are written', () => {
    expect(Object.keys(render(names)).sort()).toEqual([
      'src-tauri/gen/android/app/src/main/res/values-cs/strings.xml',
      'src-tauri/gen/android/app/src/main/res/values/strings.xml',
      'src-tauri/linux/cumohled.desktop',
      'src-tauri/windows/appname.nsh',
    ]);
  });
});

describe('the technical names', () => {
  it('are cumohled, and the app id stays so the library stays put', () => {
    expect(tauri.identifier).toBe('com.kinema.app');
    expect(tauri.productName).toBe('cumohled');
    expect(installer.mainBinaryName).toBe('cumohled');
  });
});
