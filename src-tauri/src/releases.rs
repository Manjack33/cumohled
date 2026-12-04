//! What is newly out and what is missing of the shows and film series the
//! library holds, and every film of one film series, worked out from what is
//! stored here. Nothing is asked of anyone.
//!
//! A show or a film series counts only while the library holds a file of it.
//! "Had" is a file, or a watched mark in `watch_history` with no file at all.
//! Only ordinary seasons count; specials are never listed. An episode or a
//! film with no date, or one dated ahead, is not listed anywhere.
//!
//! Films of a series that nobody holds are kept in `release_films`, apart from
//! `titles`, so that none of them turns up in the library. A series' page and
//! the row on a film's page list them beside the films held ([`series_films`]).
//!
//! Fetching happens in the frontend. What it should ask TMDB now is worked out
//! here too ([`release_due`]), a time limit per show, film series and film in
//! `release_checks` and `release_films`, so that the lists change every day
//! and only what is due is asked about.

use crate::artwork::path_prefix;
use crate::library::Db;
use crate::metadata::{map_title, upsert_episodes, EpisodeInput, Title, TITLE_SELECT, TMDB_MAX_AGE_SECS};
use crate::util::{now_secs, to_string_err};
use rusqlite::{named_params, params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashSet};

/// How many days before today still count as newly out: two weeks with today.
const WINDOW_BACK_DAYS: i64 = 13;

/// A film with no known home release counts as missing once its premiere is
/// this many days back.
const NO_HOME_DATE_DAYS: i64 = 365;

const DAY_SECS: i64 = 86_400;
/// How long before a show that has ended or was cancelled is asked about again.
const ENDED_SHOW_SECS: i64 = 30 * DAY_SECS;
/// A running show with no date for its next episode.
const UNDATED_SHOW_SECS: i64 = 7 * DAY_SECS;
/// A running show whose next date has passed: TMDB may not have moved it on.
const DATED_SHOW_SECS: i64 = DAY_SECS;
/// The list of a film series' parts.
const COLLECTION_SECS: i64 = 7 * DAY_SECS;
/// The home release of a recent or announced film while none is known.
const HOME_DATE_SECS: i64 = 3 * DAY_SECS;
/// Films that premiered longer ago than this, in months, are not asked for a
/// home release over and over.
const HOME_DATE_MONTHS: i64 = 18;
/// A time this far ahead of now was written while the clock ran ahead, and
/// counts as never (`db::clamp_future_times` has the same slack).
const CLOCK_SLACK_SECS: i64 = DAY_SECS;

/// The shows asked about: TMDB's, with a file of an ordinary season. `t` is
/// the title.
const HELD_SHOW: &str = "t.kind = 'series' AND t.provider = 'tmdb'
    AND EXISTS (SELECT 1 FROM media_files m
                 WHERE m.title_id = t.id AND m.missing = 0
                   AND m.parsed_season >= 1 AND m.parsed_episode IS NOT NULL)";

/// The film series of which a film has a file.
pub(crate) const HELD_COLLECTIONS: &str = "SELECT t.collection_id FROM titles t
    JOIN media_files m ON m.title_id = t.id AND m.missing = 0
    WHERE t.kind = 'movie' AND t.collection_id <> ''";

/// Every TMDB id of a film that is had: a file of it, or a watched mark,
/// matched by any id it is known by.
///
/// Worked out as one set, which refers to nothing outside itself, so SQLite
/// builds it once per statement. Asked film by film instead, it read the whole
/// watch history, and the titles under each of its rows, for every film not
/// seen: about a second on a library of a few hundred, on every visit of Home.
const HAD_FILMS: &str = "
    WITH film (title_id, film_id, imdb_id, provider, provider_id) AS (
        SELECT id, tmdb_id, imdb_id, provider, provider_id FROM titles
         WHERE kind = 'movie' AND tmdb_id IS NOT NULL
        UNION ALL
        SELECT id, provider_id, imdb_id, provider, provider_id FROM titles
         WHERE kind = 'movie' AND provider = 'tmdb'
    ),
    seen AS (SELECT * FROM watch_history WHERE kind = 'movie' AND completed = 1)
    SELECT film_id FROM film
     WHERE EXISTS (SELECT 1 FROM media_files m
                    WHERE m.title_id = film.title_id AND m.missing = 0)
    UNION SELECT tmdb_id FROM seen WHERE tmdb_id IS NOT NULL
    UNION SELECT provider_id FROM seen WHERE provider = 'tmdb'
    UNION SELECT film.film_id FROM film
            JOIN seen ON seen.imdb_id = NULLIF(film.imdb_id, '')
    UNION SELECT film.film_id FROM film
            JOIN seen ON seen.provider = film.provider
                     AND seen.provider_id = film.provider_id";

/// Whether the film of `release_films` row `f` is had ([`HAD_FILMS`]).
fn film_had() -> String {
    // Nothing in the set is null, so this is never unknown and `NOT` is safe.
    format!("f.tmdb_id IN ({HAD_FILMS})")
}

/// The local dates the rules turn on, `YYYY-MM-DD`.
struct Days {
    today: String,
    /// The first day of the window of the newly out.
    window: String,
    /// A premiere before this is long enough ago without a home date.
    long_ago: String,
}

fn days(conn: &Connection, now: i64) -> rusqlite::Result<Days> {
    conn.query_row(
        "SELECT date(?1, 'unixepoch', 'localtime'),
                date(?1, 'unixepoch', 'localtime', ?2),
                date(?1, 'unixepoch', 'localtime', ?3)",
        params![now, format!("-{WINDOW_BACK_DAYS} days"), format!("-{NO_HOME_DATE_DAYS} days")],
        |r| Ok(Days { today: r.get(0)?, window: r.get(1)?, long_ago: r.get(2)? }),
    )
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct EpisodeRef {
    pub season: i64,
    pub episode: i64,
}

#[derive(Debug, Serialize)]
pub struct ReleaseEntry {
    /// `series` or `movie`.
    pub kind: String,
    pub tmdb_id: String,
    /// A series always has one; a film only once a title row exists.
    pub title_id: Option<i64>,
    pub title: String,
    pub year: Option<i64>,
    pub poster_url: Option<String>,
    pub poster_path: Option<String>,
    /// The newest date among what the entry stands for, `YYYY-MM-DD`.
    pub date: String,
    /// A series' first and last episode of the entry; none for a film.
    pub from: Option<EpisodeRef>,
    pub to: Option<EpisodeRef>,
    /// Every episode the entry stands for, in order; held ones between `from`
    /// and `to` are not among them. Empty for a film.
    pub episodes: Vec<EpisodeRef>,
    /// A film's film series (TMDB's collection) and its name as the films held
    /// store it; none for a show.
    pub collection_id: Option<String>,
    pub collection_name: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct Releases {
    pub fresh: Vec<ReleaseEntry>,
    pub missing: Vec<ReleaseEntry>,
}

/// Episodes as (season, episode), ordinary seasons only.
type Numbers = BTreeSet<(i64, i64)>;

/// The episodes a show has a file of; one file may show a run of them.
fn in_files(conn: &Connection, title_id: i64) -> rusqlite::Result<Numbers> {
    let mut stmt = conn.prepare_cached(
        "SELECT parsed_season, parsed_episode, COALESCE(parsed_episode_last, parsed_episode)
           FROM media_files
          WHERE title_id = ?1 AND missing = 0
            AND parsed_season >= 1 AND parsed_episode IS NOT NULL",
    )?;
    let rows = stmt.query_map([title_id], |r| {
        Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?))
    })?;
    let mut found = Numbers::new();
    for row in rows {
        let (season, first, last) = row?;
        found.extend((first..=last.max(first)).map(|episode| (season, episode)));
    }
    Ok(found)
}

/// The episodes of a show marked watched, matched as the detail page does
/// (`metadata::episodes_for`).
fn marked(conn: &Connection, title_id: i64) -> rusqlite::Result<Numbers> {
    let mut stmt = conn.prepare_cached(
        "SELECT h.season, h.episode FROM watch_history h JOIN titles t ON t.id = ?1
          WHERE h.kind = 'series' AND h.completed = 1
            AND h.season >= 1 AND h.episode IS NOT NULL
            AND (h.imdb_id = NULLIF(t.imdb_id, '')
              OR h.tmdb_id = NULLIF(t.tmdb_id, '')
              OR (h.provider = t.provider AND h.provider_id = t.provider_id))",
    )?;
    let rows = stmt.query_map([title_id], |r| Ok((r.get(0)?, r.get(1)?)))?;
    rows.collect()
}

/// A show's episodes that are out, with their dates, in order.
fn aired(conn: &Connection, title_id: i64, today: &str) -> rusqlite::Result<Vec<((i64, i64), String)>> {
    let mut stmt = conn.prepare_cached(
        "SELECT season, episode, air_date FROM episodes
          WHERE title_id = ?1 AND season >= 1 AND air_date <> '' AND air_date <= ?2
          ORDER BY season, episode",
    )?;
    let rows = stmt.query_map(params![title_id, today], |r| {
        Ok(((r.get(0)?, r.get(1)?), r.get(2)?))
    })?;
    rows.collect()
}

