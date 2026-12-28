//! ルビ解析・変換モジュール（tauri-plugin-novelaid-ruby 準拠）
//!
//! 将来的に独立した Rust クレート（novelaid-ruby 等）へ切り出すことを前提とし、
//! `tauri` に依存しない純粋なルビ解析関数群と、Tauri コマンドラッパーを分離して配置している。

use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::sync::LazyLock;
use unicode_normalization::UnicodeNormalization;

static RE_RUBY_WITH_PIPE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"[|｜]([^|｜\n《》]+)《([^《》\n]+)》").expect("invalid regex for ruby with pipe")
});

static RE_RUBY_WITHOUT_PIPE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"([々〇\u{4e00}-\u{9fcf}\u{3400}-\u{4dbf}]+)《([^《》\n]+)》")
        .expect("invalid regex for ruby without pipe")
});

static RE_BOUTEN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"《《([^《》\n]+)》》").expect("invalid regex for bouten")
});

static RE_RUBY_TAG: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?is)<ruby>.*?</ruby>").expect("invalid regex for ruby tag")
});

static RE_RUBY_TO_READING: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?is)<ruby>[\s\S]*?<rt>([\s\S]*?)</rt></ruby>")
        .expect("invalid regex for ruby reading")
});

static RE_RP_TAG: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?is)<rp>[^<]*</rp>").expect("invalid regex for rp tag")
});

static RE_LEADING_H1: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^#\s+(.+?)\s*$").expect("invalid regex for leading h1")
});

// ============================================================
// 純粋ルビ解析コア（将来 Rust クレートへ分離する対象）
// ============================================================

