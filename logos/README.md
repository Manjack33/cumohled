# Universe logos

A universe (Marvel, Star Wars, Star Trek, or one you make yourself) shows its
logo instead of its name when a file with a matching name is in this folder.
Without the file the universe shows its name as plain text; nothing else changes.

**No logos are shipped with the app.** Logos are trademarks of their owners.
Only add a logo you have the right to use. Files in this folder (except this
README) are ignored by git.

## Name

`<universe id>.<extension>`, all lower case for the built-in universes:

| Universe  | File name (any of the extensions) |
|-----------|-----------------------------------|
| Marvel    | `marvel.svg`                      |
| Star Wars | `starwars.svg`                    |
| Star Trek | `startrek.svg`                    |

Extensions: `svg`, `png`, `webp`, `jpg`, `jpeg`. If a universe has several
files, the first in that order is used. A file that cannot be displayed is
skipped and the name is shown instead. A logo is read at most 2 MB in size.

## Where to put it

- **In the app you installed (Linux, Windows, Android):** the `logos` folder in
  the app's data folder, beside the `languages` folder (made the first time the
  app starts). It is read when the Universes tab opens, so reopen the app after
  adding a file. A logo here wins over one built into the app.
- **When building from source:** this folder (`logos/` in the project). The
  files are built into the app, like the files in `languages/`.

## Shape

Every logo gets the same tile, wide at about 2.5 : 1 (the Marvel logo's shape).
A logo of another shape is placed inside it, whole and not stretched; the space
around it is empty (or the universe's own background colour where the universe
defines one). A transparent or wide logo, with a little margin, looks best.
SVG is preferred: it stays sharp at any size. Keep SVG files plain (no
scripts or external links; they are shown as an image and nothing in them runs).