/// One entry standing for these episodes of a show, given in order; none for
/// no episodes.
fn series_entry(
    conn: &Connection,
    art: &str,
    title_id: i64,
    episodes: &[&((i64, i64), String)],
) -> rusqlite::Result<Option<ReleaseEntry>> {
    let (Some(first), Some(last)) = (episodes.first(), episodes.last()) else {
        return Ok(None);
    };
    let Some(date) = episodes.iter().map(|e| &e.1).max() else {
        return Ok(None);
    };
    let at = |e: &((i64, i64), String)| EpisodeRef { season: e.0 .0, episode: e.0 .1 };
    let title = conn.query_row(
        &format!("{TITLE_SELECT} WHERE t.id = :id"),
        named_params! { ":art": art, ":id": title_id },
        map_title,
    )?;
    Ok(Some(ReleaseEntry {
        kind: "series".into(),
        tmdb_id: title.provider_id,
        title_id: Some(title_id),
        title: title.title,
        year: title.year,
        poster_url: title.poster_url,
        poster_path: title.poster_path,
        date: date.clone(),
        from: Some(at(first)),
        to: Some(at(last)),
        episodes: episodes.iter().map(|e| at(e)).collect(),
        collection_id: None,
        collection_name: None,
    }))
}

/// Add every held show's new and missing episodes.
fn shows(conn: &Connection, art: &str, days: &Days, out: &mut Releases) -> rusqlite::Result<()> {
    let ids = conn
        .prepare(&format!("SELECT t.id FROM titles t WHERE {HELD_SHOW}"))?
        .query_map([], |r| r.get(0))?
        .collect::<rusqlite::Result<Vec<i64>>>()?;
    for id in ids {
        let files = in_files(conn, id)?;
        let mut had = marked(conn, id)?;
        had.extend(&files);
        let (Some(&first_file), Some(&last_had)) = (files.first(), had.last()) else {
            continue;
        };
        let aired = aired(conn, id, &days.today)?;
        let wanted = aired.iter().filter(|(number, _)| !had.contains(number));
        // New: out within the window, after something there is a file of.
        // Missing: out before it, after the last had; earlier gaps are left.
        let (new, old): (Vec<_>, Vec<_>) = wanted.partition(|(_, date)| *date >= days.window);
        let new: Vec<_> = new.into_iter().filter(|(number, _)| *number > first_file).collect();
        let old: Vec<_> = old.into_iter().filter(|(number, _)| *number > last_had).collect();
        out.fresh.extend(series_entry(conn, art, id, &new)?);
        out.missing.extend(series_entry(conn, art, id, &old)?);
    }
    Ok(())
}

/// A film of a held film series that is not had, as stored.
struct Film {
    tmdb_id: String,
    collection_id: String,
    title: String,
    release_date: Option<String>,
    poster_url: Option<String>,
    home_date: Option<String>,
}

/// A film series' stored name: that of the earliest film held that has one, as
/// the Films page takes it (filmShelf.ts).
fn series_name(conn: &Connection, collection_id: &str) -> rusqlite::Result<Option<String>> {
    conn.prepare_cached(
        "SELECT t.collection_name FROM titles t
          WHERE t.kind = 'movie' AND t.collection_id = ?1 AND t.collection_name <> ''
            AND EXISTS (SELECT 1 FROM media_files m WHERE m.title_id = t.id AND m.missing = 0)
          ORDER BY t.year IS NULL, t.year, t.title
          LIMIT 1",
    )?
    .query_row([collection_id], |r| r.get(0))
    .optional()
}

/// The entry for a film, named by its title row once it has one.
fn film_entry(conn: &Connection, art: &str, film: Film, date: String) -> rusqlite::Result<ReleaseEntry> {
    let year = film.release_date.as_deref().and_then(|d| d.get(..4)?.parse().ok());
    let row: Option<i64> = conn
        .prepare_cached(
            "SELECT t.id FROM titles t
              WHERE t.kind = 'movie' AND (t.tmdb_id = ?1 OR (t.provider = 'tmdb' AND t.provider_id = ?1))
              ORDER BY t.provider = 'tmdb' AND t.provider_id = ?1 DESC, t.id LIMIT 1",
        )?
        .query_row([&film.tmdb_id], |r| r.get(0))
        .optional()?;
    let collection_name = series_name(conn, &film.collection_id)?;
    let mut entry = ReleaseEntry {
        kind: "movie".into(),
        tmdb_id: film.tmdb_id,
        title_id: row,
        title: film.title,
        year,
        poster_url: film.poster_url,
        poster_path: None,
        date,
        from: None,
        to: None,
        episodes: Vec::new(),
        collection_id: Some(film.collection_id),
        collection_name,
    };
    if let Some(id) = row {
        let title = conn.query_row(
            &format!("{TITLE_SELECT} WHERE t.id = :id"),
            named_params! { ":art": art, ":id": id },
            map_title,
        )?;
        entry.title = title.title;
        entry.year = title.year.or(entry.year);
        entry.poster_path = title.poster_path;
        if title.poster_url.as_deref().is_some_and(|url| !url.is_empty()) {
            entry.poster_url = title.poster_url;
        }
    }
    if entry.poster_path.is_none() {
        if let Some(url) = &entry.poster_url {
            entry.poster_path = cached_picture(conn, art, url)?;
        }
    }
    Ok(entry)
}

/// The copy on disk of a picture, if there is one.
fn cached_picture(conn: &Connection, art: &str, url: &str) -> rusqlite::Result<Option<String>> {
    conn.prepare_cached("SELECT ?1 || local_path FROM artwork_cache WHERE url = ?2 AND local_path <> ''")?
        .query_row(params![art, url], |r| r.get(0))
        .optional()
}

/// Add the new and missing films of the held film series.
fn films(conn: &Connection, art: &str, days: &Days, out: &mut Releases) -> rusqlite::Result<()> {
    let found = conn
        .prepare(&format!(
            "SELECT f.tmdb_id, f.title, NULLIF(f.release_date, ''), NULLIF(f.poster_url, ''),
                    NULLIF(f.home_date, ''), f.collection_id
               FROM release_films f
              WHERE f.collection_id IN ({HELD_COLLECTIONS}) AND NOT {}",
            film_had()
        ))?
        .query_map([], |r| {
            Ok(Film {
                tmdb_id: r.get(0)?,
                title: r.get(1)?,
                release_date: r.get(2)?,
                poster_url: r.get(3)?,
                home_date: r.get(4)?,
                collection_id: r.get(5)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for film in found {
        // The home release decides; without one, only a premiere long ago.
        let (date, fresh) = match (&film.home_date, &film.release_date) {
            (Some(home), _) if *home <= days.today => (home.clone(), *home >= days.window),
            (None, Some(premiere)) if *premiere < days.long_ago => (premiere.clone(), false),
            _ => continue,
        };
        let entry = film_entry(conn, art, film, date)?;
        if fresh {
            out.fresh.push(entry);
        } else {
            out.missing.push(entry);
        }
    }
    Ok(())
}

/// Both lists as of `now`, each newest first. `art` is the artwork prefix.
pub(crate) fn lists(conn: &Connection, art: &str, now: i64) -> rusqlite::Result<Releases> {
    let days = days(conn, now)?;
    let mut out = Releases { fresh: Vec::new(), missing: Vec::new() };
    shows(conn, art, &days, &mut out)?;
    films(conn, art, &days, &mut out)?;
    for list in [&mut out.fresh, &mut out.missing] {
        list.sort_by(|a, b| {
            b.date
                .cmp(&a.date)
                .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
                .then_with(|| a.tmdb_id.cmp(&b.tmdb_id))
        });
    }
    Ok(out)
}

/// The newly released and the missing, for Home and Settings.
#[tauri::command]
pub fn release_lists(app: tauri::AppHandle, db: tauri::State<Db>) -> Result<Releases, String> {
    let art = path_prefix(&app)?;
    let conn = db.0.lock().map_err(to_string_err)?;
    lists(&conn, &art, now_secs()).map_err(to_string_err)
}

/// A film of a series that the library holds no file of.
#[derive(Serialize)]
pub struct OtherFilm {
    pub tmdb_id: String,
    /// Once a title row exists: its page was opened, or it was marked watched.
    pub title_id: Option<i64>,
    pub title: String,
    pub year: Option<i64>,
    pub poster_url: Option<String>,
    pub poster_path: Option<String>,
    pub watched: bool,
    /// Announced or not out yet: dated ahead, or not dated at all.
    pub upcoming: bool,
    pub collection_id: String,
    /// The series' name as the title rows here store it.
    pub collection_name: Option<String>,
}

/// One film of a series: `{"held": …}` or `{"other": …}`.
#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SeriesFilm {
    Held(Box<Title>),
    Other(OtherFilm),
}

/// What of a film's title row says which film it is.
struct Row {
    id: i64,
    collection_id: String,
    provider: String,
    provider_id: String,
    tmdb_id: Option<String>,
    imdb_id: Option<String>,
    collection_name: Option<String>,
    held: bool,
}

impl Row {
    /// The row's own id, where it is TMDB's number.
    fn own_number(&self) -> Option<&str> {
        (self.provider == "tmdb").then_some(self.provider_id.as_str())
    }

    /// Whether TMDB's `number` is one this row is known by.
    fn numbered(&self, number: &str) -> bool {
        self.tmdb_id.as_deref() == Some(number) || self.own_number() == Some(number)
    }
}

fn film_rows(conn: &Connection) -> rusqlite::Result<Vec<Row>> {
    let mut stmt = conn.prepare_cached(
        "SELECT t.id, COALESCE(t.collection_id, ''), t.provider, t.provider_id,
                NULLIF(t.tmdb_id, ''), NULLIF(t.imdb_id, ''), NULLIF(t.collection_name, ''),
                EXISTS (SELECT 1 FROM media_files m WHERE m.title_id = t.id AND m.missing = 0)
           FROM titles t WHERE t.kind = 'movie' ORDER BY t.id",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Row {
            id: r.get(0)?,
            collection_id: r.get(1)?,
            provider: r.get(2)?,
            provider_id: r.get(3)?,
            tmdb_id: r.get(4)?,
            imdb_id: r.get(5)?,
            collection_name: r.get(6)?,
            held: r.get(7)?,
        })
    })?;
    rows.collect()
}

