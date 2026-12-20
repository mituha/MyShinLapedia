use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Serialize)]
pub struct TextFileEntry {
    pub file_name: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
pub struct ProjectSnapshot {
    pub root_path: String,
    pub world_yaml: Option<String>,
    pub entries: Vec<TextFileEntry>,
    pub events: Vec<TextFileEntry>,
    pub rulesets: Vec<TextFileEntry>,
}

/// パスセパレータや禁止文字・トラバーサルを含まない単一ファイル名／フォルダ名かを検証する
fn validate_single_name(name: &str) -> Result<&str, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("名前が空です".to_string());
    }
    if trimmed
        .chars()
        .any(|c| matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control())
    {
        return Err(format!("使用できない文字が含まれています: {}", name));
    }
    let path = Path::new(trimmed);
    let mut components = path.components();
    match (components.next(), components.next()) {
        (Some(Component::Normal(_)), None) => Ok(trimmed),
        _ => Err(format!("不正な名前です: {}", name)),
    }
}

fn validate_single_file_name(file_name: &str) -> Result<&str, String> {
    validate_single_name(file_name).map_err(|_| format!("不正なファイル名です: {}", file_name))
}

fn read_text_files_in_dir(dir: &Path, extensions: &[&str]) -> Result<Vec<TextFileEntry>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut files = Vec::new();
    let entries = fs::read_dir(dir).map_err(|e| format!("ディレクトリ読み込み失敗 ({}): {}", dir.display(), e))?;
    for item in entries {
        let item = item.map_err(|e| format!("エントリ取得失敗: {}", e))?;
        let path = item.path();
        if !path.is_file() {
            continue;
        }
        let ext_matches = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|ext| extensions.iter().any(|e| ext.eq_ignore_ascii_case(e)))
            .unwrap_or(false);
        if !ext_matches {
            continue;
        }
        let file_name = item.file_name().to_string_lossy().to_string();
        let content = fs::read_to_string(&path)
            .map_err(|e| format!("ファイル読み込み失敗 ({}): {}", path.display(), e))?;
        files.push(TextFileEntry { file_name, content });
    }
    files.sort_by(|a, b| a.file_name.cmp(&b.file_name));
    Ok(files)
}

#[tauri::command]
pub fn load_project_snapshot(root_path: String) -> Result<ProjectSnapshot, String> {
    let root = PathBuf::from(&root_path);
    if !root.exists() || !root.is_dir() {
        return Err(format!("プロジェクトフォルダが見つかりません: {}", root_path));
    }

    let world_yaml_path = root.join("world.yaml");
    let world_yaml = if world_yaml_path.exists() {
        Some(
            fs::read_to_string(&world_yaml_path)
                .map_err(|e| format!("world.yaml 読み込み失敗: {}", e))?,
        )
    } else {
        None
    };

    let entries = read_text_files_in_dir(&root.join("entries"), &["md"])?;
    let events = read_text_files_in_dir(&root.join("events"), &["yaml", "yml"])?;
    let rulesets = read_text_files_in_dir(&root.join("rulesets"), &["yaml", "yml"])?;

    Ok(ProjectSnapshot {
        root_path: root.to_string_lossy().to_string(),
        world_yaml,
        entries,
        events,
        rulesets,
    })
}

#[tauri::command]
pub fn write_entry_file(root_path: String, file_name: String, content: String) -> Result<(), String> {
    let safe_name = validate_single_file_name(&file_name)?;
    if !safe_name.to_lowercase().ends_with(".md") {
        return Err("項目ファイルは .md 拡張子である必要があります".to_string());
    }
    let root = PathBuf::from(&root_path);
    if !root.exists() || !root.is_dir() {
        return Err(format!("プロジェクトフォルダが見つかりません: {}", root_path));
    }
    let entries_dir = root.join("entries");
    fs::create_dir_all(&entries_dir)
        .map_err(|e| format!("entries フォルダ作成失敗: {}", e))?;

    let target = entries_dir.join(safe_name);
    fs::write(&target, content).map_err(|e| format!("ファイル保存失敗 ({}): {}", target.display(), e))
}

#[tauri::command]
pub fn delete_entry_file(root_path: String, file_name: String) -> Result<(), String> {
    let safe_name = validate_single_file_name(&file_name)?;
    let target = PathBuf::from(&root_path).join("entries").join(safe_name);
    if target.exists() && target.is_file() {
        fs::remove_file(&target)
            .map_err(|e| format!("ファイル削除失敗 ({}): {}", target.display(), e))?;
    }
    Ok(())
}

