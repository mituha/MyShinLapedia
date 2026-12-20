use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, Runtime};

fn get_settings_file_path<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let config_dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("設定ディレクトリ取得失敗: {}", e))?;
    Ok(config_dir.join("settings.json"))
}

#[tauri::command]
pub fn load_settings<R: Runtime>(app: AppHandle<R>) -> Result<serde_json::Value, String> {
    let path = get_settings_file_path(&app)?;
    if !path.exists() {
        return Ok(serde_json::json!({}));
    }
    let content =
        fs::read_to_string(&path).map_err(|e| format!("設定ファイル読み込み失敗: {}", e))?;
    serde_json::from_str(&content).map_err(|e| format!("設定ファイル JSON パース失敗: {}", e))
}

#[tauri::command]
pub fn save_settings<R: Runtime>(
    app: AppHandle<R>,
    settings: serde_json::Value,
) -> Result<(), String> {
    let path = get_settings_file_path(&app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("設定ディレクトリ作成失敗: {}", e))?;
    }
    let json_str = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("設定 JSON シリアライズ失敗: {}", e))?;
    fs::write(&path, json_str).map_err(|e| format!("設定ファイル保存失敗: {}", e))
}

#[tauri::command]
pub fn reset_settings<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    let path = get_settings_file_path(&app)?;
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("設定ファイル削除失敗: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
pub fn get_settings_path<R: Runtime>(app: AppHandle<R>) -> Result<String, String> {
    let path = get_settings_file_path(&app)?;
    Ok(path.to_string_lossy().to_string())
}