/// A watched mark of a film (`watch_history`), by what it names the film.
struct Mark {
    provider: String,
    provider_id: String,
    tmdb_id: Option<String>,
    imdb_id: Option<String>,
}

impl Mark {
    /// Whether it is of the film TMDB numbers `number`, whose title rows are
    /// `rows`: by any id it is known by, as [`HAD_FILMS`] matches.
    fn of(&self, number: &str, rows: &[&Row]) -> bool {
        self.tmdb_id.as_deref() == Some(number)
            || (self.provider == "tmdb" && self.provider_id == number)
            || rows.iter().any(|r| {
                (self.imdb_id.is_some() && self.imdb_id == r.imdb_id)
                    || (self.provider == r.provider && self.provider_id == r.provider_id)
            })
    }
}

/// Every film marked watched. Read whole, once: [`HAD_FILMS`] works out every
/// film of the library too, some ten times slower, for a page that asks about
/// one series.
fn film_marks(conn: &Connection) -> rusqlite::Result<Vec<Mark>> {
    let mut stmt = conn.prepare_cached(
        "SELECT COALESCE(provider, ''), COALESCE(provider_id, ''), tmdb_id, NULLIF(imdb_id, '')
           FROM watch_history WHERE kind = 'movie' AND completed = 1",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Mark { provider: r.get(0)?, provider_id: r.get(1)?, tmdb_id: r.get(2)?, imdb_id: r.get(3)? })
    })?;
    rows.collect()
}

fn full_title(conn: &Connection, art: &str, id: i64) -> rusqlite::Result<Title> {
    conn.prepare_cached(&format!("{TITLE_SELECT} WHERE t.id = :id"))?
        .query_row(named_params! { ":art": art, ":id": id }, map_title)
}

/// A film listed, with what it is ordered by: its date (or only its year), none
/// for one without either.
type Dated = (Option<String>, String, SeriesFilm);

/// Every film of a film series, in release order, those without a date last:
/// the parts stored for it and the films held that TMDB puts in it, each film
/// once, held where any row it is known by has a file. `current` is the film
/// whose page asks, listed even where neither names it. With no parts stored,
/// the films held.
pub(crate) fn series_films(
    conn: &Connection,
    art: &str,
    collection_id: &str,
    current: Option<i64>,
    now: i64,
) -> rusqlite::Result<Vec<SeriesFilm>> {
    let today = days(conn, now)?.today;
    let rows = film_rows(conn)?;
    let parts = conn
        .prepare_cached(
            "SELECT tmdb_id, title, NULLIF(release_date, ''), NULLIF(poster_url, '')
               FROM release_films WHERE collection_id = ?1 ORDER BY tmdb_id",
        )?
        .query_map([collection_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?,
                r.get::<_, Option<String>>(3)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let marks = if parts.is_empty() { Vec::new() } else { film_marks(conn)? };
    // The series' name: a film held says it first, as the Films page takes it.
    let name = match series_name(conn, collection_id)? {
        Some(name) => Some(name),
        None => rows
            .iter()
            .filter(|r| r.collection_id == collection_id)
            .find_map(|r| r.collection_name.clone()),
    };

    let mut listed: Vec<Dated> = Vec::new();
    // Rows already standing for a film listed.
    let mut used: HashSet<i64> = HashSet::new();
    for (number, title, release_date, poster_url) in parts {
        let numbered: Vec<&Row> = rows.iter().filter(|r| r.numbered(&number)).collect();
        // The same film under another provider is known by its IMDb number.
        let imdb: HashSet<&str> = numbered.iter().filter_map(|r| r.imdb_id.as_deref()).collect();
        let same: Vec<&Row> = rows
            .iter()
            .filter(|r| r.numbered(&number) || r.imdb_id.as_deref().is_some_and(|i| imdb.contains(i)))
            .collect();
        used.extend(same.iter().map(|r| r.id));
        let held = same.iter().filter(|r| r.held).min_by_key(|r| {
            (Some(r.id) != current, r.collection_id != collection_id, r.id)
        });
        if let Some(row) = held {
            let film = full_title(conn, art, row.id)?;
            let date = release_date.or_else(|| film.year.map(|y| y.to_string()));
            listed.push((date, film.title.clone(), SeriesFilm::Held(Box::new(film))));
            continue;
        }
        let row = numbered.iter().min_by_key(|r| {
            (Some(r.id) != current, r.own_number() != Some(number.as_str()), r.id)
        });
        let mut film = OtherFilm {
            watched: marks.iter().any(|m| m.of(&number, &numbered)),
            upcoming: release_date.as_deref().is_none_or(|d| d > today.as_str()),
            year: release_date.as_deref().and_then(|d| d.get(..4)?.parse().ok()),
            tmdb_id: number,
            title_id: None,
            title,
            poster_url,
            poster_path: None,
            collection_id: collection_id.to_string(),
            collection_name: name.clone(),
        };
        if let Some(row) = row {
            named_by_row(conn, art, row.id, &mut film)?;
        }
        if film.poster_path.is_none() {
            if let Some(url) = &film.poster_url {
                film.poster_path = cached_picture(conn, art, url)?;
            }
        }
        listed.push((release_date, film.title.clone(), SeriesFilm::Other(film)));
    }
    // Films held that the parts do not name (or none are stored), and the film
    // asking, file or none.
    for row in rows.iter().filter(|r| r.collection_id == collection_id && !used.contains(&r.id)) {
        if row.held {
            let film = full_title(conn, art, row.id)?;
            let date = film.year.map(|y| y.to_string());
            listed.push((date, film.title.clone(), SeriesFilm::Held(Box::new(film))));
        } else if Some(row.id) == current {
            let Some(number) = row.tmdb_id.as_deref().or(row.own_number()).map(str::to_string) else {
                continue;
            };
            let mut film = OtherFilm {
                tmdb_id: number,
                title_id: None,
                title: String::new(),
                year: None,
                poster_url: None,
                poster_path: None,
                watched: crate::work_watched::film_watched(conn, row.id)?,
                upcoming: false,
                collection_id: collection_id.to_string(),
                collection_name: name.clone(),
            };
            named_by_row(conn, art, row.id, &mut film)?;
            let date = film.year.map(|y| y.to_string());
            listed.push((date, film.title.clone(), SeriesFilm::Other(film)));
        }
    }
    listed.sort_by(|a, b| {
        (a.0.is_none(), &a.0, a.1.to_lowercase()).cmp(&(b.0.is_none(), &b.0, b.1.to_lowercase()))
    });
    Ok(listed.into_iter().map(|(_, _, film)| film).collect())
}

/// A film not held that has a title row is named and pictured by it.
fn named_by_row(conn: &Connection, art: &str, id: i64, film: &mut OtherFilm) -> rusqlite::Result<()> {
    let title = full_title(conn, art, id)?;
    film.title_id = Some(id);
    film.title = title.title;
    film.year = title.year.or(film.year);
    film.poster_path = title.poster_path;
    if title.poster_url.as_deref().is_some_and(|url| !url.is_empty()) {
        film.poster_url = title.poster_url;
    }
    Ok(())
}

#[derive(Serialize)]
pub struct FilmSeriesList {
    pub films: Vec<SeriesFilm>,
    /// Whether the series' parts are stored: only then is the list the whole of it.
    pub complete: bool,
}

fn film_series_list(
    conn: &Connection,
    art: &str,
    collection_id: &str,
    now: i64,
) -> rusqlite::Result<FilmSeriesList> {
    let complete = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM release_films WHERE collection_id = ?1)",
        [collection_id],
        |r| r.get(0),
    )?;
    Ok(FilmSeriesList { films: series_films(conn, art, collection_id, None, now)?, complete })
}

/// Whether a film series' list of parts is to be asked for as a page showing it
/// opens: never stored, over its time limit, or in another language. The scan
/// and the daily check see to the series held; this also covers one added
/// since, and the series of a film not held.
fn parts_due(conn: &Connection, collection_id: &str, language: &str, now: i64) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT NOT EXISTS (SELECT 1 FROM release_checks
                             WHERE key = 'collection:' || ?1 AND language = ?2
                               AND checked_at > ?3 AND checked_at <= ?4)",
        params![collection_id, language, now - COLLECTION_SECS, now + CLOCK_SLACK_SECS],
        |r| r.get(0),
    )
}

/// The film series whose stored list has two films or more, held or not, out
/// or announced: Films gives those a tile though one film of them is held.
fn several_films(conn: &Connection) -> rusqlite::Result<Vec<String>> {
    conn.prepare("SELECT collection_id FROM release_films GROUP BY collection_id HAVING COUNT(*) >= 2")?
        .query_map([], |r| r.get(0))?
        .collect()
}

#[tauri::command]
pub fn several_film_series(db: tauri::State<Db>) -> Result<Vec<String>, String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    several_films(&conn).map_err(to_string_err)
}

/// A film series' page: every film of it, from what is stored.
#[tauri::command]
pub fn film_series(
    app: tauri::AppHandle,
    db: tauri::State<Db>,
    collection_id: String,
) -> Result<FilmSeriesList, String> {
    let art = path_prefix(&app)?;
    let conn = db.0.lock().map_err(to_string_err)?;
    film_series_list(&conn, &art, &collection_id, now_secs()).map_err(to_string_err)
}

