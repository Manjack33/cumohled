<p align="center">
  <img src="src-tauri/icons/icon.svg" width="112" alt="Čumahleď's icon">
</p>

<h1 align="center">Čumahleď</h1>

<p align="center">
  <b>English</b> · <a href="README.cs.md">Česky</a>
</p>

<p align="center">
  <b>Your films. Set up right, by itself.</b><br>
  A free, Netflix-style library and player for the movies and shows already on
  your disk or NAS — with no server, no account and no settings maze.
</p>

<p align="center">
  <a href="https://github.com/Manjack33/cumohled/releases/latest"><img src="https://img.shields.io/github/v/release/Manjack33/cumohled?style=flat&color=ff5a00" alt="Latest release"></a>
  <a href="https://github.com/Manjack33/cumohled/actions/workflows/ci.yml"><img src="https://github.com/Manjack33/cumohled/actions/workflows/ci.yml/badge.svg" alt="Build"></a>
  <a href="docs/PLATFORMS.md"><img src="https://img.shields.io/badge/runs_on-Windows_11_%7C_Linux_%7C_Android_TV-16171D?style=flat" alt="Runs on Windows 11, Linux and Android TV"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Manjack33/cumohled?style=flat&color=16171D" alt="Licence: MIT"></a>
</p>

<p align="center">
  <a href="https://github.com/Manjack33/cumohled/releases/latest"><b>Download</b></a> ·
  <a href="#install">Install</a> ·
  <a href="docs/FEATURES.md">Everything it does</a> ·
  <a href="docs/TROUBLESHOOTING.md#testing-it-and-giving-feedback">Give feedback</a>
</p>

<!-- Three wide shots (docs/images/README.md). A fourth wide one (the player
     with the playback details panel open) could make this a 2x2 grid. -->
<p align="center">
  <img src="docs/images/home.jpg" width="100%" alt="Home: a full-width backdrop for a title from the library, with rails of posters beneath it">
</p>
<p align="center">
  <img src="docs/images/detail.jpg" width="49%" alt="A 4K HDR film's page: poster, description, scores, and badges for the picture, sound and file">
  <img src="docs/images/player.jpg" width="49%" alt="The player: the film's title and end time at the top, the seek bar and controls beneath the picture">
</p>

