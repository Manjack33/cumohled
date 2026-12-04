# What Čumahleď does

The long version of the [README](../README.md): why Čumahleď exists, what it sets up by itself, who it is for, and every feature in detail.

## Why Čumahleď

Most people who keep their own video files end up choosing between three kinds
of program, each good at one thing:

- **VLC and MPC-HC play anything and just work**, which is why so many people
  never leave them. But what you get is a file browser with a player in it: no
  posters, no "continue watching", no next episode, no Skip intro — none of the
  niceties of a modern streaming app.
- **Kodi** needs no server, plays almost anything and can be tuned to do exactly
  what you want, which is why enthusiasts love it. The flip side: it can be
  clunky to find your way around, its many settings are a lot for a newcomer,
  and the best-looking skins are heavy, so they can make it sluggish, most of
  all on a modest PC or a TV box.
- **Plex and Jellyfin** look the part and close the gap, but only once a server
  is running somewhere and somebody keeps it maintained.

Čumahleď is the one in between: the library and polish of a streaming app, the
"press play and it works" of VLC, and no server. It is a single program that
looks good out of the box, with nothing to host, skin or maintain. Its
interface is part of the program rather than a skin on top of one, and it eases
off its own effects on weaker hardware, so it stays quick on a TV box as well
as a big PC.

## It sets itself up

Getting a film to look and sound right at home depends on things most people
have never heard of: whether the screen switches to the film's 24 frames a
second or shows it with judder, whether HDR is on, which sound formats the
receiver can take untouched, which subtitles should show. Enthusiasts spend
hours on this in MPC-HC or Kodi. Everyone else never does, and gets a picture
or sound that is a little wrong without ever knowing.

Čumahleď asks your equipment what it can do, and sets things up from the answer:

- **The screen matches the film**: its refresh rate for smooth 24p, and HDR
  switched on for an HDR film.
- **Atmos, DTS:X and TrueHD go to a receiver untouched**, when the receiver
  takes them.
- **Subtitles in your language** when the sound is in another, and none when it
  is not.
- **A film is never matched to the wrong title.** When Čumahleď is not sure, it
  puts the file aside for you to check instead of guessing.

Each choice in Settings says what it gives and what it costs. If you know what
all this means, the setup is the part you get to skip, and the details are one key away: press
`i` while watching to see the display's real refresh rate, the frame cadence,
which scaler ran and why, and the colour pipeline end to end. It reports
rather than flatters.

There is no quality preset to fiddle with, on purpose: the right choice depends
on the film and the screen, and Čumahleď already knows both. Nothing is invented
either. No machine-learning upscaling that makes up detail the master never
had, and no frame interpolation that makes up frames.

## Is it for you?

**Yes, if** you keep your own movies and shows as files — on a PC, a laptop
plugged into the TV, a Linux box or an Android TV box — and want them to look
and sound right without it becoming a project:

- **You never wondered what a refresh rate or a sound format has to do with a
  film**, and you should not have to. Čumahleď sets it up, so the picture and the
  sound are what the film's makers meant, on the equipment you have.
- **You know exactly what they are**, have spent evenings in a config file for
  them, and would rather have them just work. Čumahleď does what you would have
  configured, shows its working when you press `i`, and gives the evenings back.

**Probably not, if you want:**

- **Your library on every screen in the house, or on the road.** With no server,
  a film plays on the device Čumahleď runs on. Several devices can read the same
  NAS, but each keeps its own library and its own place in a film.
- **Streaming-service apps or an add-on store.** Čumahleď plays the files you own.
  Keeping that kind of thing working is a job of its own, and Čumahleď is built to
  run for years without one.
- **A tuning bench.** If you enjoy comparing upscalers and writing shader
  chains, Čumahleď takes those decisions away on purpose: no quality presets, no
  machine-learning upscaling, no frame interpolation. What is in the film is
  what is shown.
- **Apple TV, iPhone or iPad.** Not planned. A Mac version is possible one day,
  with no promise attached.
- **Something to pay for.** Čumahleď is free and open source, and will stay that
  way: no premium tier, no subscription, no "unlock 4K" button. If paying is how
  you know software is good, we are sorry; there is nobody to hand the money to.


## What it does

