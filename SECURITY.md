# Security policy

## What Čumohleď's attack surface actually is

Worth stating up front, because it is unusually small:

- **No server, no daemon, no network listener.** Nothing accepts a connection.
- **No accounts, no telemetry, no analytics.** Nothing is sent anywhere about
  what you watch, unless you switch on one of the two skip-time services below.
- **Outbound requests only** — TMDB for details and pictures, IMDb's ratings
  and title files, TheIntroDB and IntroDB (both off unless switched on; then
  they are told which film or episode is playing,
  and TheIntroDB also how long the file is), **one to GitHub** per launch,
  asking for the latest release's version number (`src-tauri/src/updates.rs`;
  Settings → Advanced turns it off), and YouTube when you play a trailer. No
  program is downloaded; the files fetched are IMDb's public tables, read as
  they arrive (`src-tauri/src/imdb.rs`, `imdb_titles.rs`). The frontend's list
  is enforced in `src-tauri/capabilities/default.json` for the HTTP plugin; the
  rest are made from Rust.
- **Your API key stays local.** A TMDB key you enter is stored in the SQLite
  database in your app data folder, and sent only to TMDB. Released builds carry
  a TMDB key of their own, added at build time from a repository secret; none is
  committed. It is not secret from anyone holding the app — any key a program
  sends can be read out of it. Sign-ins an earlier version kept for services
  since removed stay in the database, unread.
- **Media files are read, never modified** — with one explicit exception you
  have to press: NFO export writes `.nfo` sidecars beside your videos.
- **On Linux, Čumohleď also talks to the desktop it runs on** — over D-Bus and
  Wayland, on the same machine only — to read and switch the screen's mode
  (GNOME, Cinnamon, KDE Plasma's `kscreen-doctor`, the wlroots protocol), to
  borrow the receiver's sound device for a film, and to ask logind for sleep
  or shut down (`src-tauri/src/desktop.rs`, `audio_reserve.rs`, `power.rs`).

The parts most worth scrutiny are the ones that cross a trust boundary: the
external process invocation in `src-tauri/src/detect.rs` (Skiptro and ffmpeg,
launched with user-editable argument templates), the XML parsing in
`src-tauri/src/nfo.rs`, and the HTTP clients in `src/metadata/providers.ts`,
`src-tauri/src/introdb.rs` and `src-tauri/src/introdb_app.rs`.

## Reporting a vulnerability

Please **do not open a public issue** for anything exploitable.

Use GitHub's [private vulnerability
reporting](https://github.com/Manjack33/cumohled/security/advisories/new) on this
repository. That opens a channel visible only to the maintainer.

Include what you would put in a bug report — what you did, what happened, and
the relevant part of `app.log` — plus what an attacker would gain.

### What to expect

This is a single-maintainer hobby project, not a funded one. There is no
guaranteed response time and no bug bounty. Reports will be read and taken
seriously, and you will be credited in the fix unless you would rather not be.

## Supported versions

The latest release, and `master`. There are no backports.

## Android

The Android version (since 0.10.0, an early version) is a file you install by
hand, not from an app store, so Android asks once to allow installs from where
you got it. It is signed with Čumohleď's own key; the certificate's SHA-256 is in
the README, and a different one is not from this project. It asks for the
network, and for read access to video files; on Android 11 and later it also
asks for "All files access", which only lets it read subtitle files that sit
beside a film (films play without it). It never writes to your media, does not
run in the background and accepts no connections. Keys and the
database live in the app's private storage, readable by Čumohleď alone unless the
device is rooted. The same limits as on the desktop apply to what it sends and
where (see above). Report a problem in it the same way.

## Things that are not vulnerabilities

- **SmartScreen warns on the downloaded executable** (Windows). It is not code-signed.
  This is expected and documented in the README; verify the SHA-256 published
  with the release instead.
- **Android asks to allow installs from an unknown source.** The `.apk` is not
  from an app store. Verify the checksum and the signing certificate in the
  README instead.
- **API keys are readable in the local database.** They are stored in plain text
  in your own app data folder, deliberately — anything reversible on the same
  machine would be obfuscation, not encryption. Treat the database as being as
  sensitive as the keys in it.
- **The app reads a Skiptro database and runs a Skiptro binary you configured.**
  Pointing it at a hostile executable is not an escalation; you supplied the
  path.
