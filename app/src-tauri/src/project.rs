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

/// パスセパレータやトラバーサルを含まない単一ファイル名かを検証する
fn validate_single_file_name(file_name: &str) -> Result<&str, String> {
    if file_name.is_empty() {
        return Err("ファイル名が空です".to_string());
    }
    let path = Path::new(file_name);
    let mut components = path.components();
    match (components.next(), components.next()) {
        (Some(Component::Normal(_)), None) => Ok(file_name),
        _ => Err(format!("不正なファイル名です: {}", file_name)),
    }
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