![A 4K HDR film's detail page: poster, description, scores, badges for the picture, sound and file, and a row of cast portraits](images/detail.jpg)

Detail pages carry the cast, the description and — for a series — every season
and episode, opening on the season you are in, with progress on the ones you
have started. Under the buttons, badges say what the file really holds — for a
series, what the season on screen holds, and which episodes differ — and
beside the year are its age rating and its IMDb and TMDB scores. Posters everywhere show what you have watched,
and switch it: hold OK (or A on a controller), right-click, or click the tick —
in a universe also for works you have no file of. In Continue watching, OK opens
the page and holding it plays at once.

Home shows only what concerns you. At the top is what you were watching (or,
with nothing to continue, a title of the day), with Play, More info, Play
something and, for what you were watching, Remove. Under it: Continue watching,
My list and any collections of your own, **Newly released** (episodes and films
of the last two weeks, of shows and film series you have something of),
**Missing something?** (what came out earlier and you do not have) and Recently
added. Every row shows as many tiles as fit the window, with no sideways
scrolling. Where a row holds more, its heading shows the number and opens them
all, by mouse, keyboard or remote; Continue watching has no such page, and
older items come into view as room is made. The headings of Newly released and
Missing something? always open their full list in Settings → Library, which has
pages and Check now. A tile or a row there opens the title's page, a show on the
first episode named, a film ready to have a file linked to it; it joins your
library only once it has one. A tile of those two rows has the watched tick like
any other: it marks the film, or only the episodes the tile names, and the tile
leaves the list (a film not yet looked up needs the TMDB key and a connection).
A film that belongs to a film series says the series' name at the foot of its
poster, and on its rows in Settings → Library.

A film series' page (from its tile on the Movies page) and **More in this
series** on a film's page list every film of the series in release order, not
only yours: the others are dimmed and marked **Not in library**, or
**Upcoming** when they are announced or not out yet. A press opens their page;
those already out have the watched tick, upcoming ones do not, and an unreleased
film's page has no Mark watched button either. They join your
library only once they have a file. The series page counts yours out of all of
them. **More in this series** opens turned to the film of the page. Movies has a
tile for a series you have two films of, and for one you have a single film of
once its list is stored and holds two or more, beside the film itself; the tile
counts only yours.
Without the TMDB key, or with everything kept on this computer, the lists show
what is stored.

![The player's controls: the seek bar, the transport in the middle, chapters, audio and subtitles and volume at the right](images/player.jpg)

A remote works the way it does on any streaming app: **OK** pauses, **←/→**
seek (hold to go faster), and **↑/↓** bring up the controls — the seek bar,
audio and subtitles, volume. Back steps back to wherever you came from.
A mouse's side buttons (or Alt+←/→) step back and forward between pages.
While a pop-up window is open, the wheel scrolls only that window.
A game controller works like a remote too: D-pad or stick to move, A to
choose, B for Back, Y to play or pause, LB/RB to switch tabs.
The Movies, TV shows and Universes tabs remember where you were in them while
the app runs: come back and the same page opens (a title, on the season it
showed; a universe, on its group), with Back leading the way you went. Choose
the tab again to get its list. Pages opened from Home or Search do not count.

- **Finds your movies and shows** by walking folders you nominate. It never reads
  file contents to identify them, so scanning a NAS stays cheap.
- **Fetches posters, backdrops, descriptions, cast and episode stills**, and
  caches them locally so browsing works with no connection.
- **Narrows by genre.** The Movies and TV shows pages filter by several
  genres at once (all of them or any); Movies can also show or hide its film
  series.
- **Names film series plainly.** TMDB's collections show without the word
  "Collection", in the language of film details where TMDB has the name in it.
- **Refuses to guess.** A match it is not confident about goes to a review queue
  with the reason, rather than silently attaching the wrong movie to your file —
  and Home tells you when something is waiting there.
- **Plays through mpv** — the same engine as the standalone player — with
  hardware decoding, HDR tone mapping, PGS subtitles and 4K remuxes. On
  Android it plays through Android's own media player (Media3) instead, which
  takes Dolby Vision and sound for a receiver straight from the system.
- **Reads from a NAS or a USB drive** as easily as from a local disk: SMB
  shares are browsed and signed in to from inside Čumahleď, and a share that is
  switched off is left alone rather than treated as an empty library.
- **Says what each file really holds.** A title's page shows the resolution,
  the Dolby Vision profile — with FEL or MEL — and HDR format, the exact sound
  format (TrueHD Atmos, DTS:X, DD+ Atmos), frame rate, bit depth and the aspect
  ratio measured from the picture itself, so a 2.39:1 film in a 16:9 file says
  2.39:1. Where it came from (UHD Blu-ray remux, WEB-DL…) is read from the
  release name ("UHD" only if the picture is 4K), and so is Auro-3D (shown
  only if the file has a PCM or lossless sound track to hold it); nothing
  else is.
- **Keeps home videos and clips apart.** A Videos folder holds what is neither
  a film nor a show, never matched, each with a picture taken from the file,
  under the Library tab (hidden for now: the Universes tab takes its place in
  the top bar, and the Library code is kept). In the TV layout, Library →
  Folders browses your drives and shares inside Čumahleď and plays any video in
  them; at a desk the same tile is **Add a folder**, which opens the system's
  folder window.
- **Universes.** A Universes tab groups films and shows into connected worlds,
  starting with Marvel (MCU, Netflix, Fox, Sony and more) with sub-tabs, a
  "what to watch first" hint on each title, and links between a title and the
  universes it belongs to. A work you do not own yet can be opened and filled
  with a poster and details; **Find movies and shows** links files you already
  have to a work. Drag a work with the mouse to another place in its group,
  also into another phase; the order is saved as you let go (a built-in
  universe is then kept as your copy). Where a universe splits a series into
  runs of seasons, the hint on the series' page is that of the run the season
  shown is in, and changes with the season.
- **Your own universes.** **Edit universe** rearranges one: drag the works,
  or pick one up with OK and move it with the arrows; hold OK or right-click
  for its menu (remove, edit, groups, split a series into runs of seasons,
  merge them back). **Edit** sets what to watch before that work: open a
  group, pick another work and mark it **Required**, **Optional** or
  **Referenced**; each kind has its own colour, here and on a title's page,
  and a marked work's tile carries a small link in the editor. Two buttons
  beside the list step between the groups: down to the next one, up to the
  heading of the group you are in and then to the ones above. A picked up work
  is lifted, framed in the accent colour and marked with arrows while the others
  step back. Add films and series from a search of your library (listed
  first) and TMDB, manage groups (**Edit group** renames, recolours, moves or
  deletes the open one) and phases, change the name and poster (in the TV
  layout OK on a text field brings up the on-screen keyboard), and **Save**
  or **Cancel**; leaving with unsaved changes asks first. **New universe**
  starts an empty one. An edited built-in universe is kept as your copy and
  can be restored to the original; your own can be deleted. A copy of a
  built-in universe shows the same logo. With unsaved
  changes still waiting for one universe, editing another asks what to do with
  them first. They are saved as files in the data folder, and moving to a new
  computer takes them along (one already there is not overwritten).
- **Your list of universes.** Hold OK on a universe to pick its tile up, move
  it with the arrows and put it down, or drag it with the mouse's left button;
  the order is kept. **Remove**, on the list (one or several) or inside a
  universe, takes universes off it after asking; films, series and what you
  have watched are not touched. **Manage universes** appears when a built-in
  one is removed or modified and offers, for each of them, to keep it as it is,
  restore the default or add the default as a copy; nothing happens without OK.
  The built-in universes are the files in the project's `universes/` folder.
- **Universes as ZIP files.** **Export** saves one universe, or several (in one
  ZIP or each in its own), into Downloads with its settings and your own
  poster; built-in logos are not included, and no file there is overwritten.
  **Import** adds the universes of a ZIP and asks about each one that is
  already there: **Replace**, **Add as copy** or **Skip**. **Reimport**, inside
  a universe, brings a ZIP's version over it (**Overwrite**), adds it beside it
  (**Add as new**) or leaves everything alone (**Cancel**). In the TV layout
  the ZIP is chosen from a list of those in Downloads, with **Other file…** for
  the system's own window.
- **Playlists.** Put films, episodes and videos in an order you choose and play
  them through; import and export `.m3u` lists on Windows and Linux. Add a whole season, or
  one episode with the + on its row.
- **Remembers where you were**, per file, and offers the next episode.
- **Keeps a safety copy** of your watch history, resume points and hand-made
  matches once a week, and puts one back from Settings if the library is ever
  damaged.
- **Skips intros, recaps and credits**, from chapter markers, by
  fingerprinting a season's audio and finding what the episodes share, or from
  two community databases if you switch them on. Where a film has a scene after its credits, Skip takes you
  straight to it.
- **Works from a sofa.** Browsing, searching (with an on-screen keyboard,
  QWERTY or the Czech QWERTZ; OK puts it away and goes to the results),
  playing, subtitles and resume all work with a D-pad, and the TV layout fills
  the screen with bigger text.
- **Speaks your language.** Subtitles in your language when the audio is in
  another, and none when it is not — set once, remembered per show when you
  change it. Forced subtitles, for the lines in yet another language, show
  even with subtitles off.
- **Gets the most out of your equipment.** Atmos and DTS:X untouched, 24p
  without judder, HDR switched on for an HDR film — for every TV and receiver
  that can, only the ones you choose, or none, so a laptop can behave one way
  at a home cinema and another at a desk. The first run asks; Home says when
  something connected can do more than you have chosen.

![The playback statistics panel, listing resolution, codec, cadence, scaling and colour information](images/stats.png)

Press `i` while watching — or choose Playback details at the end of Audio &
subtitles, or a remote's Info key — for what is actually happening: the display's real
refresh rate, the frame cadence, which scaler ran and why, and the colour
pipeline end to end. It reports rather than flatters — the cadence line above is
telling the truth about 24p on a 60 Hz panel. At the bottom, graphs of the
last five minutes: the bitrate, and on an HDR film the picture's measured
brightness against your screen's peak, with the film's own Dolby Vision or
HDR10+ scene levels where it has them.

It reads [NFO sidecar files](DESIGN.md) if you have them, from MediaElch,
tinyMediaManager or Kodi, and treats them as authoritative.