#[tauri::command]
pub fn collection_parts_due(
    db: tauri::State<Db>,
    collection_id: String,
    language: String,
) -> Result<bool, String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    parts_due(&conn, &collection_id, &language, now_secs()).map_err(to_string_err)
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct KnownEpisode {
    pub season: i64,
    pub episode: i64,
    pub air_date: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ShowDue {
    pub title_id: i64,
    pub tmdb_id: String,
    /// The language the show's stored episodes are in.
    pub language: String,
    /// The episodes of the highest stored ordinary season.
    pub known: Vec<KnownEpisode>,
    /// The local day TMDB was last asked about the show, `YYYY-MM-DD`: the last
    /// check, or the title's own fetch before the first one. An episode aired
    /// since has its name and still read again.
    pub last_asked_on: String,
}

#[derive(Debug, Serialize)]
pub struct Due {
    pub shows: Vec<ShowDue>,
    /// Collection ids.
    pub collections: Vec<String>,
    /// TMDB film ids whose home release is to be asked.
    pub films: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct PartInput {
    pub tmdb_id: String,
    pub title: String,
    pub release_date: Option<String>,
    pub poster_url: Option<String>,
}

/// What TMDB says of a show beside its episodes.
struct ShowState<'a> {
    status: &'a str,
    next_air_date: &'a str,
    next_air_season: Option<i64>,
    next_air_episode: Option<i64>,
}

/// Drop what TMDB's terms no longer let be kept and nothing would fetch again:
/// films of a series no longer held, and the home release of a film no longer
/// asked about. Everything else is refreshed before it gets that old.
fn expire(conn: &Connection, now: i64) -> rusqlite::Result<()> {
    let cutoff = now - TMDB_MAX_AGE_SECS;
    conn.execute(
        &format!(
            "DELETE FROM release_films
              WHERE fetched_at < ?1 AND collection_id NOT IN ({HELD_COLLECTIONS})"
        ),
        [cutoff],
    )?;
    conn.execute(
        &format!(
            "UPDATE release_films AS f SET home_date = NULL, home_checked_at = NULL
              WHERE f.home_checked_at < ?1
                AND (f.collection_id NOT IN ({HELD_COLLECTIONS}) OR {})",
            film_had()
        ),
        [cutoff],
    )?;
    Ok(())
}

fn shows_due(conn: &Connection, force: bool, now: i64) -> rusqlite::Result<Vec<ShowDue>> {
    let today = days(conn, now)?.today;
    let mut shows = conn
        .prepare(&format!(
            "SELECT t.id, t.provider_id, COALESCE(NULLIF(t.details_language, ''), 'en'),
                    date(CASE WHEN c.checked_at <= :ahead THEN c.checked_at ELSE t.fetched_at END,
                         'unixepoch', 'localtime')
               FROM titles t
               LEFT JOIN release_checks c ON c.key = 'tv:' || t.provider_id
              WHERE {HELD_SHOW}
                AND (:force OR c.checked_at IS NULL OR c.checked_at > :ahead
                     OR CASE
                          WHEN t.show_status IN ('Ended', 'Canceled') THEN c.checked_at <= :ended
                          WHEN t.next_air_date <> ''
                            THEN t.next_air_date < :today AND c.checked_at <= :dated
                          ELSE c.checked_at <= :undated
                        END)
              ORDER BY c.checked_at, t.id"
        ))?
        .query_map(
            named_params! {
                ":force": force,
                ":today": today,
                ":ahead": now + CLOCK_SLACK_SECS,
                ":ended": now - ENDED_SHOW_SECS,
                ":dated": now - DATED_SHOW_SECS,
                ":undated": now - UNDATED_SHOW_SECS,
            },
            |r| {
                Ok(ShowDue {
                    title_id: r.get(0)?,
                    tmdb_id: r.get(1)?,
                    language: r.get(2)?,
                    known: Vec::new(),
                    last_asked_on: r.get(3)?,
                })
            },
        )?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut last_season = conn.prepare(
        "SELECT season, episode, NULLIF(air_date, '') FROM episodes
          WHERE title_id = ?1
            AND season = (SELECT MAX(season) FROM episodes WHERE title_id = ?1 AND season >= 1)
          ORDER BY episode",
    )?;
    for show in &mut shows {
        show.known = last_season
            .query_map([show.title_id], |r| {
                Ok(KnownEpisode { season: r.get(0)?, episode: r.get(1)?, air_date: r.get(2)? })
            })?
            .collect::<rusqlite::Result<_>>()?;
    }
    Ok(shows)
}

fn collections_due(
    conn: &Connection,
    language: &str,
    force: bool,
    now: i64,
) -> rusqlite::Result<Vec<String>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT DISTINCT held.collection_id FROM ({HELD_COLLECTIONS}) held
           LEFT JOIN release_checks c ON c.key = 'collection:' || held.collection_id
          WHERE :force OR c.checked_at IS NULL OR c.checked_at > :ahead
             OR c.checked_at <= :old OR c.language <> :language
          ORDER BY held.collection_id"
    ))?;
    let rows = stmt.query_map(
        named_params! {
            ":force": force,
            ":language": language,
            ":ahead": now + CLOCK_SLACK_SECS,
            ":old": now - COLLECTION_SECS,
        },
        |r| r.get(0),
    )?;
    rows.collect()
}

/// The films, among those stored for the held film series and not had, whose
/// home release is to be asked.
fn films_due(conn: &Connection, force: bool, now: i64) -> rusqlite::Result<Vec<String>> {
    let today = days(conn, now)?.today;
    let mut stmt = conn.prepare(&format!(
        "SELECT f.tmdb_id FROM release_films f
          WHERE f.collection_id IN ({HELD_COLLECTIONS}) AND NOT {}
            AND ((f.home_date IS NULL
                  AND (:force
                    OR ((f.release_date IS NULL OR f.release_date > date(:today, :recent))
                        AND (f.home_checked_at IS NULL OR f.home_checked_at <= :again))))
                 OR f.home_checked_at < :expired
                 OR f.home_checked_at > :ahead)
          ORDER BY f.tmdb_id",
        film_had()
    ))?;
    let rows = stmt.query_map(
        named_params! {
            ":force": force,
            ":today": today,
            ":recent": format!("-{HOME_DATE_MONTHS} months"),
            ":again": now - HOME_DATE_SECS,
            ":expired": now - TMDB_MAX_AGE_SECS,
            ":ahead": now + CLOCK_SLACK_SECS,
        },
        |r| r.get(0),
    )?;
    rows.collect()
}

fn due(conn: &Connection, language: &str, force: bool, now: i64) -> rusqlite::Result<Due> {
    expire(conn, now)?;
    Ok(Due {
        shows: shows_due(conn, force, now)?,
        collections: collections_due(conn, language, force, now)?,
        films: films_due(conn, force, now)?,
    })
}

fn checked(conn: &Connection, key: &str, language: &str, now: i64) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO release_checks (key, checked_at, language) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET checked_at = excluded.checked_at,
                                        language = excluded.language",
        params![key, now, language],
    )?;
    Ok(())
}

/// Store what a show check found. The title's own age (`fetched_at`) stays: this
/// is not the whole of it fetched again. Nothing is stored if the row is no
/// longer that show.
fn store_show_check(
    conn: &Connection,
    title_id: i64,
    tmdb_id: &str,
    state: &ShowState,
    episodes: &[EpisodeInput],
    now: i64,
) -> rusqlite::Result<()> {
    let tx = conn.unchecked_transaction()?;
    let same = tx.execute(
        "UPDATE titles SET show_status = ?3, next_air_date = ?4, next_air_season = ?5,
                           next_air_episode = ?6
          WHERE id = ?1 AND kind = 'series' AND provider = 'tmdb' AND provider_id = ?2",
        params![
            title_id,
            tmdb_id,
            state.status,
            state.next_air_date,
            state.next_air_season,
            state.next_air_episode
        ],
    )?;
    if same == 0 {
        return Ok(());
    }
    upsert_episodes(&tx, title_id, episodes)?;
    // Episodes are in the title's own language, so none is noted here.
    checked(&tx, &format!("tv:{tmdb_id}"), "en", now)?;
    tx.commit()
}

/// Store a film series' parts as they are now: home releases already asked are
/// kept, parts no longer in it go.
fn store_collection_parts(
    conn: &Connection,
    collection_id: &str,
    language: &str,
    parts: &[PartInput],
    now: i64,
) -> rusqlite::Result<()> {
    let tx = conn.unchecked_transaction()?;
    {
        let mut upsert = tx.prepare(
            "INSERT INTO release_films
                (tmdb_id, collection_id, title, release_date, poster_url, fetched_at)
             VALUES (?1, ?2, ?3, NULLIF(?4, ''), NULLIF(?5, ''), ?6)
             ON CONFLICT(tmdb_id) DO UPDATE SET
                collection_id = excluded.collection_id, title = excluded.title,
                release_date = excluded.release_date, poster_url = excluded.poster_url,
                fetched_at = excluded.fetched_at",
        )?;
        for part in parts {
            upsert.execute(params![
                part.tmdb_id,
                collection_id,
                part.title,
                part.release_date,
                part.poster_url,
                now
            ])?;
        }
        let stored = tx
            .prepare("SELECT tmdb_id FROM release_films WHERE collection_id = ?1")?
            .query_map([collection_id], |r| r.get(0))?
            .collect::<rusqlite::Result<Vec<String>>>()?;
        let mut delete = tx.prepare("DELETE FROM release_films WHERE tmdb_id = ?1")?;
        for id in stored.iter().filter(|id| !parts.iter().any(|p| p.tmdb_id == **id)) {
            delete.execute([id])?;
        }
    }
    checked(&tx, &format!("collection:{collection_id}"), language, now)?;
    tx.commit()
}

fn store_home_date(
    conn: &Connection,
    tmdb_id: &str,
    home_date: Option<&str>,
    now: i64,
) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE release_films SET home_date = NULLIF(?2, ''), home_checked_at = ?3
          WHERE tmdb_id = ?1",
        params![tmdb_id, home_date, now],
    )?;
    Ok(())
}