fn escape_html_text(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn normalize_nfc(value: &str) -> String {
    value.nfc().collect::<String>()
}

fn normalize_reading_key(value: &str) -> String {
    let nfkc: String = value.nfkc().collect();
    nfkc.trim()
        .to_lowercase()
        .chars()
        .filter(|c| !c.is_whitespace())
        .map(|ch| {
            // カタカナ (U+30A1..=U+30F6) をひらがなへ統一
            let code = ch as u32;
            if (0x30A1..=0x30F6).contains(&code) {
                char::from_u32(code - 0x60).unwrap_or(ch)
            } else {
                ch
            }
        })
        .collect()
}

/// 小説記法（ルビ・傍点）を HTML タグへ変換する（tauri-plugin-novelaid-ruby 準拠）
pub fn transform_to_html(text: &str) -> String {
    if text.is_empty() {
        return String::new();
    }
    let step1 = RE_RUBY_WITH_PIPE.replace_all(text, "<ruby>$1<rt>$2</rt></ruby>");
    let step2 = RE_RUBY_WITHOUT_PIPE.replace_all(&step1, "<ruby>$1<rt>$2</rt></ruby>");
    let step3 = RE_BOUTEN.replace_all(&step2, r#"<span class="bouten">$1</span>"#);
    step3.into_owned()
}

/// ルビ記法文字列を HTML エスケープした上で安全な `<ruby>親<rt>よみ</rt></ruby>` HTML へ変換する
pub fn render_ruby_notation_html(value: &str) -> String {
    let normalized = normalize_nfc(value.trim());
    transform_to_html(&escape_html_text(&normalized))
}

/// 文字列がカクヨム記法ルビを含むか判定する
pub fn has_ruby_notation(value: &str) -> bool {
    if value.is_empty() {
        return false;
    }
    let html = transform_to_html(&escape_html_text(value));
    RE_RUBY_TAG.is_match(&html)
}

/// ルビ記法・傍点を除去して親文字のみのテキストを取得する（tauri-plugin-novelaid-ruby 準拠）
pub fn strip_ruby(text: &str) -> String {
    if text.is_empty() {
        return String::new();
    }
    let step0 = RE_BOUTEN.replace_all(text, "$1");
    let step1 = RE_RUBY_WITH_PIPE.replace_all(&step0, "$1");
    let step2 = RE_RUBY_WITHOUT_PIPE.replace_all(&step1, "$1");
    step2.into_owned()
}

/// 本文の最初の非空行にある H1 見出し（`# ...`）のテキストを抽出する（本文途中からは拾わない）
pub fn extract_leading_heading_text(body: &str) -> Option<String> {
    if body.is_empty() {
        return None;
    }
    for line in body.replace("\r\n", "\n").lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        return RE_LEADING_H1
            .captures(trimmed)
            .and_then(|c| c.get(1))
            .map(|m| normalize_nfc(m.as_str()).trim().to_string());
    }
    None
}

/// 本文先頭 H1 にルビ記法が含まれている場合、その見出し文字列を返す
pub fn extract_heading_ruby(body: &str) -> Option<String> {
    let heading = extract_leading_heading_text(body)?;
    if has_ruby_notation(&heading) {
        Some(heading)
    } else {
        None
    }
}

/// ルビ記法または素の読みから、検索・並び替え・一覧表示用のプレーン読みを展開する
/// - 部分ルビでもルビ対象外のかな・カタカナ等を保持する
pub fn extract_plain_reading(value: &str) -> String {
    let normalized = normalize_nfc(value).trim().to_string();
    if normalized.is_empty() {
        return String::new();
    }
    if !has_ruby_notation(&normalized) {
        return normalized;
    }
    let html = transform_to_html(&normalized);
    let no_rp = RE_RP_TAG.replace_all(&html, "");
    let replaced = RE_RUBY_TO_READING.replace_all(&no_rp, "$1");
    normalize_nfc(&replaced).trim().to_string()
}

/// 記事の解決済みルビ要素（schema/entry.ts の ResolvedEntryRuby と同一契約）
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedEntryRuby {
    pub raw: String,
    pub reading: String,
    pub is_ruby_notation: bool,
    pub base_text: Option<String>,
    pub source: String, // "heading" | "frontmatter"
}

/// 記事の読み・ルビ候補を優先順位付き（先頭見出しルビ → reading → ruby）で解決し重複除去する
pub fn resolve_entry_rubies(
    reading: Option<&str>,
    ruby_items: &[String],
    body: Option<&str>,
) -> Vec<ResolvedEntryRuby> {
    let mut candidates: Vec<(String, &'static str)> = Vec::new();

    if let Some(b) = body {
        if let Some(heading_ruby) = extract_heading_ruby(b) {
            candidates.push((heading_ruby, "heading"));
        }
    }
    if let Some(r) = reading {
        if !r.trim().is_empty() {
            candidates.push((r.to_string(), "frontmatter"));
        }
    }
    for item in ruby_items {
        if !item.trim().is_empty() {
            candidates.push((item.clone(), "frontmatter"));
        }
    }

    let mut seen_keys: HashSet<String> = HashSet::new();
    let mut result: Vec<ResolvedEntryRuby> = Vec::new();

    for (raw, source) in candidates {
        let normalized_raw = normalize_nfc(&raw).trim().to_string();
        if normalized_raw.is_empty() {
            continue;
        }
        let is_notation = has_ruby_notation(&normalized_raw);
        let plain_reading = extract_plain_reading(&normalized_raw);
        if plain_reading.is_empty() {
            continue;
        }
        let key = normalize_reading_key(&plain_reading);
        if !seen_keys.insert(key) {
            continue;
        }
        let base_text = if is_notation {
            Some(normalize_nfc(&strip_ruby(&normalized_raw)).trim().to_string())
        } else {
            None
        };
        result.push(ResolvedEntryRuby {
            raw: normalized_raw,
            reading: plain_reading,
            is_ruby_notation: is_notation,
            base_text,
            source: source.to_string(),
        });
    }

    result
}

/// ルビ記法を含む見出し・ruby・reading の親文字が題名（lemma）と一致するか検証する
pub fn validate_ruby_notation_base_texts(
    lemma: &str,
    reading: Option<&str>,
    ruby_items: &[String],
    body: Option<&str>,
) -> Vec<String> {
    let expected_base = normalize_nfc(&strip_ruby(lemma)).trim().to_string();
    let mut targets: Vec<(&'static str, String)> = Vec::new();

    if let Some(b) = body {
        if let Some(heading_ruby) = extract_heading_ruby(b) {
            targets.push(("先頭見出し", heading_ruby));
        }
    }
    if let Some(r) = reading {
        if !r.trim().is_empty() {
            targets.push(("reading", r.to_string()));
        }
    }
    for item in ruby_items {
        if !item.trim().is_empty() {
            targets.push(("ruby", item.clone()));
        }
    }

    let mut errors = Vec::new();
    for (label, raw) in targets {
        let normalized = normalize_nfc(&raw).trim().to_string();
        if normalized.is_empty() || !has_ruby_notation(&normalized) {
            continue;
        }
        let actual_base = normalize_nfc(&strip_ruby(&normalized)).trim().to_string();
        if actual_base != expected_base {
            errors.push(format!(
                "{} のルビ記法 \"{}\" の親文字 \"{}\" が題名 \"{}\" と一致しません",
                label, normalized, actual_base, expected_base
            ));
        }
    }

    errors
}

// ============================================================
// Tauri コマンドラッパー
// ============================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryRubyInput {
    pub entry_id: String,
    pub lemma: String,
    pub reading: Option<String>,
    pub ruby_items: Vec<String>,
    pub body: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryRubyAnalysis {
    pub entry_id: String,
    pub primary_ruby: Option<ResolvedEntryRuby>,
    pub primary_reading: String,
    pub primary_ruby_html: Option<String>,
    pub alt_readings: Vec<String>,
    pub plain_readings: Vec<String>,
    pub errors: Vec<String>,
}

/// 複数項目のルビ解決・HTML変換・親文字一致検証を Rust 側で一括実行する
#[tauri::command]
pub fn analyze_entries_ruby(items: Vec<EntryRubyInput>) -> Vec<EntryRubyAnalysis> {
    items
        .into_iter()
        .map(|item| {
            let rubies = resolve_entry_rubies(
                item.reading.as_deref(),
                &item.ruby_items,
                Some(&item.body),
            );
            let primary_ruby = rubies.first().cloned();
            let primary_reading = primary_ruby
                .as_ref()
                .map(|r| r.reading.clone())
                .unwrap_or_default();
            let primary_ruby_html = primary_ruby.as_ref().and_then(|r| {
                if r.is_ruby_notation {
                    Some(render_ruby_notation_html(&r.raw))
                } else {
                    None
                }
            });
            let plain_readings: Vec<String> = rubies.iter().map(|r| r.reading.clone()).collect();
            let alt_readings: Vec<String> = plain_readings.iter().skip(1).cloned().collect();
            let errors = validate_ruby_notation_base_texts(
                &item.lemma,
                item.reading.as_deref(),
                &item.ruby_items,
                Some(&item.body),
            );

            EntryRubyAnalysis {
                entry_id: item.entry_id,
                primary_ruby,
                primary_reading,
                primary_ruby_html,
                alt_readings,
                plain_readings,
                errors,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_heading_ruby_with_highest_priority_and_deduplicates() {
        let body = "\n# |藤野《ふじの》|京《きょう》\n\n## 概要\n本文中の|漢字《かんじ》。\n";
        let rubies = resolve_entry_rubies(
            Some("ふじのきょう"),
            &vec!["ふじの・きょう".to_string(), "とうのけい".to_string()],
            Some(body),
        );
        // 先頭見出しが最優先、同一読み（ふじのきょう）は重複除去、別読みは残る
        assert_eq!(rubies.len(), 3);
        assert_eq!(rubies[0].source, "heading");
        assert_eq!(rubies[0].reading, "ふじのきょう");
        assert!(rubies[0].is_ruby_notation);
        assert_eq!(rubies[0].base_text.as_deref(), Some("藤野京"));
        assert_eq!(
            render_ruby_notation_html(&rubies[0].raw),
            "<ruby>藤野<rt>ふじの</rt></ruby><ruby>京<rt>きょう</rt></ruby>"
        );
        assert_eq!(rubies[1].reading, "ふじの・きょう");
        assert_eq!(rubies[2].reading, "とうのけい");
    }

    #[test]
    fn ignores_non_leading_headings_and_preserves_partial_ruby_kana() {
        let body = "## |見出し2《みだし》\n本文。";
        assert_eq!(extract_heading_ruby(body), None);

        let partial = "|王立《おうりつ》エルディア|魔導学園《まどうがくえん》";
        assert_eq!(extract_plain_reading(partial), "おうりつエルディアまどうがくえん");
        assert_eq!(strip_ruby(partial), "王立エルディア魔導学園");
    }

    #[test]
    fn validates_base_text_mismatch_and_brackets_in_lemma() {
        let errors = validate_ruby_notation_base_texts(
            "藤野京",
            None,
            &vec!["|藤原《ふじわら》|京《きょう》".to_string()],
            None,
        );
        assert_eq!(errors.len(), 1);
        assert!(errors[0].contains("一致しません"));

        // 素の読みはエラーにならない
        let plain_ok = validate_ruby_notation_base_texts("藤野京", Some("ふじのきょう"), &[], None);
        assert!(plain_ok.is_empty());

        // 題名自体にルビ記法相当の《》が含まれていても strip_ruby 同士で比較される
        let title_with_ruby = validate_ruby_notation_base_texts(
            "|境界《きょうかい》の書",
            None,
            &vec!["|境界《きょうかい》の書".to_string()],
            None,
        );
        assert!(title_with_ruby.is_empty());
    }
}
