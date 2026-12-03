# Notices and attribution

Čumahleď itself is MIT licensed — see [LICENSE](LICENSE). It is based on the
[Skrin](https://github.com/basswaves/skrin) project by Basswaves (MIT); the
original licence and author stay in LICENSE. This file covers the
third-party software it links against, the binaries it invokes but does not
ship, and the metadata services it reads.

Nothing here is a third-party binary committed to this repository. The only
native library the app needs is fetched by a documented command at build time,
and everything else is either a normal package dependency or a tool the user
installs themselves.

---

## Native playback library — mpv / libmpv

The player is [libmpv](https://mpv.io). It is **not** in this repository and
**not** built from here. `npx tauri-plugin-libmpv-api setup-lib` downloads a
prebuilt **LGPL** configuration of `libmpv-2.dll` from
[zhongfly/mpv-winbuild](https://github.com/zhongfly/mpv-winbuild) into
`src-tauri/lib/`. The plugin's wrapper, `libmpv-wrapper.dll` (**LGPL-2.1**),
is not the plugin's prebuilt one: the release builds it unmodified from source
with `scripts/build-mpv-wrapper.sh`, as on Linux (see below), with the C runtime
built in so it starts on a Windows that lacks Microsoft's.

Two consequences worth stating plainly:

- The library is **loaded dynamically at runtime** and is not statically linked,
  so linking against it does not impose copyleft obligations on Čumahleď's own
  MIT-licensed source.
- Because the release ZIP and installer redistribute that unmodified LGPL binary, the LGPL's
  relinking condition applies to it. It is satisfied by construction: the DLL
  sits beside the executable and **may be replaced with any compatible build of
  libmpv** without rebuilding Čumahleď. Source for the library is available from
  the mpv project and from the build repository linked above.

If you build a GPL configuration of mpv into a distribution of this app
instead, that distribution becomes subject to the GPL. The default path does
not do this.

**On Linux** no libmpv is shipped at all: the `.deb`, `.rpm` and folder use
the system's own, installed and updated by its package manager, under
whatever licence the distribution builds it with. What they do carry is the
plugin's wrapper, `libmpv-wrapper.so` (**LGPL-2.1**), built unmodified from
its source by `scripts/build-mpv-wrapper.sh` — the commit is named there —
from [nini22P/libmpv-wrapper](https://github.com/nini22P/libmpv-wrapper). It
is a separate file (`/usr/lib/kinema/` in the packages, `lib/` in the folder)
loaded at runtime, and may be replaced with a build of your own.

## Android — Media3 and the Android libraries

On Android no libmpv is used. The player is Google's
[Media3](https://developer.android.com/media/media3) (ExoPlayer and its UI
layer for subtitles), and the app is built with the AndroidX libraries
(AppCompat, Activity, Lifecycle, WebKit), Google's Material Components and the
Kotlin standard library — all **Apache-2.0**, fetched from Google's and Maven
Central's repositories when the app is built and compiled into the `.apk`, never
committed here. Čumahleď adds code beside Media3's own readers (for Blu-ray
`.m2ts` streams) rather than changing them.

## Audio fingerprinting — rusty-chromaprint

[`rusty-chromaprint`](https://crates.io/crates/rusty-chromaprint) (MIT), a pure
Rust implementation with no C library. It is what makes intro and credits
detection possible inside the app rather than as another installed tool.

## Network shares — smb-rs

[`smb`](https://crates.io/crates/smb) and its parts (MIT), a pure Rust SMB 2
and 3 client with no C library, which reaches a NAS where the system does not
open it for Čumahleď (Android). One part, `smb-transport`, is used as a copy with
a one-line change, in `src-tauri/vendor/` with the crate's own licence; its
README there says what changed.

## Sound objects — truehd, dca, auro

The stats panel's Sound objects tab reads where a track's sound objects are
from the track itself, with no other program:

- [`truehd`](https://crates.io/crates/truehd) (truehdd, **Apache-2.0**) for
  Dolby TrueHD's access units and Dolby's object metadata.
- `dca` from [harletty](https://github.com/harletty/harletty-bridge),
  **LGPL-2.1-or-later**: a Rust port of FFmpeg's DTS decoder, with harletty's
  own reading of DTS:X's object metadata. It is compiled into Čumahleď. Its
  source is in this repository, unmodified apart from leaving out its
  examples and tests (`src-tauri/vendor/dca`, with its `LICENSE` and a
  `NOTICE` naming the FFmpeg files and their authors), so anyone can change
  it and build Čumahleď with their own copy, as the LGPL asks. The LGPL's text
  ships with the app as `LICENSE.LGPL-2.1.txt`. Čumahleď's own code stays MIT.
- `auro` from the same project (**Apache-2.0**), which finds Auro-3D in the
  low bits of lossless sound (`src-tauri/vendor/auro`, with its `LICENSE`).

## Filename parsing — guessit-js

[`guessit-js`](https://www.npmjs.com/package/guessit-js) is **LGPL-3.0**. It is
used unmodified, as a library, through its published interface.

## Everything else

The remaining Rust crates and npm packages are permissively licensed (MIT,
Apache-2.0, BSD). `src-tauri/Cargo.lock` and `package-lock.json` are the
authoritative list.

---

## Tools invoked but never shipped

Čumahleď ships no third-party executables, downloads none, and depends on none
being present. Each of these is optional, is found at a path the user chooses,
and its absence degrades one feature rather than breaking the app.

### ffmpeg

Used by `src-tauri/src/analyse.rs` to decode short windows of audio and to run
`blackdetect` on the credits boundary. Not bundled, not downloaded; the path is
configurable in Settings and defaults to whatever is on `PATH`. Without it, the
app's own intro/credits detection is skipped and every other marker source
carries on. ffmpeg is licensed under the LGPL or GPL depending on how the build
you install was configured — that is between you and your ffmpeg.

### Skiptro

Optional intro detection. Čumahleď can run a copy **you installed yourself**, at a
path you chose, with the command lines editable in Settings, and can read its
database at `%APPDATA%\Skiptro\skiptro.db`. Nothing from Skiptro is included
here.

---

## Metadata services

### TMDB

This product uses TMDB and the TMDB APIs but is **not endorsed, certified, or otherwise approved by TMDB**.

Data and images from [The Movie Database](https://www.themoviedb.org), used
non-commercially under [TMDB's terms of use](https://www.themoviedb.org/api-terms-of-use).
Released builds carry an API key of Čumahleď's own, added at build time and not
in this repository; a key a user enters in Settings is used instead and stays
in the local database in app data. As the terms require, nothing from TMDB is
kept longer than six months: older titles and images are fetched again
(`TMDB_MAX_AGE_SECS` in `src-tauri/src/metadata.rs`).

`public/tmdb.svg` is TMDB's own logo, unmodified, taken from their
[logo and attribution page](https://www.themoviedb.org/about/logos-attribution)
and included so the required attribution renders without a network request. The
logo is TMDB's property and is used solely to attribute them, not as a mark of
this project.

### TheIntroDB

Intro and credits segment times from [TheIntroDB](https://theintrodb.org),
community-contributed. Reads are unauthenticated. The terms are honoured in code
rather than only in documentation — see the module header of
`src-tauri/src/introdb.rs`:

- **One episode at a time, when it is played.** The library is never bulk
  fetched; a sweep of every episode is the shape of request their licence exists
  to prohibit.
- **The cache expires** after 30 days, so a local copy never drifts towards
  being a second copy of their database, and community corrections reach users.
- **Attribution is shown in Settings**, beside the switch that enables it.

Accuracy and coverage vary, as with any community database.

### IntroDB

Intro, recap, credits and post-credits segment times from
[IntroDB](https://introdb.app) — a separate service from TheIntroDB, despite the
name. Intro data provided by IntroDB (introdb.app). Reads are unauthenticated,
by IMDb id, and nothing is submitted. Their terms allow use in media players and
forbid bulk downloading; as with TheIntroDB, this is honoured in code — see the
module header of `src-tauri/src/introdb_app.rs`:

- **One film or episode at a time, when it is played.** Never the library in
  bulk.
- **The cache expires** after 30 days, as TheIntroDB's does.
- **Attribution is shown in Settings**, in the words they ask for, beside the
  switch that enables it.

### IMDb

Information courtesy of IMDb (https://www.imdb.com). Used with permission.

Ratings and vote counts from IMDb's
[non-commercial datasets](https://data.imdb.com/non-commercial-datasets/),
used for personal and non-commercial purposes under IMDb's
[terms for them](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX).
As those terms require, only the published file is used — imdb.com itself is
never read — and no copy of it is kept: each copy of Čumahleď fetches
`title.ratings.tsv.gz` for itself, weekly at most, and keeps only the rows for
titles in its own library (`src-tauri/src/imdb.rs`). The credit above is shown
in Settings.

---

## Universe data — mcu-flowchart

`src/universes/presets/marvel.json` is built from the dataset of
[RedDTG/mcu-flowchart](https://github.com/RedDTG/mcu-flowchart) by
`scripts/universes/build-preset.mjs`: titles, release years, order, grouping
into universes, phases and sagas with their names and colours, and the links
between titles. Summaries and posters are not taken. The repository states no
licence of its own (checked 2026-12-03).

---

## Prior art

### Jellyfin intro-skipper

The audio-fingerprint method behind `src-tauri/src/analyse.rs` is the one
[Jellyfin's intro-skipper](https://github.com/intro-skipper/intro-skipper) uses,
reimplemented from scratch.

**Its code is GPL-3.0 C# and none of it is present here.** What transferred is
its *published operating values* — intro searched in the first 25% of an episode
or the first 10 minutes, whichever is smaller; intro 15 s to 2 minutes; credits
under about 4 minutes. Those are facts about how television is cut, not
expression.

What could not transfer is the layer below: the score threshold for a
fingerprint match and the clustering tolerance are calibrated against the
fingerprints Jellyfin's ffmpeg emits, and `rusty-chromaprint` produces a
different fingerprint on a different scale. Those constants were set here by
measurement, not by copying.

### NFO sidecars

The `.nfo` format read and written by `src-tauri/src/nfo.rs` is the de facto
interop format used by Kodi, MediaElch and tinyMediaManager. It is a convention,
not a specification, and no code from any of those projects is used.
