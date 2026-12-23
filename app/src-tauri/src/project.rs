use serde::Serialize;
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Component, Path, PathBuf};
use tauri::{AppHandle, Manager, Runtime};

const SHINLAPEDIA_CONFIG_FILE: &str = "shinlapedia.yaml";
const SYSTEM_RESERVED_DIR: &str = ".shinlapedia";
const SYSTEM_MANAGED_MARKER: &str = ".myshinlapedia-managed";
const MAX_SCAN_DEPTH: usize = 16;
const MAX_DISCOVER_DEPTH: usize = 6;

const EXCLUDED_SCAN_DIRS: &[&str] = &[
    "node_modules",
    "target",
    "dist",
    "events",
    "rulesets",
    "maps",
    "snapshots",
];

const EXCLUDED_NOVEL_DIRS: &[&str] = &["node_modules", "target", "dist", "build", "out"];

#[derive(Debug, Serialize)]
pub struct TextFileEntry {
    pub file_name: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
pub struct RelativeTextFileEntry {
    pub relative_path: String,
    pub file_name: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
pub struct FolderConfigEntry {
    pub dir_relative_path: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
pub struct ProjectSnapshot {
    pub workspace_path: String,
    pub settings_root_path: String,
    pub operation_mode: String,
    pub root_config_yaml: Option<String>,
    pub folder_configs: Vec<FolderConfigEntry>,
    pub entries: Vec<RelativeTextFileEntry>,
    pub events: Vec<TextFileEntry>,
    pub rulesets: Vec<TextFileEntry>,
}

#[derive(Debug, Serialize)]
pub struct SettingsRootCandidate {
    pub settings_root_path: String,
    pub relative_path: String,
}

#[derive(Debug, Serialize)]
pub struct SettingsRootDiscovery {
    pub workspace_path: String,
    /// "standalone" | "attached" | "multiple" | "none"
    pub status: String,
    pub candidates: Vec<SettingsRootCandidate>,
}

#[derive(Debug, Serialize)]
pub struct SystemCacheLocation {
    pub cache_dir: String,
    pub is_fallback: bool,
}

#[derive(Debug, Serialize)]
pub struct NovelSourceItem {
    pub relative_path: String,
    pub file_name: String,
    pub size_bytes: u64,
}

/// パスセパレータや禁止文字・トラバーサルを含まない単一ファイル名／フォルダ名かを検証する
fn validate_single_name(name: &str) -> Result<&str, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("名前が空です".to_string());
    }
    if trimmed.starts_with('.') {
        return Err(format!("隠しファイル・予約名は使用できません: {}", name));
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

/// 設定ルート配下の安全な相対パス（トラバーサル・絶対パス・隠しパス・予約名を拒否）を検証・正規化する
fn validate_safe_relative_md_path(relative_path: &str) -> Result<PathBuf, String> {
    let normalized = relative_path.replace('\\', "/");
    let trimmed = normalized.trim().trim_start_matches('/');
    if trimmed.is_empty() {
        return Err("相対パスが空です".to_string());
    }

    let mut clean = PathBuf::new();
    for comp in Path::new(trimmed).components() {
        match comp {
            Component::Normal(os_str) => {
                let seg = os_str.to_string_lossy();
                if seg.starts_with('.') {
                    return Err(format!("隠しパス・システム予約領域には書き込めません: {}", relative_path));
                }
                if seg
                    .chars()
                    .any(|c| matches!(c, ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control())
                {
                    return Err(format!("使用できない文字が含まれています: {}", relative_path));
                }
                clean.push(os_str);
            }
            _ => {
                return Err(format!("設定ルート外を参照する不正なパスです: {}", relative_path));
            }
        }
    }

    let file_name = clean
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "ファイル名が取得できません".to_string())?;
    if file_name.eq_ignore_ascii_case(SHINLAPEDIA_CONFIG_FILE) {
        return Err("shinlapedia.yaml は項目ファイルとして書き込めません".to_string());
    }
    if !file_name.to_lowercase().ends_with(".md") {
        return Err("項目ファイルは .md 拡張子である必要があります".to_string());
    }

    Ok(clean)
}

/// ワークスペース内の読み取り専用相対パス（トラバーサル拒否）を検証する
fn validate_safe_read_relative_path(relative_path: &str) -> Result<PathBuf, String> {
    let normalized = relative_path.replace('\\', "/");
    let trimmed = normalized.trim().trim_start_matches('/');
    if trimmed.is_empty() {
        return Err("相対パスが空です".to_string());
    }
    let mut clean = PathBuf::new();
    for comp in Path::new(trimmed).components() {
        match comp {
            Component::Normal(os_str) => {
                let seg = os_str.to_string_lossy();
                if seg.starts_with('.') {
                    return Err(format!("隠しファイルは参照できません: {}", relative_path));
                }
                clean.push(os_str);
            }
            _ => return Err(format!("不正な相対パスです: {}", relative_path)),
        }
    }
    Ok(clean)
}

fn is_symlink_path(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false)
}

fn is_excluded_scan_dir(name: &str) -> bool {
    name.starts_with('.') || EXCLUDED_SCAN_DIRS.iter().any(|d| d.eq_ignore_ascii_case(name))
}

fn is_excluded_novel_dir(name: &str) -> bool {
    name.starts_with('.') || EXCLUDED_NOVEL_DIRS.iter().any(|d| d.eq_ignore_ascii_case(name))
}

fn has_exclude_true_flag(yaml_text: &str) -> bool {
    yaml_text.lines().any(|line| {
        let trimmed = line.trim();
        !trimmed.starts_with('#') && (trimmed == "exclude: true" || trimmed.starts_with("exclude: true "))
    })
}

fn read_text_files_in_dir(dir: &Path, extensions: &[&str]) -> Result<Vec<TextFileEntry>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut files = Vec::new();
    let entries =
        fs::read_dir(dir).map_err(|e| format!("ディレクトリ読み込み失敗 ({}): {}", dir.display(), e))?;
    for item in entries {
        let item = item.map_err(|e| format!("エントリ取得失敗: {}", e))?;
        let path = item.path();
        if is_symlink_path(&path) || !path.is_file() {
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

fn discover_child_settings_roots(
    current_dir: &Path,
    rel_dir: &str,
    depth: usize,
    candidates: &mut Vec<SettingsRootCandidate>,
) -> Result<(), String> {
    if depth > MAX_DISCOVER_DEPTH {
        return Ok(());
    }
    let read = match fs::read_dir(current_dir) {
        Ok(r) => r,
        Err(_) => return Ok(()),
    };
    let mut subdirs: Vec<(String, PathBuf)> = Vec::new();
    for item in read.flatten() {
        let path = item.path();
        if is_symlink_path(&path) || !path.is_dir() {
            continue;
        }
        let name = item.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || EXCLUDED_NOVEL_DIRS.iter().any(|d| d.eq_ignore_ascii_case(&name)) {
            continue;
        }
        subdirs.push((name, path));
    }
    subdirs.sort_by(|a, b| a.0.cmp(&b.0));

    for (name, path) in subdirs {
        let next_rel = if rel_dir.is_empty() {
            name.clone()
        } else {
            format!("{}/{}", rel_dir, name)
        };
        if path.join(SHINLAPEDIA_CONFIG_FILE).is_file() {
            // 最も外側の shinlapedia.yaml を設定ルート候補とし、その配下のサブ設定は候補にしない
            candidates.push(SettingsRootCandidate {
                settings_root_path: path.to_string_lossy().to_string(),
                relative_path: next_rel,
            });
        } else {
            discover_child_settings_roots(&path, &next_rel, depth + 1, candidates)?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn discover_settings_roots(workspace_path: String) -> Result<SettingsRootDiscovery, String> {
    let root = PathBuf::from(&workspace_path);
    if !root.exists() || !root.is_dir() {
        return Err(format!("フォルダーが見つかりません: {}", workspace_path));
    }

    // 1. 単独形態: 開いたフォルダー直下に shinlapedia.yaml がある
    if root.join(SHINLAPEDIA_CONFIG_FILE).is_file() {
        return Ok(SettingsRootDiscovery {
            workspace_path: root.to_string_lossy().to_string(),
            status: "standalone".to_string(),
            candidates: vec![SettingsRootCandidate {
                settings_root_path: root.to_string_lossy().to_string(),
                relative_path: String::new(),
            }],
        });
    }

    // 2. 小説プロジェクト併用形態: 配下の子フォルダーに shinlapedia.yaml がある
    let mut candidates = Vec::new();
    discover_child_settings_roots(&root, "", 1, &mut candidates)?;

    let status = match candidates.len() {
        0 => "none",
        1 => "attached",
        _ => "multiple",
    };

    Ok(SettingsRootDiscovery {
        workspace_path: root.to_string_lossy().to_string(),
        status: status.to_string(),
        candidates,
    })
}

fn scan_settings_root_recursive(
    current_dir: &Path,
    rel_dir: &str,
    depth: usize,
    folder_configs: &mut Vec<FolderConfigEntry>,
    entries: &mut Vec<RelativeTextFileEntry>,
) -> Result<(), String> {
    if depth > MAX_SCAN_DEPTH {
        return Ok(());
    }

    // サブフォルダーの shinlapedia.yaml を読み込み、exclude: true なら配下をスキップ
    if !rel_dir.is_empty() {
        let cfg_path = current_dir.join(SHINLAPEDIA_CONFIG_FILE);
        if cfg_path.is_file() && !is_symlink_path(&cfg_path) {
            let content = fs::read_to_string(&cfg_path)
                .map_err(|e| format!("shinlapedia.yaml 読み込み失敗 ({}): {}", cfg_path.display(), e))?;
            let excluded = has_exclude_true_flag(&content);
            folder_configs.push(FolderConfigEntry {
                dir_relative_path: rel_dir.to_string(),
                content,
            });
            if excluded {
                return Ok(());
            }
        }
    }

    let mut items: Vec<(String, PathBuf)> = Vec::new();
    let dir_entries = fs::read_dir(current_dir)
        .map_err(|e| format!("ディレクトリ読み込み失敗 ({}): {}", current_dir.display(), e))?;
    for item in dir_entries {
        let item = item.map_err(|e| format!("エントリ取得失敗: {}", e))?;
        let name = item.file_name().to_string_lossy().to_string();
        items.push((name, item.path()));
    }
    items.sort_by(|a, b| a.0.cmp(&b.0));

    for (name, path) in items {
        if name.starts_with('.') || is_symlink_path(&path) {
            continue;
        }
        let next_rel = if rel_dir.is_empty() {
            name.clone()
        } else {
            format!("{}/{}", rel_dir, name)
        };

        if path.is_dir() {
            if is_excluded_scan_dir(&name) {
                continue;
            }
            scan_settings_root_recursive(&path, &next_rel, depth + 1, folder_configs, entries)?;
        } else if path.is_file() {
            let is_md = path
                .extension()
                .and_then(|s| s.to_str())
                .map(|ext| ext.eq_ignore_ascii_case("md"))
                .unwrap_or(false);
            if !is_md {
                continue;
            }
            let content = fs::read_to_string(&path)
                .map_err(|e| format!("ファイル読み込み失敗 ({}): {}", path.display(), e))?;
            entries.push(RelativeTextFileEntry {
                relative_path: next_rel,
                file_name: name,
                content,
            });
        }
    }

    Ok(())
}

#[tauri::command]
pub fn load_project_snapshot(
    workspace_path: String,
    settings_root_path: Option<String>,
) -> Result<ProjectSnapshot, String> {
    let workspace = PathBuf::from(&workspace_path);
    if !workspace.exists() || !workspace.is_dir() {
        return Err(format!("ワークスペースが見つかりません: {}", workspace_path));
    }

    let settings_root = match settings_root_path {
        Some(p) if !p.trim().is_empty() => PathBuf::from(p),
        _ => workspace.clone(),
    };
    if !settings_root.exists() || !settings_root.is_dir() {
        return Err(format!(
            "設定ルートフォルダーが見つかりません: {}",
            settings_root.display()
        ));
    }

    let canonical_ws = fs::canonicalize(&workspace).unwrap_or_else(|_| workspace.clone());
    let canonical_sr = fs::canonicalize(&settings_root).unwrap_or_else(|_| settings_root.clone());
    let operation_mode = if canonical_ws == canonical_sr {
        "standalone".to_string()
    } else {
        "attached".to_string()
    };

    let root_config_path = settings_root.join(SHINLAPEDIA_CONFIG_FILE);
    let root_config_yaml = if root_config_path.is_file() {
        Some(
            fs::read_to_string(&root_config_path)
                .map_err(|e| format!("shinlapedia.yaml 読み込み失敗: {}", e))?,
        )
    } else {
        None
    };

    let mut folder_configs = Vec::new();
    let mut entries = Vec::new();
    scan_settings_root_recursive(&settings_root, "", 0, &mut folder_configs, &mut entries)?;

    let events = read_text_files_in_dir(&settings_root.join("events"), &["yaml", "yml"])?;
    let rulesets = read_text_files_in_dir(&settings_root.join("rulesets"), &["yaml", "yml"])?;

    Ok(ProjectSnapshot {
        workspace_path: workspace.to_string_lossy().to_string(),
        settings_root_path: settings_root.to_string_lossy().to_string(),
        operation_mode,
        root_config_yaml,
        folder_configs,
        entries,
        events,
        rulesets,
    })
}

#[tauri::command]
pub fn write_entry_file(
    settings_root_path: String,
    relative_path: String,
    content: String,
) -> Result<(), String> {
    let safe_rel = validate_safe_relative_md_path(&relative_path)?;
    let root = PathBuf::from(&settings_root_path);
    if !root.exists() || !root.is_dir() {
        return Err(format!("設定ルートフォルダーが見つかりません: {}", settings_root_path));
    }
    if !root.join(SHINLAPEDIA_CONFIG_FILE).is_file() {
        return Err("shinlapedia.yaml が無いフォルダーには書き込めません".to_string());
    }

    let target = root.join(&safe_rel);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("親フォルダー作成失敗 ({}): {}", parent.display(), e))?;
    }
    fs::write(&target, content)
        .map_err(|e| format!("ファイル保存失敗 ({}): {}", target.display(), e))
}

#[tauri::command]
pub fn delete_entry_file(settings_root_path: String, relative_path: String) -> Result<(), String> {
    let safe_rel = validate_safe_relative_md_path(&relative_path)?;
    let root = PathBuf::from(&settings_root_path);
    if !root.join(SHINLAPEDIA_CONFIG_FILE).is_file() {
        return Err("shinlapedia.yaml が無いフォルダーのファイルは削除できません".to_string());
    }
    let target = root.join(&safe_rel);
    if target.exists() && target.is_file() {
        fs::remove_file(&target)
            .map_err(|e| format!("ファイル削除失敗 ({}): {}", target.display(), e))?;
    }
    Ok(())
}

/// 設定ルートを初期化する（folder_name: None で単独形態、Some で子フォルダー新規作成）
#[tauri::command]
pub fn init_settings_folder(
    parent_dir: String,
    folder_name: Option<String>,
    title: String,
) -> Result<String, String> {
    let parent = PathBuf::from(&parent_dir);
    if !parent.exists() || !parent.is_dir() {
        return Err(format!("保存先フォルダーが見つかりません: {}", parent_dir));
    }

    let safe_title = validate_single_name(&title)?;
    let settings_dir = match folder_name {
        Some(ref name) if !name.trim().is_empty() => {
            let safe_folder = validate_single_name(name)?;
            let dir = parent.join(safe_folder);
            if dir.exists() {
                return Err(format!("同名のフォルダーが既に存在します: {}", dir.display()));
            }
            dir
        }
        _ => {
            if parent.join(SHINLAPEDIA_CONFIG_FILE).exists() {
                return Err("このフォルダーには既に shinlapedia.yaml が存在します".to_string());
            }
            parent
        }
    };

    fs::create_dir_all(settings_dir.join("地名"))
        .map_err(|e| format!("地名フォルダー作成失敗: {}", e))?;
    fs::create_dir_all(settings_dir.join("人物"))
        .map_err(|e| format!("人物フォルダー作成失敗: {}", e))?;
    fs::create_dir_all(settings_dir.join("世界観"))
        .map_err(|e| format!("世界観フォルダー作成失敗: {}", e))?;
    fs::create_dir_all(settings_dir.join("events"))
        .map_err(|e| format!("events フォルダー作成失敗: {}", e))?;
    fs::create_dir_all(settings_dir.join("rulesets"))
        .map_err(|e| format!("rulesets フォルダー作成失敗: {}", e))?;
    fs::create_dir_all(settings_dir.join("maps"))
        .map_err(|e| format!("maps フォルダー作成失敗: {}", e))?;

    let quoted_title =
        serde_json::to_string(safe_title).map_err(|e| format!("タイトル整形失敗: {}", e))?;

    let root_yaml = format!(
        "schema_version: \"0.1\"\ntitle: {title}\nsubtitle: MyShinLapedia 世界設定プロジェクト\ndescription: {title} の世界設定データです。\ndefault_world: main\nworlds:\n  - id: main\n    name: {title}\n    description: メイン世界\n    default_calendar: 標準暦\n    rulesets: []\n    map:\n      mode: fictional\n      unit: km\n      scale: 1\ncalendars:\n  - id: 標準暦\n    name: 標準暦\n    epoch_offset: 0\n    era_label: 暦\n    negative_prefix: 紀元前\ncategoryFolders:\n  世界観: 世界観\n  地名: 地名\n  人物: 人物\n",
        title = quoted_title
    );
    fs::write(settings_dir.join(SHINLAPEDIA_CONFIG_FILE), root_yaml)
        .map_err(|e| format!("shinlapedia.yaml 作成失敗: {}", e))?;

    fs::write(
        settings_dir.join("地名").join(SHINLAPEDIA_CONFIG_FILE),
        "label: 地名・舞台\nicon: MapPin\norder: 10\ncategory: 地名\ntagGroups:\n  - location\n",
    )
    .map_err(|e| format!("地名/shinlapedia.yaml 作成失敗: {}", e))?;

    fs::write(
        settings_dir.join("人物").join(SHINLAPEDIA_CONFIG_FILE),
        "label: 登場人物\nicon: User\norder: 20\ncategory: 人物\ntagGroups:\n  - character\n",
    )
    .map_err(|e| format!("人物/shinlapedia.yaml 作成失敗: {}", e))?;

    fs::write(
        settings_dir.join("世界観").join(SHINLAPEDIA_CONFIG_FILE),
        "label: 世界観\nicon: Globe\norder: 5\ncategory: 世界観\ntagGroups:\n  - location\n",
    )
    .map_err(|e| format!("世界観/shinlapedia.yaml 作成失敗: {}", e))?;

    let initial_entry = format!(
        "---\nid: {title}\nlemma: {title}\ntitle: {title}\nreading: \"\"\ncategory: 世界観\ntags:\n  - location\n  - 世界観\nstatus: draft\nworld: main\ncanon:\n  status: draft\n  pinned: false\n  publishable: false\nupdated_at: \"2026-12-23\"\n---\n\n## 概要\n\n{raw_name}の世界設定メモをここから書き始めてください。\n",
        title = quoted_title,
        raw_name = safe_title
    );
    fs::write(
        settings_dir.join("世界観").join(format!("{}.md", safe_title)),
        initial_entry,
    )
    .map_err(|e| format!("初期項目ファイル作成失敗: {}", e))?;

    fs::write(
        settings_dir.join("maps").join("README.md"),
        "# maps/\n\n地図タイルや GeoJSON データを配置するディレクトリです。\n",
    )
    .map_err(|e| format!("maps/README.md 作成失敗: {}", e))?;

    Ok(settings_dir.to_string_lossy().to_string())
}

#[tauri::command]
pub fn create_world_project(parent_dir: String, name: String) -> Result<String, String> {
    init_settings_folder(parent_dir, Some(name.clone()), name)
}

/// システムキャッシュディレクトリ（.shinlapedia/ または app_config 退避先）を安全に解決する
fn resolve_system_cache_dir_with_fallback(
    settings_root: &Path,
    fallback_base: &Path,
) -> Result<SystemCacheLocation, String> {
    let preferred = settings_root.join(SYSTEM_RESERVED_DIR);
    let marker = preferred.join(SYSTEM_MANAGED_MARKER);

    // 1. .shinlapedia が未存在、または管理マーカーが存在する場合はプロジェクト内を使用
    if !preferred.exists() || marker.is_file() {
        fs::create_dir_all(&preferred)
            .map_err(|e| format!("システムキャッシュ作成失敗: {}", e))?;
        if !marker.exists() {
            fs::write(&marker, "managed-by-my-shinlapedia\n")
                .map_err(|e| format!("管理マーカー作成失敗: {}", e))?;
        }
        return Ok(SystemCacheLocation {
            cache_dir: preferred.to_string_lossy().to_string(),
            is_fallback: false,
        });
    }

    // 2. ユーザーの既存 .shinlapedia（マーカー無し）がある場合は上書きせず app_config 側へ退避
    let mut hasher = DefaultHasher::new();
    settings_root.to_string_lossy().to_lowercase().hash(&mut hasher);
    let hash_hex = format!("{:016x}", hasher.finish());
    let fallback_dir = fallback_base.join("cache").join(hash_hex);
    fs::create_dir_all(&fallback_dir)
        .map_err(|e| format!("退避キャッシュディレクトリ作成失敗: {}", e))?;

    Ok(SystemCacheLocation {
        cache_dir: fallback_dir.to_string_lossy().to_string(),
        is_fallback: true,
    })
}

#[tauri::command]
pub fn resolve_system_cache_dir<R: Runtime>(
    app: AppHandle<R>,
    settings_root_path: String,
) -> Result<SystemCacheLocation, String> {
    let settings_root = PathBuf::from(&settings_root_path);
    if !settings_root.exists() || !settings_root.is_dir() {
        return Err(format!("設定ルートフォルダーが見つかりません: {}", settings_root_path));
    }
    let config_dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("app_config_dir 取得失敗: {}", e))?;
    resolve_system_cache_dir_with_fallback(&settings_root, &config_dir)
}

fn collect_novel_sources_recursive(
    current_dir: &Path,
    rel_dir: &str,
    canonical_settings_root: &Path,
    depth: usize,
    out: &mut Vec<NovelSourceItem>,
) -> Result<(), String> {
    if depth > MAX_SCAN_DEPTH {
        return Ok(());
    }
    let canonical_curr = fs::canonicalize(current_dir).unwrap_or_else(|_| current_dir.to_path_buf());
    if canonical_curr == canonical_settings_root {
        return Ok(());
    }

    let read = match fs::read_dir(current_dir) {
        Ok(r) => r,
        Err(_) => return Ok(()),
    };
    let mut items: Vec<(String, PathBuf)> = read
        .flatten()
        .map(|d| (d.file_name().to_string_lossy().to_string(), d.path()))
        .collect();
    items.sort_by(|a, b| a.0.cmp(&b.0));

    for (name, path) in items {
        if name.starts_with('.') || is_symlink_path(&path) {
            continue;
        }
        let next_rel = if rel_dir.is_empty() {
            name.clone()
        } else {
            format!("{}/{}", rel_dir, name)
        };
        if path.is_dir() {
            if is_excluded_novel_dir(&name) {
                continue;
            }
            collect_novel_sources_recursive(
                &path,
                &next_rel,
                canonical_settings_root,
                depth + 1,
                out,
            )?;
        } else if path.is_file() {
            let ext_ok = path
                .extension()
                .and_then(|s| s.to_str())
                .map(|ext| ext.eq_ignore_ascii_case("md") || ext.eq_ignore_ascii_case("txt"))
                .unwrap_or(false);
            if !ext_ok {
                continue;
            }
            let size_bytes = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
            out.push(NovelSourceItem {
                relative_path: next_rel,
                file_name: name,
                size_bytes,
            });
        }
    }
    Ok(())
}

/// 併用形態時: 設定ルート外にある小説原稿ファイル一覧を読み取り専用で列挙する
#[tauri::command]
pub fn list_novel_sources(
    workspace_path: String,
    settings_root_path: String,
) -> Result<Vec<NovelSourceItem>, String> {
    let ws = PathBuf::from(&workspace_path);
    let sr = PathBuf::from(&settings_root_path);
    if !ws.exists() || !ws.is_dir() {
        return Err(format!("ワークスペースが見つかりません: {}", workspace_path));
    }
    let canonical_ws = fs::canonicalize(&ws).unwrap_or_else(|_| ws.clone());
    let canonical_sr = fs::canonicalize(&sr).unwrap_or_else(|_| sr.clone());
    if canonical_ws == canonical_sr {
        return Ok(Vec::new());
    }

    let mut out = Vec::new();
    collect_novel_sources_recursive(&ws, "", &canonical_sr, 0, &mut out)?;
    Ok(out)
}

/// 併用形態時: 設定ルート外の小説原稿ファイルを読み取り専用で読み込む
#[tauri::command]
pub fn read_novel_source(
    workspace_path: String,
    settings_root_path: String,
    relative_path: String,
) -> Result<String, String> {
    let safe_rel = validate_safe_read_relative_path(&relative_path)?;
    let ws = PathBuf::from(&workspace_path);
    let sr = PathBuf::from(&settings_root_path);
    let target = ws.join(&safe_rel);
    if !target.is_file() {
        return Err(format!("小説ファイルが見つかりません: {}", relative_path));
    }
    let canonical_target = fs::canonicalize(&target).unwrap_or_else(|_| target.clone());
    let canonical_sr = fs::canonicalize(&sr).unwrap_or_else(|_| sr.clone());
    if canonical_target.starts_with(&canonical_sr) {
        return Err("設定ルート配下は小説ソースではなく項目として扱ってください".to_string());
    }
    fs::read_to_string(&target)
        .map_err(|e| format!("小説ファイル読み込み失敗 ({}): {}", relative_path, e))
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
    fn create_world_project_scaffolds_hierarchical_shinlapedia_structure() {
        let base = make_temp_dir("create_world_v2");
        let created_path = create_world_project(
            base.to_string_lossy().to_string(),
            "新世界テスト".to_string(),
        )
        .expect("project creation should succeed");

        let created = PathBuf::from(&created_path);
        assert!(created.join("shinlapedia.yaml").is_file());
        assert!(created.join("地名").join("shinlapedia.yaml").is_file());
        assert!(created.join("人物").join("shinlapedia.yaml").is_file());
        assert!(created.join("世界観").join("新世界テスト.md").is_file());

        // 単独形態として検出されること
        let discovery = discover_settings_roots(created_path.clone()).unwrap();
        assert_eq!(discovery.status, "standalone");

        // 同名再作成・トラバーサル拒否
        assert!(create_world_project(base.to_string_lossy().to_string(), "新世界テスト".to_string()).is_err());
        assert!(create_world_project(base.to_string_lossy().to_string(), "../evil".to_string()).is_err());

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn attached_novel_workspace_discovery_recursive_scan_and_write_guard() {
        let ws = make_temp_dir("novel_attached");
        // 小説本文エリア
        fs::create_dir_all(ws.join("chapters")).unwrap();
        fs::write(ws.join("chapters").join("01_序章.md"), "第一話の本文").unwrap();

        // 設定ルートを子フォルダー "world-settings" に作成（フォルダー名非依存）
        let sr = init_settings_folder(
            ws.to_string_lossy().to_string(),
            Some("world-settings".to_string()),
            "物語世界".to_string(),
        )
        .unwrap();

        // 隠しフォルダー .shinlapedia にファイルがあっても再帰走査から除外されること
        let sr_path = PathBuf::from(&sr);
        fs::create_dir_all(sr_path.join(".shinlapedia")).unwrap();
        fs::write(sr_path.join(".shinlapedia").join("cache.md"), "---\nid: secret\n---\n").unwrap();

        // 検出は attached かつ 1 候補のみ（配下の 地名/shinlapedia.yaml は含めない）
        let disc = discover_settings_roots(ws.to_string_lossy().to_string()).unwrap();
        assert_eq!(disc.status, "attached");
        assert_eq!(disc.candidates.len(), 1);
        assert_eq!(disc.candidates[0].relative_path, "world-settings");

        // 再帰スナップショット読み込み
        let snap = load_project_snapshot(ws.to_string_lossy().to_string(), Some(sr.clone())).unwrap();
        assert_eq!(snap.operation_mode, "attached");
        assert!(snap.root_config_yaml.is_some());
        assert_eq!(snap.folder_configs.len(), 3);
        assert!(snap.entries.iter().any(|e| e.relative_path == "世界観/物語世界.md"));
        assert!(!snap.entries.iter().any(|e| e.relative_path.contains(".shinlapedia")));

        // 設定ルート外やシステム予約領域への書き込みが拒否されること
        assert!(write_entry_file(sr.clone(), "../chapters/hack.md".to_string(), "x".to_string()).is_err());
        assert!(write_entry_file(sr.clone(), ".shinlapedia/hack.md".to_string(), "x".to_string()).is_err());
        assert!(write_entry_file(sr.clone(), "shinlapedia.yaml".to_string(), "x".to_string()).is_err());

        // 正常な相対パス書き込み
        write_entry_file(sr.clone(), "人物/テスト太郎.md".to_string(), "---\nid: テスト太郎\n---\n".to_string())
            .expect("valid write inside settings root should succeed");
        assert!(sr_path.join("人物").join("テスト太郎.md").is_file());

        // 小説ソース列挙は設定ルート配下を含まず chapters/01_序章.md のみを返すこと
        let novels = list_novel_sources(ws.to_string_lossy().to_string(), sr.clone()).unwrap();
        assert_eq!(novels.len(), 1);
        assert_eq!(novels[0].relative_path, "chapters/01_序章.md");

        let novel_text = read_novel_source(
            ws.to_string_lossy().to_string(),
            sr.clone(),
            "chapters/01_序章.md".to_string(),
        )
        .unwrap();
        assert_eq!(novel_text, "第一話の本文");

        let _ = fs::remove_dir_all(&ws);
    }

    #[test]
    fn system_cache_dir_falls_back_when_user_owns_dot_shinlapedia() {
        let sr = make_temp_dir("cache_sr");
        let fallback = make_temp_dir("cache_fallback");

        // ユーザーが先に .shinlapedia を作っている（マーカー無し）
        fs::create_dir_all(sr.join(".shinlapedia")).unwrap();
        fs::write(sr.join(".shinlapedia").join("user_file.txt"), "keep me").unwrap();

        let loc = resolve_system_cache_dir_with_fallback(&sr, &fallback).unwrap();
        assert!(loc.is_fallback);
        assert!(PathBuf::from(&loc.cache_dir).starts_with(&fallback));
        // ユーザーファイルが上書きされていないこと
        assert_eq!(
            fs::read_to_string(sr.join(".shinlapedia").join("user_file.txt")).unwrap(),
            "keep me"
        );

        // .shinlapedia が未存在の別フォルダーではプロジェクト直下を使用
        let sr2 = make_temp_dir("cache_sr_clean");
        let loc2 = resolve_system_cache_dir_with_fallback(&sr2, &fallback).unwrap();
        assert!(!loc2.is_fallback);
        assert!(sr2.join(".shinlapedia").join(SYSTEM_MANAGED_MARKER).is_file());

        let _ = fs::remove_dir_all(&sr);
        let _ = fs::remove_dir_all(&sr2);
        let _ = fs::remove_dir_all(&fallback);
    }
}
