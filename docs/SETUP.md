# Setting Čumohleď up

Back to the [README](../README.md). The first run, the optional extras, and how Čumohleď reads file names.

## First run

The app opens on a welcome panel that asks two things, each answered in a
press:

- **Where you will watch** — a TV from the sofa gives big text and the whole
  screen, made for a remote; a desk gives a window.
- **Where your videos are.** Point it at where you keep your movies, and
  another at your TV shows if they live somewhere else. Local drives and
  network shares both work. Nothing is moved, renamed or written to — the
  files are only read. The one exception is an optional export of .nfo files
  that you have to press yourself.

On Android there is no system folder picker on a TV, so Čumohleď shows its own:
the device's storage, a USB drive, or a network drive (a NAS or a computer's
shared folder, which it signs in to itself). The first time, Android asks to
let Čumohleď read the files.

Then press **Scan my library**. The first scan takes a few minutes on a large
library, and while it runs Čumohleď asks the rest on a few short pages, each
one skippable, with **Finish later** to go straight to the library:

- **Picture and sound:** sound straight to a receiver, the screen matched to
  the film, HDR switched on for HDR films — each with what it gives and what
  it costs, for every device that can, only the ones connected now, or off.
  Skipped, everything stays off.
- **Skipping intros:** skip them, or show a Skip button; and whether to
  ask TheIntroDB and IntroDB, which know them from other viewers (off unless
  you switch them on).
- **Intros and picture details** (Windows and Linux):
  [ffmpeg](https://ffmpeg.org), which Čumohleď uses for intros, credits and a
  title's picture and sound details but does not include.

Everything on them is in Settings too — grouped the same way, by what you
want rather than by service, with a search box at the top of the list — and
Settings → Library → **Run setup again** brings the pages back. After the first scan, Čumohleď scans once at
every start and only looks at what changed.

<img src="images/settings.png" width="240" alt="The Settings list: a search box above nine sections named by what you want, from Library and Playback to Privacy and Advanced">

Posters, descriptions and artwork come from [TMDB](https://www.themoviedb.org),
through a key Čumohleď carries — there is nothing to sign up for. If you would
rather use a free TMDB key of your own, paste it in Settings → Posters & ratings.
Without a working key nothing is looked up online: titles come from the file
names alone.

Press **?** at any time — or the **?** button in the top bar — for the full list
of keys and remote buttons.

## Optional extras

None of these are bundled, downloaded or required. Each one adds a feature, and
without it that feature is skipped and everything else carries on.

| | What it adds | Without it |
|---|---|---|
| **[ffmpeg](https://ffmpeg.org/download.html)** | Čumohleď's own intro and credits detection, by fingerprinting a season's audio; and the picture and sound badges on a title's page — resolution, Dolby Vision, HDR, Atmos, the measured aspect ratio | Intros and credits come from chapter markers and, if switched on, the community databases; a title's page keeps its source, studio, age rating and scores, without the picture and sound badges |
| **[Skiptro](https://github.com/MikeSiLVO/skiptro-releases)** | A second, well-tuned intro detector that Čumohleď can run and read | The built-in detector handles it |

These two are for Windows and Linux; Android has no way to run them, and its
intro skips come from the two community databases below.

Put ffmpeg on your `PATH`, or point Settings at it. On Linux the `.deb` and
`.rpm` packages recommend it. Fedora's own `ffmpeg-free` leaves out HEVC and
E-AC-3; Čumohleď says in Settings what that costs, and RPM Fusion's full `ffmpeg`
has them.

Skiptro is configured the same way as a copy of ffmpeg you have, at whatever
path you installed it to — point Čumohleď at `skiptro.exe`,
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
leave it out. On Linux the Čumohleď folder is readable only by you. Restoring a
safety copy means typing the key again.

## How Čumohleď reads file names

Čumohleď works out what a file is from its folder and file name. Two layouts
always work:

- Films: `Title (Year)/Title (Year).mkv`
- Episodes: `Show/Season 01/Show S01E01.mkv`

Release-style names with dots and tags (`Title.2019.1080p.BluRay-GRP.mkv`)
are fine too, and a folder with the title can carry a file with only tags.
An NFO file beside the video, holding a TMDB or IMDb number, settles the match.

Čumohleď only accepts a match it is sure of. A file it would be guessing at goes
to Settings → Library → Needs attention, where you search and link the right
title, keep it under its own name, or ignore it. The full guide is the section
[How Čumohleď reads file names](#how-čumohleď-reads-file-names) below.
