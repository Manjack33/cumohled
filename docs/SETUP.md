# Setting Čumahleď up

Back to the [README](../README.md). The first run, the optional extras, and how Čumahleď reads file names.

## First run

The first run is two pages.

**Page one: languages.** The language of the app, the language the sound starts
in, which subtitles you want (none by default; English, English forced,
Czech or Czech forced are offered) and the language of film and show details.

**Page two: where things are.**

- **Where you will watch** (on desktops) — a TV from the sofa gives big text and
  the whole screen, made for a remote; a desk gives a window.
- **Where your videos are.** Point it at where you keep your movies, and
  another at your TV shows if they live somewhere else. Local drives and
  network shares both work. Nothing is moved, renamed or written to — the
  files are only read. The one exception is an optional export of .nfo files
  that you have to press yourself.
- **A TMDB key**, if the build you run does not carry one (see below).

On Android there is no system folder picker on a TV, so Čumahleď shows its own:
the device's storage, a USB drive, or a network drive (a NAS or a computer's
shared folder, which it signs in to itself). The first time, Android asks to
let Čumahleď read the files.

Then press **Scan my library**. The first scan takes a few minutes on a large
library; Home opens at once and fills up as titles are found. There are no
further setup pages. Picture and sound, skipping intros, privacy and the rest
are in Settings — grouped by what you want rather than by service, with a
search box at the top of the list. After the first scan, Čumahleď scans once at
every start and only looks at what changed.

<img src="images/settings.png" width="240" alt="The Settings list: a search box above nine sections named by what you want, from Library and Playback to Privacy and Advanced">

Posters, descriptions and artwork come from [TMDB](https://www.themoviedb.org).
A build may carry a TMDB key of its own, added when it was made; a build made
from source does not. Without a working key titles are not identified: their
files wait in Settings → Library → Needs attention. A free key of your own can be
pasted on the first run or in Settings → Posters & ratings.

Press **?** at any time — or the **?** button in the top bar — for the full list
of keys and remote buttons.

## Optional extras

None of these are bundled, downloaded or required. Each one adds a feature, and
without it that feature is skipped and everything else carries on.

| | What it adds | Without it |
|---|---|---|
| **[ffmpeg](https://ffmpeg.org/download.html)** | Čumahleď's own intro and credits detection, by fingerprinting a season's audio; and the picture and sound badges on a title's page — resolution, Dolby Vision, HDR, Atmos, the measured aspect ratio | Intros and credits come from chapter markers and, if switched on, the community databases; a title's page keeps its source, studio, age rating and scores, without the picture and sound badges |
| **[Skiptro](https://github.com/MikeSiLVO/skiptro-releases)** | A second, well-tuned intro detector that Čumahleď can run and read | The built-in detector handles it |

These two are for Windows and Linux; Android has no way to run them, and its
intro skips come from the two community databases below.

Put ffmpeg on your `PATH`, or point Settings at it. On Linux the `.deb` and
`.rpm` packages recommend it. Fedora's own `ffmpeg-free` leaves out HEVC and
E-AC-3; Čumahleď says in Settings what that costs, and RPM Fusion's full `ffmpeg`
has them.

Skiptro is configured the same way as a copy of ffmpeg you have, at whatever
path you installed it to — point Čumahleď at `skiptro.exe`,
the command-line one, not `Skiptro-Desktop.exe`.

**TheIntroDB** and **IntroDB** are off until you switch them on, in Settings →
Skipping intros, and need nothing installed. They are two separate collections
of intro, recap and credits times that viewers have shared, looked up one
episode or film at a time, when you play it. IntroDB also knows where some films
have a scene after the credits, so Skip can take you straight to it. Only which
film or episode it is gets sent (and to TheIntroDB the file's length) — no
account, no key, nothing about you.

**Your TMDB key**, if you typed one in, is kept sealed on Windows and Android,
so the library file alone does not give it away, and the weekly safety copies
leave it out. On Linux the Čumahleď folder is readable only by you. Restoring a
safety copy means typing the key again.

## How Čumahleď reads file names

Čumahleď works out what a file is from its folder and file name. Two layouts
always work:

- Films: `Title (Year)/Title (Year).mkv`
- Episodes: `Show/Season 01/Show S01E01.mkv`

Release-style names with dots and tags (`Title.2019.1080p.BluRay-GRP.mkv`)
are fine too, and a folder with the title can carry a file with only tags.
An NFO file beside the video, holding a TMDB or IMDb number, settles the match.

Čumahleď only accepts a match it is sure of. A file it would be guessing at goes
to Settings → Library → Needs attention, where you search and link the right
title, keep it under its own name, or ignore it. The full guide is the section
[How Čumahleď reads file names](#how-čumahleď-reads-file-names) below.