*Čumahleď is based on [Skrin](https://github.com/basswaves/skrin) version 0.23
by Basswaves: a personal fork with changes of its own. See
[About this fork](#about-this-fork).*

## Plays it right

- **The screen matches the film.** Its refresh rate for smooth 24p, and HDR
  switched on for an HDR film.
- **Atmos, DTS:X and TrueHD reach the receiver untouched**, when the receiver
  takes them.
- **It asks your equipment first.** The screen, the receiver and the sound
  outputs are asked what they can do, and Settings says what each choice gives
  and what it costs.
- **Press `i` and it shows its working.** The display's real refresh rate, the
  frame cadence, which scaler ran and why, and the colour pipeline end to end.

  <img src="docs/images/stats.png" width="300" alt="The playback details panel: what the screen can show, the source, the display and the cadence">

- **Nothing invented.** No machine-learning upscaling, no frame interpolation,
  and no quality presets: what is in the film is what is shown.
- **Plays through mpv** on Windows and Linux, and through Android's own player
  (Media3) on Android TV.

## Browses like a streaming app

- **Posters, backdrops, cast and episode stills** arrive by themselves and are
  kept locally, so browsing works offline.
- **Or nothing online at all**: *Keep everything on this computer* (Settings →
  Privacy) matches names on your device against a
  list IMDb publishes for everyone, and sends nothing about your library
  anywhere. Settings → Privacy lists every service Čumahleď can contact, what it
  sends and what stops it.
- **Universes** group films and shows into connected worlds, starting with
  Marvel, with a hint of what to watch first on each title. A work you do not
  own yet can still be opened and filled in with a poster and details.
- **Continue watching and the next episode**, remembered per file.
- **Skips intros, recaps and credits**, from chapter markers, the episodes' own
  audio, or two community databases you can switch on.
- **Badges say what the file really holds**: resolution, Dolby Vision profile,
  HDR format, the exact sound format and the aspect ratio measured from the picture.
- **Subtitles in your language** when the sound is in another, and none when it
  is not.
- **Mouse, keyboard or remote**, with a TV layout that fills the screen for the sofa.

## Your files, left alone

- **No server.** One program; close it and nothing is left running.
- **A NAS or a USB drive** works as easily as a local disk; a share that is
  switched off is left alone, not treated as empty.
- **It refuses to guess.** A match it is not sure of goes to a review queue
  with the reason, instead of the wrong film on your file.
- **Nothing is moved, renamed or written** to your media, unless you press the
  optional `.nfo` export yourself.
- **Home videos and clips** get a place of their own, never matched; playlists
  play films, episodes and videos in your order.

The full list, and why Čumahleď exists between VLC, Kodi and Plex, is in
[What Čumahleď does](docs/FEATURES.md).

## Is it for you?

**Yes, if** you keep your own films and shows as files — on a PC, a laptop
plugged into the TV, a Linux PC or an Android TV box — and want them to look and
sound right without it becoming a project.

**Probably not, if you want:**

- **Your library on every screen in the house, or on the road.** With no
  server, a film plays on the device Čumahleď runs on.
- **Streaming-service apps or an add-on store.** Čumahleď plays the files you own.
- **A tuning bench** of upscalers and shader chains. Čumahleď makes those choices
  on purpose.
- **Apple TV, iPhone or iPad.** Not planned; a Mac version maybe one day, with
  no promise attached.

## Install

- **Windows 11:** [the installer](https://github.com/Manjack33/cumohled/releases/latest)
  (or the ZIP). Windows asks once whether to run it: **More info → Run anyway**.
- **Linux:** a `.deb`, `.rpm` or folder, x86-64 and ARM —
  `sudo apt install ./cumohled-linux-amd64.deb` or `sudo dnf install ./cumohled-linux-x86_64.rpm`.
- **Android TV** (early version): copy `cumohled-android.apk` to the device and open it.

<details>
<summary>Checksums, removing Čumahleď, Linux HDR, the Android certificate, and the first run</summary>

<br>

- [Installing Čumahleď](docs/INSTALL.md) — each platform in full: the installer
  and the ZIP, why Windows asks, checking a download's checksum, updates,
  removing Čumahleď, what HDR needs on Linux, and the certificate every Android
  release is signed with.
- [Setting Čumahleď up](docs/SETUP.md) — the first run, the optional extras
  (ffmpeg, Skiptro, TheIntroDB, IntroDB), and how Čumahleď reads file names.
- [Platform support](docs/PLATFORMS.md) — what works where, what has been
  tested, and what the Android version is still missing.
- [Building from source](CONTRIBUTING.md#building).

</details>

Then choose your languages (the app, the sound, the subtitles and the
descriptions), say where your films are, and press **Scan my library**. Čumahleď asks GitHub for the latest version number
and says in Settings when one is out; it never downloads or installs anything
by itself.

## About this fork

Čumahleď is a personal fork of [Skrin](https://github.com/basswaves/skrin), a
project by Basswaves, with changes of its own: a Czech translation and language
choices, a Universes tab, a first-run guide shortened to languages and folders,
and several online services removed (OpenSubtitles, Trakt, SIMKL, TVmaze,
Wikidata, Wikipedia, OMDb, winget, and importing what you watched from Kodi,
Jellyfin, Emby and Plex). The original author is credited in [LICENSE](LICENSE)
and [NOTICE.md](NOTICE.md), and the licence stays MIT. The fork follows its own
direction and does not regularly merge changes from Skrin.

The changes in this fork are made with the help of Claude, Anthropic's AI coding
assistant. How the code is checked:

- **Automated tests on every change.**
- **Scripts run the real app and the real player** through scripted sessions,
  not just the parts in isolation.
- **Decisions and traps found along the way are written down**
  ([HISTORY](docs/HISTORY.md), [GOTCHAS](docs/GOTCHAS.md)); those documents
  were started in the original project.
- **MIT-licensed**, and all of it is here to read.

It is an early project, tested on a small number of setups.

## Marvel universe data

The Marvel preset on the Universes tab
([marvel.json](src/universes/presets/marvel.json)) is built from the dataset of
[RedDTG/mcu-flowchart](https://github.com/RedDTG/mcu-flowchart). Taken from it:
the list of titles and their release years, their order, the grouping into
universes, phases and sagas with their names and colours, and the links between
titles behind the "what to watch before" hint. Its summaries and posters are not
used; TMDB ids were matched by this project, which also adds and adjusts entries.
The Star Wars and Star Trek presets do not come from it.

## Feedback

- **Something wrong?** [When something goes wrong](docs/TROUBLESHOOTING.md)
  says where the logs are; attach them to a
  [bug report](https://github.com/Manjack33/cumohled/issues/new?template=bug_report.yml).
- **Tried it on your equipment?** A [device report](https://github.com/Manjack33/cumohled/issues/new?template=device_report.yml)
  that says "works" is as useful as one that says "broken".
- **An idea?** A [feature request](https://github.com/Manjack33/cumohled/issues/new?template=feature_request.yml);
  read the settled decisions in [CONTRIBUTING.md](CONTRIBUTING.md) first.
- **A question or a story** goes in [Discussions](https://github.com/Manjack33/cumohled/discussions);
  anything exploitable goes to [SECURITY.md](SECURITY.md).

## Documentation

| | |
|---|---|
| [docs/FEATURES.md](docs/FEATURES.md) | What Čumahleď does, in full, and who it is for |
| [docs/INSTALL.md](docs/INSTALL.md) · [docs/SETUP.md](docs/SETUP.md) | Installing, the first run, optional extras, file names |
| [docs/PLATFORMS.md](docs/PLATFORMS.md) | What works where, and known limitations |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Logs, bug reports and feedback |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to build, verify and submit a change |
| [docs/DESIGN.md](docs/DESIGN.md) · [docs/HISTORY.md](docs/HISTORY.md) | Architecture, and why each decision went the way it did |
| [docs/GOTCHAS.md](docs/GOTCHAS.md) | Traps in libmpv, Tauri, SQLite and spatial navigation |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What is next, what is not planned, and where help is wanted |
| [NOTICE.md](NOTICE.md) · [SECURITY.md](SECURITY.md) | Third-party licences; how to report a security problem |

## Licence

[MIT](LICENSE), with the original author's copyright kept. Čumahleď links against libmpv, which is LGPL, and the Windows
release bundles an unmodified LGPL build of it that you are free to replace.
The Android version uses Google's Media3 player (Apache-2.0) instead. It uses
data from TMDB, TheIntroDB and IntroDB, each under their own terms. [NOTICE.md](NOTICE.md) has the detail.

<img src="public/tmdb.svg" alt="TMDB" height="20"><br>
This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.
