//! Sentences the core says to a person. The core does not know the page's
//! language, so it hands over a marker with the sentence's key and values,
//! `⟦{"k":"core.updates.noStart","p":{"error":"x"}}⟧`, and the page translates
//! it where it shows it (src/i18n/coreText.ts). A marker is ordinary text, so
//! command signatures stay as they are, and it may sit inside a longer line or
//! inside another marker's value. The log and other English output turn it
//! back with [`in_english`].

use std::borrow::Cow;
use std::collections::BTreeMap;
use std::fmt::Display;
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

const OPEN: char = '⟦';
const CLOSE: char = '⟧';

#[derive(Serialize, Deserialize)]
struct Marker {
    k: String,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    p: BTreeMap<String, String>,
}

/// The marker for the text `key` of `languages/*.json`, with its values.
/// A count is passed as `n`, which picks the plural form.
pub fn msg(key: &str, params: &[(&str, &dyn Display)]) -> String {
    let marker = Marker {
        k: key.to_string(),
        p: params.iter().map(|(name, value)| (name.to_string(), value.to_string())).collect(),
    };
    let json = serde_json::to_string(&marker).unwrap_or_default();
    // A closing bracket inside a value is written as an escape, so the first
    // one after the opening bracket always ends the marker.
    format!("{OPEN}{}{CLOSE}", json.replace(CLOSE, "\\u27e7"))
}

fn english() -> &'static Map<String, Value> {
    static ENGLISH: OnceLock<Map<String, Value>> = OnceLock::new();
    ENGLISH.get_or_init(|| {
        serde_json::from_str(include_str!("../../languages/en.json")).unwrap_or_default()
    })
}

fn say(marker: &Marker) -> String {
    let template = match english().get(&marker.k) {
        Some(Value::String(text)) => text.as_str(),
        Some(Value::Object(forms)) => {
            let one = marker.p.get("n").is_some_and(|n| n == "1");
            forms
                .get(if one { "one" } else { "other" })
                .or_else(|| forms.get("other"))
                .and_then(Value::as_str)
                .unwrap_or(&marker.k)
        }
        _ => &marker.k,
    };
    let mut out = String::with_capacity(template.len());
    let mut rest = template;
    while let Some(start) = rest.find('{') {
        out.push_str(&rest[..start]);
        rest = &rest[start..];
        let name = rest.find('}').map(|end| &rest[1..end]);
        let value = name.and_then(|name| match marker.p.get(name) {
            Some(value) => Some(in_english(value).into_owned()),
            None if name == "app" => Some(crate::app_name::app_name()),
            None => None,
        });
        match (name, value) {
            (Some(name), Some(value)) => {
                out.push_str(&value);
                rest = &rest[name.len() + 2..];
            }
            _ => {
                out.push('{');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// `text` with every marker said in English. What is not a marker stays.
pub fn in_english(text: &str) -> Cow<'_, str> {
    if !text.contains(OPEN) {
        return Cow::Borrowed(text);
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find(OPEN) {
        out.push_str(&rest[..start]);
        let after = &rest[start + OPEN.len_utf8()..];
        let marker = after
            .find(CLOSE)
            .and_then(|end| serde_json::from_str::<Marker>(&after[..end]).ok().map(|m| (m, end)));
        match marker {
            Some((marker, end)) => {
                out.push_str(&say(&marker));
                rest = &after[end + CLOSE.len_utf8()..];
            }
            None => {
                out.push(OPEN);
                rest = after;
            }
        }
    }
    out.push_str(rest);
    Cow::Owned(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    // The same inputs as src/i18n/coreText.test.ts.

    #[test]
    fn a_marker_is_written_as_the_page_reads_it() {
        assert_eq!(
            msg("core.updates.noStart", &[("error", &"x")]),
            r#"⟦{"k":"core.updates.noStart","p":{"error":"x"}}⟧"#
        );
        assert_eq!(msg("core.updates.noSum", &[]), r#"⟦{"k":"core.updates.noSum"}⟧"#);
    }

    #[test]
    fn a_marker_in_the_middle_of_a_line_is_said_and_the_rest_stays() {
        let line = format!("disk: {} (1)", msg("core.updates.noStart", &[("error", &"x")]));
        assert_eq!(in_english(&line), "disk: The download did not start: x (1)");
    }

    #[test]
    fn a_value_with_a_closing_bracket_comes_through_as_it_was() {
        let line = msg("core.updates.noStart", &[("error", &r"C:\a ⟧ b {error} ⟦")]);
        assert_eq!(line.matches(CLOSE).count(), 1);
        assert_eq!(in_english(&line), r"The download did not start: C:\a ⟧ b {error} ⟦");
    }

    #[test]
    fn a_marker_inside_a_value_is_said_too() {
        let inner = msg("core.updates.noSum", &[]);
        assert_eq!(
            in_english(&msg("core.updates.noStart", &[("error", &inner)])),
            "The download did not start: The release's checksum file could not be read."
        );
    }

    #[test]
    fn a_broken_marker_and_an_unknown_key_do_no_harm() {
        assert_eq!(in_english("a ⟦ b"), "a ⟦ b");
        assert_eq!(in_english("a ⟦{nonsense⟧ b"), "a ⟦{nonsense⟧ b");
        assert_eq!(in_english(&msg("core.no.such", &[])), "core.no.such");
        let after = format!("⟦ {}", msg("core.updates.noSum", &[]));
        assert_eq!(in_english(&after), "⟦ The release's checksum file could not be read.");
    }

    #[test]
    fn text_without_a_marker_is_left_alone() {
        assert!(matches!(in_english("plain {x} text"), Cow::Borrowed("plain {x} text")));
    }

    #[test]
    fn a_count_picks_its_form_and_the_app_is_named() {
        assert_eq!(in_english(&msg("core.detect.analysed", &[("n", &1)])), "analysed 1 episode with markers");
        assert_eq!(in_english(&msg("core.detect.analysed", &[("n", &3)])), "analysed 3 episodes with markers");
        assert!(in_english(&msg("core.jobs.fault", &[])).contains(&crate::app_name::app_name()));
    }

    /// Every key the core says is in English, which the compiler cannot check.
    #[test]
    fn every_key_in_the_sources_has_its_english() {
        let mut missing = Vec::new();
        let mut folders = vec![std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src")];
        while let Some(folder) = folders.pop() {
            for entry in std::fs::read_dir(folder).unwrap().flatten() {
                let path = entry.path();
                if path.is_dir() {
                    folders.push(path);
                } else if path.extension().is_some_and(|e| e == "rs") && !path.ends_with("ui_text.rs") {
                    let text = std::fs::read_to_string(&path).unwrap();
                    for part in text.split("\"core.").skip(1) {
                        let Some(end) = part.find('"') else { continue };
                        let key = format!("core.{}", &part[..end]);
                        if !english().contains_key(&key) {
                            missing.push(format!("{}: {key}", path.display()));
                        }
                    }
                }
            }
        }
        assert!(missing.is_empty(), "{}", missing.join("\n"));
    }
}