#[tauri::command]
pub fn create_world_project(parent_dir: String, name: String) -> Result<String, String> {
    let safe_name = validate_single_name(&name)?;
    let parent = PathBuf::from(&parent_dir);
    if !parent.exists() || !parent.is_dir() {
        return Err(format!("保存先フォルダが見つかりません: {}", parent_dir));
    }

    let project_dir = parent.join(safe_name);
    if project_dir.exists() {
        return Err(format!("同名のフォルダが既に存在します: {}", project_dir.display()));
    }

    fs::create_dir_all(project_dir.join("entries"))
        .map_err(|e| format!("entries フォルダ作成失敗: {}", e))?;
    fs::create_dir_all(project_dir.join("events"))
        .map_err(|e| format!("events フォルダ作成失敗: {}", e))?;
    fs::create_dir_all(project_dir.join("rulesets"))
        .map_err(|e| format!("rulesets フォルダ作成失敗: {}", e))?;
    fs::create_dir_all(project_dir.join("maps"))
        .map_err(|e| format!("maps フォルダ作成失敗: {}", e))?;

    // JSON 文字列リテラルは YAML 1.2 の安全なダブルクォート表現として利用できる
    let quoted_title =
        serde_json::to_string(safe_name).map_err(|e| format!("タイトル整形失敗: {}", e))?;

    let world_yaml = format!(
        "schema_version: \"0.1\"\ntitle: {title}\nsubtitle: MyShinLapedia 世界設定プロジェクト\ndescription: {title} の世界設定データです。\ndefault_world: main\nworlds:\n  - id: main\n    name: {title}\n    description: メイン世界\n    default_calendar: 標準暦\n    rulesets: []\n    map:\n      mode: fictional\n      unit: km\n      scale: 1\ncalendars:\n  - id: 標準暦\n    name: 標準暦\n    epoch_offset: 0\n    era_label: 暦\n    negative_prefix: 紀元前\n",
        title = quoted_title
    );
    fs::write(project_dir.join("world.yaml"), world_yaml)
        .map_err(|e| format!("world.yaml 作成失敗: {}", e))?;

    let initial_entry = format!(
        "---\nid: {title}\nlemma: {title}\nreading: \"\"\ncategory: 世界観\ntags:\n  - 世界観\nstatus: draft\nworld: main\ncanon:\n  status: draft\n  pinned: false\n  publishable: false\nupdated_at: \"2026-01-01\"\n---\n\n## 概要\n\n{raw_name}の世界設定メモをここから書き始めてください。\n",
        title = quoted_title,
        raw_name = safe_name
    );
    fs::write(
        project_dir.join("entries").join(format!("{}.md", safe_name)),
        initial_entry,
    )
    .map_err(|e| format!("初期項目ファイル作成失敗: {}", e))?;

    fs::write(
        project_dir.join("maps").join("README.md"),
        "# maps/\n\n地図タイルや GeoJSON データを配置するディレクトリです。\n",
    )
    .map_err(|e| format!("maps/README.md 作成失敗: {}", e))?;

    Ok(project_dir.to_string_lossy().to_string())
}

#[tauri::command]
pub fn resolve_sample_world_path() -> Result<Option<String>, String> {
    let cwd = std::env::current_dir().map_err(|e| format!("カレントディレクトリ取得失敗: {}", e))?;
    let candidates = [
        cwd.join("templates").join("sample-world"),
        cwd.join("..").join("templates").join("sample-world"),
        cwd.join("..").join("..").join("templates").join("sample-world"),
    ];
    for c in candidates {
        if c.exists() && c.is_dir() {
            let canonical = fs::canonicalize(&c).unwrap_or(c);
            return Ok(Some(canonical.to_string_lossy().to_string()));
        }
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("my_shinlapedia_test_{}_{}", label, nanos));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn create_world_project_scaffolds_structure_and_blocks_duplicates() {
        let base = make_temp_dir("create_world");
        let created_path = create_world_project(
            base.to_string_lossy().to_string(),
            "新世界テスト".to_string(),
        )
        .expect("project creation should succeed");

        let created = PathBuf::from(&created_path);
        assert!(created.join("world.yaml").exists());
        assert!(created.join("entries").join("新世界テスト.md").exists());
        assert!(created.join("events").is_dir());
        assert!(created.join("rulesets").is_dir());
        assert!(created.join("maps").join("README.md").exists());

        // 同名再作成はエラーになること
        let dup = create_world_project(
            base.to_string_lossy().to_string(),
            "新世界テスト".to_string(),
        );
        assert!(dup.is_err());

        // トラバーサル名は拒否されること
        let bad = create_world_project(base.to_string_lossy().to_string(), "../evil".to_string());
        assert!(bad.is_err());

        let _ = fs::remove_dir_all(&base);
    }
}