/// What to ask TMDB now. `language` is the one chosen for details; `force`
/// asks about everything, whatever its time limit.
#[tauri::command]
pub fn release_due(db: tauri::State<Db>, language: String, force: bool) -> Result<Due, String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    due(&conn, &language, force, now_secs()).map_err(to_string_err)
}

/// A show as TMDB has it now, with the episodes that were fetched (none if it
/// gained none).
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn save_show_check(
    db: tauri::State<Db>,
    title_id: i64,
    tmdb_id: String,
    status: String,
    next_air_date: String,
    next_air_season: Option<i64>,
    next_air_episode: Option<i64>,
    episodes: Vec<EpisodeInput>,
) -> Result<(), String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    let state = ShowState {
        status: &status,
        next_air_date: &next_air_date,
        next_air_season,
        next_air_episode,
    };
    store_show_check(&conn, title_id, &tmdb_id, &state, &episodes, now_secs()).map_err(to_string_err)
}

#[tauri::command]
pub fn save_collection_parts(
    db: tauri::State<Db>,
    collection_id: String,
    language: String,
    parts: Vec<PartInput>,
) -> Result<(), String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    store_collection_parts(&conn, &collection_id, &language, &parts, now_secs())
        .map_err(to_string_err)
}

/// A film's first release to watch at home, or none known yet.
#[tauri::command]
pub fn save_film_home_date(
    db: tauri::State<Db>,
    tmdb_id: String,
    home_date: Option<String>,
) -> Result<(), String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    store_home_date(&conn, &tmdb_id, home_date.as_deref(), now_secs()).map_err(to_string_err)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::params;

    /// 2026-12-03, midday UTC.
    const NOW: i64 = 1_796_299_200;
    const SHOW: i64 = 1;

    /// One show and one film of a collection (`9`), neither with a file yet.
    fn library() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrate(&conn).unwrap();
        conn.execute_batch(
            "INSERT INTO library_roots (id, path, kind, added_at) VALUES (1, '/media', 'tv', 0);
             INSERT INTO titles (id, kind, provider, provider_id, imdb_id, tmdb_id, title, year,
                                 poster_url, fetched_at, collection_id)
                  VALUES (1, 'series', 'tmdb', '200', 'tt0000200', '200', 'Example Show', 2020,
                          'https://image.tmdb.org/t/p/original/show.jpg', 0, NULL),
                         (2, 'movie', 'tmdb', '100', 'tt0000100', '100', 'Part One', 2020,
                          NULL, 0, '9');",
        )
        .unwrap();
        conn
    }

    /// The local date `offset` days from `NOW`.
    fn day(conn: &Connection, offset: i64) -> String {
        conn.query_row(
            "SELECT date(?1, 'unixepoch', 'localtime', ?2)",
            params![NOW, format!("{offset} days")],
            |r| r.get(0),
        )
        .unwrap()
    }

    fn episode(conn: &Connection, season: i64, episode: i64, air_date: Option<&str>) {
        conn.execute(
            "INSERT INTO episodes (title_id, season, episode, air_date) VALUES (?1, ?2, ?3, ?4)",
            params![SHOW, season, episode, air_date],
        )
        .unwrap();
    }

    fn aired(conn: &Connection, season: i64, number: i64, offset: i64) {
        let date = day(conn, offset);
        episode(conn, season, number, Some(&date));
    }

    /// A file of `title`, showing `(season, first, last)` if it is a show's.
    fn file(conn: &Connection, title: i64, shows: Option<(i64, i64, i64)>) {
        conn.execute(
            "INSERT INTO media_files (root_id, path, parent_dir, file_name, extension, size_bytes,
                                      modified_at, first_seen_at, last_seen_at, title_id,
                                      parsed_season, parsed_episode, parsed_episode_last)
             VALUES (1, '/media/' || (SELECT COUNT(*) FROM media_files), '/media', 'file', 'mkv',
                     1, 0, 0, 0, ?1, ?2, ?3, ?4)",
            params![title, shows.map(|s| s.0), shows.map(|s| s.1), shows.map(|s| s.2)],
        )
        .unwrap();
    }

    fn held(conn: &Connection, season: i64, episode: i64) {
        file(conn, SHOW, Some((season, episode, episode)));
    }

    /// A film of collection 9 known only to the release check.
    fn part(conn: &Connection, tmdb_id: &str, released: Option<i64>, home: Option<i64>) {
        let released = released.map(|o| day(conn, o));
        let home = home.map(|o| day(conn, o));
        conn.execute(
            "INSERT INTO release_films (tmdb_id, collection_id, title, release_date, poster_url,
                                        home_date, fetched_at)
             VALUES (?1, '9', 'Part ' || ?1, ?2, 'https://image.tmdb.org/t/p/original/p.jpg', ?3, ?4)",
            params![tmdb_id, released, home, NOW],
        )
        .unwrap();
    }

    fn watched(conn: &Connection, kind: &str, tmdb_id: &str, number: Option<(i64, i64)>) {
        conn.execute(
            "INSERT INTO watch_history (kind, provider, provider_id, tmdb_id, season, episode,
                                        label, position_secs, completed, updated_at)
             VALUES (?1, 'tmdb', ?2, ?2, ?3, ?4, 'x', 0, 1, 0)",
            params![kind, tmdb_id, number.map(|n| n.0), number.map(|n| n.1)],
        )
        .unwrap();
    }

    fn both(conn: &Connection) -> Releases {
        lists(conn, "/data/", NOW).unwrap()
    }

    /// An entry as `S1E2-S1E3`, or its TMDB id for a film.
    fn said(entries: &[ReleaseEntry]) -> Vec<String> {
        entries
            .iter()
            .map(|e| match (e.from, e.to) {
                (Some(a), Some(b)) => {
                    format!("S{}E{}-S{}E{}", a.season, a.episode, b.season, b.episode)
                }
                _ => e.tmdb_id.clone(),
            })
            .collect()
    }

    const NONE: [&str; 0] = [];

    #[test]
    fn a_new_episode_after_one_held_is_fresh() {
        let conn = library();
        aired(&conn, 1, 1, -100);
        aired(&conn, 1, 2, 0);
        held(&conn, 1, 1);
        let found = both(&conn);
        assert_eq!(said(&found.fresh), ["S1E2-S1E2"]);
        assert_eq!(said(&found.missing), NONE);
        let entry = &found.fresh[0];
        assert_eq!(
            (entry.kind.as_str(), entry.tmdb_id.as_str(), entry.title_id, entry.year),
            ("series", "200", Some(SHOW), Some(2020))
        );
        assert_eq!(entry.title, "Example Show");
        assert_eq!(entry.date, day(&conn, 0));
        assert_eq!(entry.poster_url.as_deref(), Some("https://image.tmdb.org/t/p/original/show.jpg"));
        assert_eq!(entry.poster_path, None);
    }

    #[test]
    fn a_show_entry_lists_the_episodes_it_stands_for() {
        let conn = library();
        aired(&conn, 1, 1, -100);
        aired(&conn, 1, 2, -5);
        aired(&conn, 1, 3, -4);
        aired(&conn, 1, 4, -3);
        held(&conn, 1, 1);
        held(&conn, 1, 3);
        let entry = &both(&conn).fresh[0];
        let listed: Vec<_> = entry.episodes.iter().map(|e| (e.season, e.episode)).collect();
        assert_eq!(listed, [(1, 2), (1, 4)], "not the one held between them");
        assert_eq!((entry.collection_id.as_deref(), entry.collection_name.as_deref()), (None, None));
    }

    #[test]
    fn a_film_entry_names_its_film_series_as_the_films_held_do() {
        let conn = library();
        part(&conn, "101", Some(-500), Some(-3));
        file(&conn, 2, None);
        let entry = &both(&conn).fresh[0];
        assert_eq!(entry.collection_id.as_deref(), Some("9"));
        assert_eq!(entry.collection_name, None, "no film held names it");
        assert!(entry.episodes.is_empty());

        // The earliest held film that names it, as on the Films page.
        conn.execute_batch(
            "INSERT INTO titles (id, kind, provider, provider_id, title, year, fetched_at,
                                 collection_id, collection_name)
                  VALUES (3, 'movie', 'tmdb', '102', 'Part Three', 2024, 0, '9', 'Later Name'),
                         (4, 'movie', 'tmdb', '103', 'Part Two', 2022, 0, '9', 'Part Collection');",
        )
        .unwrap();
        file(&conn, 3, None);
        file(&conn, 4, None);
        let entry = &both(&conn).fresh[0];
        assert_eq!(entry.collection_name.as_deref(), Some("Part Collection"));
    }

    #[test]
    fn the_window_is_fourteen_days_with_today() {
        let conn = library();
        aired(&conn, 1, 1, -100);
        aired(&conn, 1, 2, -14);
        aired(&conn, 1, 3, -13);
        held(&conn, 1, 1);
        let found = both(&conn);
        assert_eq!(said(&found.fresh), ["S1E3-S1E3"]);
        assert_eq!(said(&found.missing), ["S1E2-S1E2"]);
    }

    #[test]
    fn missing_runs_from_the_last_held_to_the_last_aired() {
        let conn = library();
        for (number, offset) in [(2, -90), (3, -60), (4, -50), (5, -40), (6, -1)] {
            aired(&conn, 2, number, offset);
        }
        held(&conn, 2, 2);
        let found = both(&conn);
        assert_eq!(said(&found.missing), ["S2E3-S2E5"]);
        assert_eq!(found.missing[0].date, day(&conn, -40));
        assert_eq!(said(&found.fresh), ["S2E6-S2E6"]);
    }

    #[test]
    fn only_the_last_episode_held_lists_nothing_missing() {
        let conn = library();
        for number in 1..=3 {
            aired(&conn, 1, number, -100);
        }
        held(&conn, 1, 3);
        let found = both(&conn);
        assert_eq!(said(&found.missing), NONE);
        assert_eq!(said(&found.fresh), NONE);
    }

    #[test]
    fn gaps_before_the_last_held_are_ignored() {
        let conn = library();
        for (season, number) in [(1, 1), (1, 2), (1, 3), (2, 1), (2, 2), (3, 1)] {
            aired(&conn, season, number, -100);
        }
        held(&conn, 1, 1);
        held(&conn, 1, 3);
        let found = both(&conn);
        assert_eq!(said(&found.missing), ["S2E1-S3E1"]);
    }

    /// A new episode needs an earlier one in a file: one filling a hole
    /// counts, one before everything held does not.
    #[test]
    fn a_new_episode_needs_an_earlier_file() {
        let conn = library();
        aired(&conn, 1, 1, -3);
        aired(&conn, 1, 2, -100);
        aired(&conn, 1, 3, -2);
        aired(&conn, 1, 4, -100);
        held(&conn, 1, 2);
        held(&conn, 1, 4);
        assert_eq!(said(&both(&conn).fresh), ["S1E3-S1E3"]);
    }

    #[test]
    fn a_double_episode_file_holds_both() {
        let conn = library();
        aired(&conn, 1, 1, -100);
        aired(&conn, 1, 2, -100);
        aired(&conn, 1, 3, -100);
        file(&conn, SHOW, Some((1, 1, 2)));
        assert_eq!(said(&both(&conn).missing), ["S1E3-S1E3"]);
    }

    #[test]
    fn a_watched_mark_counts_as_held() {
        let conn = library();
        for (number, offset) in [(1, -100), (2, -90), (3, -80), (4, -1), (5, 0)] {
            aired(&conn, 1, number, offset);
        }
        held(&conn, 1, 1);
        watched(&conn, "series", "200", Some((1, 2)));
        watched(&conn, "series", "200", Some((1, 4)));
        let found = both(&conn);
        // The mark on E4 is the last had: E3 is a gap before it.
        assert_eq!(said(&found.missing), NONE);
        assert_eq!(said(&found.fresh), ["S1E5-S1E5"]);

        file(&conn, 2, None);
        part(&conn, "101", Some(-800), None);
        part(&conn, "102", Some(-800), None);
        watched(&conn, "movie", "101", None);
        assert_eq!(said(&both(&conn).missing), ["102"]);
    }

    #[test]
    fn specials_undated_and_future_episodes_are_never_listed() {
        let conn = library();
        aired(&conn, 1, 1, -100);
        aired(&conn, 0, 1, -100);
        aired(&conn, 0, 2, 0);
        episode(&conn, 1, 2, None);
        episode(&conn, 1, 3, Some(""));
        aired(&conn, 1, 4, 1);
        held(&conn, 1, 1);
        file(&conn, 2, None);
        part(&conn, "101", None, None);
        part(&conn, "102", Some(30), None);
        part(&conn, "103", Some(-800), Some(1));
        let found = both(&conn);
        assert_eq!(said(&found.fresh), NONE);
        assert_eq!(said(&found.missing), NONE);
    }

    /// Each way a film can be had, and the near misses beside it, among the
    /// films of one series asked about all at once.
    #[test]
    fn a_film_is_had_by_any_id_it_is_known_by() {
        let conn = library();
        file(&conn, 2, None);
        for id in 101..=113 {
            part(&conn, &id.to_string(), Some(-800), None);
        }
        conn.execute_batch(
            "INSERT INTO titles (id, kind, provider, provider_id, imdb_id, tmdb_id, title, fetched_at)
                  VALUES (11, 'movie', 'omdb', 'o1', NULL,  '101', 'by its TMDB id', 0),
                         (12, 'movie', 'tmdb', '102', NULL, NULL,  'by its TMDB source', 0),
                         (13, 'movie', 'tmdb', '103', NULL, '103', 'its file is gone', 0),
                         (14, 'series', 'tmdb', '104', NULL, '104', 'a show of that number', 0),
                         (15, 'movie', 'omdb', 'o5', 'tt5', '107', 'marked by IMDb id', 0),
                         (16, 'movie', 'omdb', 'o6', '',    '108', 'marked by its source', 0),
                         (17, 'movie', 'omdb', 'o7', '',    '109', 'no IMDb id to match', 0);",
        )
        .unwrap();
        for title in [11, 12, 13, 14] {
            file(&conn, title, None);
        }
        conn.execute("UPDATE media_files SET missing = 1 WHERE title_id = 13", []).unwrap();
        conn.execute_batch(
            "INSERT INTO watch_history (kind, provider, provider_id, imdb_id, tmdb_id,
                                        position_secs, completed, updated_at)
                  VALUES ('movie',  'omdb', 'x1', NULL,  '105', 0, 1, 0),
                         ('movie',  'tmdb', '106', NULL, NULL,  0, 1, 0),
                         ('movie',  'omdb', 'x2', 'tt5', NULL,  0, 1, 0),
                         ('movie',  'omdb', 'o6', NULL,  NULL,  0, 1, 0),
                         ('movie',  'omdb', 'x3', '',    NULL,  0, 1, 0),
                         ('movie',  'tmdb', '110', NULL, '110', 0, 0, 0),
                         ('series', 'tmdb', '111', NULL, '111', 0, 1, 0),
                         ('movie',  'omdb', '112', NULL, NULL,  0, 1, 0);",
        )
        .unwrap();
        let mut missing = said(&both(&conn).missing);
        missing.sort();
        assert_eq!(missing, ["103", "104", "109", "110", "111", "112", "113"]);
        let mut asked = due(&conn, "en", true, NOW).unwrap().films;
        asked.sort();
        assert_eq!(asked, missing, "the home release is asked of the same films");
    }

    #[test]
    fn a_show_without_a_file_is_not_listed() {
        let conn = library();
        aired(&conn, 1, 1, -100);
        aired(&conn, 1, 2, 0);
        watched(&conn, "series", "200", Some((1, 1)));
        // A special alone does not make the show held either, nor a file
        // that is gone.
        file(&conn, SHOW, Some((0, 1, 1)));
        held(&conn, 1, 1);
        conn.execute("UPDATE media_files SET missing = 1 WHERE parsed_season = 1", []).unwrap();
        let found = both(&conn);
        assert_eq!(said(&found.fresh), NONE);
        assert_eq!(said(&found.missing), NONE);
    }

    #[test]
    fn a_film_of_a_held_collection_goes_from_fresh_to_missing() {
        let conn = library();
        file(&conn, 2, None);
        part(&conn, "101", Some(-100), Some(0));
        let found = both(&conn);
        assert_eq!(said(&found.fresh), ["101"]);
        assert_eq!(said(&found.missing), NONE);
        let entry = &found.fresh[0];
        assert_eq!((entry.kind.as_str(), entry.title_id, entry.from), ("movie", None, None));
        assert_eq!(entry.title, "Part 101");
        assert_eq!(entry.date, day(&conn, 0));
        assert_eq!(entry.year, day(&conn, -100)[..4].parse().ok());
        assert_eq!(entry.poster_url.as_deref(), Some("https://image.tmdb.org/t/p/original/p.jpg"));

        let later = lists(&conn, "/data/", NOW + 14 * 86_400).unwrap();
        assert_eq!(said(&later.fresh), NONE);
        assert_eq!(said(&later.missing), ["101"]);
    }

    /// A film opened once has a title row: the entry names it and shows its
    /// name and cached poster.
    #[test]
    fn a_film_with_a_title_row_is_named_by_it() {
        let conn = library();
        file(&conn, 2, None);
        part(&conn, "101", Some(-800), None);
        conn.execute_batch(
            "INSERT INTO titles (id, kind, provider, provider_id, tmdb_id, title, year, fetched_at)
                  VALUES (3, 'movie', 'tmdb', '101', '101', 'Part Two', 2021, 0);
             INSERT INTO artwork_cache (url, local_path, bytes, fetched_at)
                  VALUES ('https://image.tmdb.org/t/p/original/p.jpg', 'artwork/1.jpg', 1, 0);",
        )
        .unwrap();
        let found = both(&conn);
        let entry = &found.missing[0];
        assert_eq!((entry.title_id, entry.title.as_str(), entry.year), (Some(3), "Part Two", Some(2021)));
        assert_eq!(entry.poster_path.as_deref(), Some("/data/artwork/1.jpg"));
    }

    #[test]
    fn a_film_without_a_home_date_is_missing_only_after_a_year() {
        let conn = library();
        file(&conn, 2, None);
        part(&conn, "101", Some(-365), None);
        part(&conn, "102", Some(-366), None);
        part(&conn, "103", Some(-1), None);
        let found = both(&conn);
        assert_eq!(said(&found.missing), ["102"]);
        assert_eq!(said(&found.fresh), NONE);
        assert_eq!(found.missing[0].date, day(&conn, -366));
    }

    #[test]
    fn a_film_held_or_of_an_unheld_collection_is_not_listed() {
        let conn = library();
        part(&conn, "100", Some(-800), None);
        part(&conn, "101", Some(-800), None);
        // Nothing of the collection is held yet.
        assert_eq!(said(&both(&conn).missing), NONE);
        file(&conn, 2, None);
        assert_eq!(said(&both(&conn).missing), ["101"]);
    }

    #[test]
    fn both_lists_are_newest_first_then_by_name() {
        let conn = library();
        aired(&conn, 1, 1, -100);
        aired(&conn, 1, 2, -50);
        held(&conn, 1, 1);
        file(&conn, 2, None);
        part(&conn, "103", Some(-900), Some(-20));
        part(&conn, "102", Some(-900), Some(-50));
        part(&conn, "101", Some(-900), None);
        // "Example Show" before "Part 102", both of the same day.
        assert_eq!(said(&both(&conn).missing), ["103", "S1E2-S1E2", "102", "101"]);
    }

    const DAY: i64 = 86_400;

    fn due_at(conn: &Connection, now: i64) -> Due {
        due(conn, "en", false, now).unwrap()
    }

    fn shows_due(conn: &Connection, now: i64) -> Vec<i64> {
        due_at(conn, now).shows.iter().map(|s| s.title_id).collect()
    }

    fn check(conn: &Connection, status: &str, next: &str, episodes: &[EpisodeInput], now: i64) {
        let state = ShowState {
            status,
            next_air_date: next,
            next_air_season: None,
            next_air_episode: None,
        };
        store_show_check(conn, SHOW, "200", &state, episodes, now).unwrap();
    }

    fn input(season: i64, episode: i64, air_date: &str) -> EpisodeInput {
        EpisodeInput {
            season,
            episode,
            name: Some(format!("Episode {episode}")),
            overview: None,
            air_date: Some(air_date.into()),
            runtime_mins: None,
            still_url: None,
        }
    }

    fn parts(ids: &[&str]) -> Vec<PartInput> {
        ids.iter()
            .map(|id| PartInput {
                tmdb_id: (*id).into(),
                title: format!("Part {id}"),
                release_date: Some("2020-01-01".into()),
                poster_url: None,
            })
            .collect()
    }

    fn stored_parts(conn: &Connection) -> Vec<(String, Option<String>, Option<i64>)> {
        conn.prepare("SELECT tmdb_id, home_date, home_checked_at FROM release_films ORDER BY 1")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap()
    }

    #[test]
    fn a_show_never_checked_is_due_with_its_last_season() {
        let conn = library();
        aired(&conn, 1, 1, -900);
        aired(&conn, 2, 1, -100);
        episode(&conn, 2, 2, Some(""));
        aired(&conn, 0, 7, -10);
        assert!(shows_due(&conn, NOW).is_empty(), "no file of it");
        held(&conn, 1, 1);
        let found = due_at(&conn, NOW);
        assert_eq!(found.shows.len(), 1);
        let show = &found.shows[0];
        assert_eq!((show.title_id, show.tmdb_id.as_str(), show.language.as_str()), (SHOW, "200", "en"));
        assert_eq!(
            show.known,
            [
                KnownEpisode { season: 2, episode: 1, air_date: Some(day(&conn, -100)) },
                KnownEpisode { season: 2, episode: 2, air_date: None },
            ]
        );
        // Its new episodes are asked in the language the stored ones are in.
        conn.execute("UPDATE titles SET details_language = 'cs-CZ' WHERE id = 1", []).unwrap();
        assert_eq!(due_at(&conn, NOW).shows[0].language, "cs-CZ");
    }

    /// The day TMDB was last asked is what tells an episode aired since: the
    /// last check, or the title's own fetch before the first one.
    #[test]
    fn a_due_show_says_which_day_it_was_last_asked_about() {
        let conn = library();
        held(&conn, 1, 1);
        conn.execute("UPDATE titles SET fetched_at = ?1 WHERE id = 1", [NOW - 20 * DAY_SECS])
            .unwrap();
        assert_eq!(due_at(&conn, NOW).shows[0].last_asked_on, day(&conn, -20));
        checked(&conn, "tv:200", "en", NOW - 8 * DAY_SECS).unwrap();
        assert_eq!(due_at(&conn, NOW).shows[0].last_asked_on, day(&conn, -8));
        // A check written while the clock ran ahead says nothing.
        checked(&conn, "tv:200", "en", NOW + 30 * DAY_SECS).unwrap();
        assert_eq!(due_at(&conn, NOW).shows[0].last_asked_on, day(&conn, -20));
    }

    #[test]
    fn an_ended_show_waits_a_month() {
        let conn = library();
        held(&conn, 1, 1);
        for status in ["Ended", "Canceled"] {
            check(&conn, status, "", &[], NOW);
            assert!(shows_due(&conn, NOW + 29 * DAY).is_empty(), "{status}");
            assert_eq!(shows_due(&conn, NOW + 30 * DAY), [SHOW], "{status}");
        }
    }

    #[test]
    fn a_running_show_waits_for_its_next_date() {
        let conn = library();
        held(&conn, 1, 1);
        check(&conn, "Returning Series", &day(&conn, 40), &[], NOW);
        assert!(shows_due(&conn, NOW + 39 * DAY).is_empty());
        assert!(shows_due(&conn, NOW + 40 * DAY).is_empty(), "the day itself");
        assert_eq!(shows_due(&conn, NOW + 41 * DAY), [SHOW]);
        // A date TMDB has not moved on: a day between questions.
        check(&conn, "Returning Series", &day(&conn, -5), &[], NOW);
        assert!(shows_due(&conn, NOW + DAY - 1).is_empty());
        assert_eq!(shows_due(&conn, NOW + DAY), [SHOW]);
    }

    #[test]
    fn a_running_show_without_a_date_waits_a_week() {
        let conn = library();
        held(&conn, 1, 1);
        check(&conn, "Returning Series", "", &[], NOW);
        assert!(shows_due(&conn, NOW + 6 * DAY).is_empty());
        assert_eq!(shows_due(&conn, NOW + 7 * DAY), [SHOW]);
    }

    #[test]
    fn a_collection_is_due_again_in_another_language() {
        let conn = library();
        assert!(due_at(&conn, NOW).collections.is_empty(), "no file of it");
        file(&conn, 2, None);
        assert_eq!(due_at(&conn, NOW).collections, ["9"]);
        store_collection_parts(&conn, "9", "en", &parts(&["101"]), NOW).unwrap();
        assert!(due_at(&conn, NOW + 6 * DAY).collections.is_empty());
        assert_eq!(due_at(&conn, NOW + 7 * DAY).collections, ["9"]);
        assert_eq!(due(&conn, "cs-CZ", false, NOW).unwrap().collections, ["9"]);
    }

    #[test]
    fn a_film_without_a_home_date_is_asked_every_three_days() {
        let conn = library();
        file(&conn, 2, None);
        part(&conn, "100", Some(-100), None); // held
        part(&conn, "101", Some(-100), None);
        part(&conn, "102", None, None);
        part(&conn, "103", Some(60), None);
        part(&conn, "104", Some(-600), None); // premiered long ago
        assert_eq!(due_at(&conn, NOW).films, ["101", "102", "103"]);
        for id in ["101", "102", "103"] {
            store_home_date(&conn, id, None, NOW).unwrap();
        }
        assert!(due_at(&conn, NOW + 2 * DAY).films.is_empty());
        assert_eq!(due_at(&conn, NOW + 3 * DAY).films, ["101", "102", "103"]);
    }

    #[test]
    fn a_known_home_date_is_not_asked_again() {
        let conn = library();
        file(&conn, 2, None);
        part(&conn, "101", Some(-100), None);
        store_home_date(&conn, "101", Some("2026-09-01"), NOW).unwrap();
        assert!(due_at(&conn, NOW + 100 * DAY).films.is_empty());
        // Until TMDB's age limit.
        assert_eq!(due_at(&conn, NOW + TMDB_MAX_AGE_SECS + 1).films, ["101"]);
    }

    /// A check dated while the clock ran ahead does not silence the question.
    #[test]
    fn a_check_from_a_clock_that_ran_ahead_counts_as_none() {
        let conn = library();
        held(&conn, 1, 1);
        file(&conn, 2, None);
        part(&conn, "101", Some(-100), None);
        check(&conn, "Ended", "", &[], NOW + 100 * DAY);
        store_collection_parts(&conn, "9", "en", &parts(&["101"]), NOW + 100 * DAY).unwrap();
        conn.execute("UPDATE release_films SET release_date = ?1", [day(&conn, -100)]).unwrap();
        store_home_date(&conn, "101", None, NOW + 100 * DAY).unwrap();
        let found = due_at(&conn, NOW);
        assert_eq!(found.shows.len(), 1);
        assert_eq!(found.collections, ["9"]);
        assert_eq!(found.films, ["101"]);
    }

    #[test]
    fn force_asks_for_everything() {
        let conn = library();
        held(&conn, 1, 1);
        file(&conn, 2, None);
        check(&conn, "Ended", "", &[], NOW);
        store_collection_parts(&conn, "9", "en", &parts(&["101", "102"]), NOW).unwrap();
        conn.execute("UPDATE release_films SET release_date = '2000-01-01'", []).unwrap();
        store_home_date(&conn, "102", Some("2000-05-01"), NOW).unwrap();
        let quiet = due_at(&conn, NOW);
        assert!(quiet.shows.is_empty() && quiet.collections.is_empty() && quiet.films.is_empty());
        let all = due(&conn, "en", true, NOW).unwrap();
        assert_eq!(all.shows.len(), 1);
        assert_eq!(all.collections, ["9"]);
        assert_eq!(all.films, ["101"]);
    }

    #[test]
    fn saving_parts_keeps_home_dates_and_drops_gone_parts() {
        let conn = library();
        file(&conn, 2, None);
        store_collection_parts(&conn, "9", "en", &parts(&["101", "102"]), NOW).unwrap();
        store_home_date(&conn, "101", Some("2021-01-01"), NOW + 1).unwrap();
        let mut again = parts(&["101", "103"]);
        again[0].title = "Renamed".into();
        again[1].release_date = Some(String::new());
        store_collection_parts(&conn, "9", "cs-CZ", &again, NOW + 2).unwrap();
        assert_eq!(
            stored_parts(&conn),
            [
                ("101".to_string(), Some("2021-01-01".to_string()), Some(NOW + 1)),
                ("103".to_string(), None, None),
            ]
        );
        let (title, empty): (String, Option<String>) = conn
            .query_row(
                "SELECT (SELECT title FROM release_films WHERE tmdb_id = '101'),
                        (SELECT release_date FROM release_films WHERE tmdb_id = '103')",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!((title.as_str(), empty), ("Renamed", None));
        assert!(due(&conn, "cs-CZ", false, NOW + 2).unwrap().collections.is_empty());
    }

    #[test]
    fn a_show_check_adds_episodes_and_keeps_fetched_at() {
        let conn = library();
        held(&conn, 1, 1);
        episode(&conn, 1, 1, Some("2020-01-01"));
        conn.execute("UPDATE titles SET fetched_at = 55 WHERE id = 1", []).unwrap();
        let state = ShowState {
            status: "Returning Series",
            next_air_date: "2027-01-01",
            next_air_season: Some(1),
            next_air_episode: Some(3),
        };
        let new = [input(1, 1, "2020-01-02"), input(1, 2, "2026-01-01")];
        store_show_check(&conn, SHOW, "200", &state, &new, NOW).unwrap();
        let row: (i64, String, String, i64, i64, i64, String) = conn
            .query_row(
                "SELECT fetched_at, show_status, next_air_date, next_air_season, next_air_episode,
                        (SELECT COUNT(*) FROM episodes WHERE title_id = 1),
                        (SELECT air_date FROM episodes WHERE title_id = 1 AND episode = 1)
                   FROM titles WHERE id = 1",
                [],
                |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?))
                },
            )
            .unwrap();
        assert_eq!(
            row,
            (55, "Returning Series".into(), "2027-01-01".into(), 1, 3, 2, "2020-01-02".into())
        );
        assert!(shows_due(&conn, NOW).is_empty());
    }

    /// A title row given to something else since the question was asked is
    /// left alone.
    #[test]
    fn a_show_check_for_another_title_stores_nothing() {
        let conn = library();
        let state = ShowState {
            status: "Ended",
            next_air_date: "",
            next_air_season: None,
            next_air_episode: None,
        };
        store_show_check(&conn, SHOW, "999", &state, &[input(1, 1, "2020-01-01")], NOW).unwrap();
        let counts: (i64, i64) = conn
            .query_row(
                "SELECT (SELECT COUNT(*) FROM episodes), (SELECT COUNT(*) FROM release_checks)",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(counts, (0, 0));
    }

    /// TMDB's data is not kept past its age limit where nothing would ask for
    /// it again.
    #[test]
    fn release_data_nobody_refreshes_is_dropped_at_tmdbs_age_limit() {
        let conn = library();
        file(&conn, 2, None);
        store_collection_parts(&conn, "9", "en", &parts(&["100", "101"]), NOW).unwrap();
        store_collection_parts(&conn, "8", "en", &parts(&["201"]), NOW).unwrap();
        store_home_date(&conn, "100", Some("2021-01-01"), NOW).unwrap();
        due_at(&conn, NOW + TMDB_MAX_AGE_SECS - 1);
        assert_eq!(stored_parts(&conn).len(), 3);
        due_at(&conn, NOW + TMDB_MAX_AGE_SECS + 1);
        assert_eq!(
            stored_parts(&conn),
            [("100".to_string(), None, None), ("101".to_string(), None, None)]
        );
    }

    /// A series' films as `held:<title id>` or `other:<tmdb id>`, with a mark
    /// for watched and upcoming.
    fn series(conn: &Connection, current: Option<i64>) -> Vec<String> {
        series_films(conn, "/data/", "9", current, NOW)
            .unwrap()
            .iter()
            .map(|film| match film {
                SeriesFilm::Held(t) => format!("held:{}", t.id),
                SeriesFilm::Other(o) => format!(
                    "other:{}{}{}",
                    o.tmdb_id,
                    if o.watched { " watched" } else { "" },
                    if o.upcoming { " upcoming" } else { "" }
                ),
            })
            .collect()
    }

    #[test]
    fn a_film_series_lists_every_film_in_release_order() {
        let conn = library();
        file(&conn, 2, None);
        // Part One (100) is held; 101 came first, 102 and 103 are not out.
        part(&conn, "100", Some(-900), None);
        part(&conn, "104", None, None);
        part(&conn, "103", Some(30), None);
        part(&conn, "102", Some(1), None);
        part(&conn, "101", Some(-2000), None);
        part(&conn, "105", Some(0), None);
        assert_eq!(
            series(&conn, None),
            ["other:101", "held:2", "other:105", "other:102 upcoming", "other:103 upcoming", "other:104 upcoming"]
        );
    }

    #[test]
    fn a_film_series_without_stored_parts_lists_the_films_held() {
        let conn = library();
        assert!(series(&conn, None).is_empty());
        file(&conn, 2, None);
        assert_eq!(series(&conn, Some(2)), ["held:2"]);
        assert!(!film_series_list(&conn, "", "9", NOW).unwrap().complete);
        part(&conn, "101", Some(-5), None);
        assert!(film_series_list(&conn, "", "9", NOW).unwrap().complete);
    }

    #[test]
    fn a_film_held_under_another_number_is_not_listed_as_missing() {
        let conn = library();
        // 101 is held as an IMDb title, known through the TMDB row's IMDb id;
        // 102 as a title of another provider carrying TMDB's number.
        conn.execute_batch(
            "INSERT INTO titles (id, kind, provider, provider_id, imdb_id, tmdb_id, title, year, fetched_at)
             VALUES (3, 'movie', 'tmdb', '101', 'tt101', '101', 'Two', 2021, 0),
                    (4, 'movie', 'imdb', 'tt101', 'tt101', NULL, 'Two', 2021, 0),
                    (5, 'movie', 'imdb', 'tt102', 'tt102', '102', 'Three', 2022, 0);",
        )
        .unwrap();
        file(&conn, 4, None);
        file(&conn, 5, None);
        part(&conn, "101", Some(-500), None);
        part(&conn, "102", Some(-400), None);
        assert_eq!(series(&conn, None), ["held:4", "held:5"]);
    }

    #[test]
    fn a_film_with_a_row_and_no_file_is_listed_once_named_by_the_row() {
        let conn = library();
        file(&conn, 2, None);
        part(&conn, "100", Some(-900), None);
        part(&conn, "101", Some(-500), None);
        conn.execute_batch(
            "INSERT INTO titles (id, kind, provider, provider_id, tmdb_id, title, year, fetched_at,
                                 collection_id, collection_name)
             VALUES (3, 'movie', 'tmdb', '101', '101', 'Druhy dil', 2021, 0, '9', 'Saga');",
        )
        .unwrap();
        for current in [None, Some(3)] {
            assert_eq!(series(&conn, current), ["held:2", "other:101"]);
        }
        let found = series_films(&conn, "/data/", "9", None, NOW).unwrap();
        let SeriesFilm::Other(other) = &found[1] else { panic!("not held") };
        assert_eq!((other.title_id, other.title.as_str()), (Some(3), "Druhy dil"));
        assert_eq!(other.collection_name.as_deref(), Some("Saga"));
    }

    #[test]
    fn the_film_asking_is_listed_though_nothing_else_names_it() {
        let conn = library();
        // Row 2 has no file and no parts are stored: only its own page lists it.
        assert!(series(&conn, None).is_empty());
        assert_eq!(series(&conn, Some(2)), ["other:100"]);
        watched(&conn, "movie", "100", None);
        assert_eq!(series(&conn, Some(2)), ["other:100 watched"]);
    }

    #[test]
    fn a_part_marked_watched_says_so_with_or_without_a_row() {
        let conn = library();
        file(&conn, 2, None);
        part(&conn, "101", Some(-500), None);
        watched(&conn, "movie", "101", None);
        assert_eq!(series(&conn, None), ["held:2", "other:101 watched"]);
        // Marked under another provider, known through the row's IMDb id.
        part(&conn, "102", Some(-400), None);
        conn.execute_batch(
            "INSERT INTO titles (id, kind, provider, provider_id, imdb_id, tmdb_id, title, year, fetched_at)
             VALUES (3, 'movie', 'tmdb', '102', 'tt102', '102', 'Three', 2022, 0);
             INSERT INTO watch_history (kind, provider, provider_id, imdb_id, label, position_secs,
                                        completed, updated_at)
             VALUES ('movie', 'imdb', 'tt102', 'tt102', 'x', 0, 1, 0);",
        )
        .unwrap();
        assert_eq!(series(&conn, None), ["held:2", "other:101 watched", "other:102 watched"]);
    }

    #[test]
    fn a_series_has_several_films_once_two_are_stored() {
        let conn = library();
        part(&conn, "100", Some(-900), None);
        assert!(several_films(&conn).unwrap().is_empty());
        // Announced films count too.
        part(&conn, "101", None, None);
        assert_eq!(several_films(&conn).unwrap(), ["9"]);
    }

    #[test]
    fn a_series_parts_are_asked_for_when_never_old_or_in_another_language() {
        let conn = library();
        let due = |language: &str, now: i64| parts_due(&conn, "9", language, now).unwrap();
        assert!(due("cs-CZ", NOW));
        store_collection_parts(&conn, "9", "cs-CZ", &parts(&["100"]), NOW).unwrap();
        assert!(!due("cs-CZ", NOW + DAY_SECS));
        assert!(due("en", NOW + DAY_SECS));
        assert!(due("cs-CZ", NOW + COLLECTION_SECS));
        assert!(due("cs-CZ", NOW - 2 * CLOCK_SLACK_SECS), "the clock ran ahead");
    }
}
