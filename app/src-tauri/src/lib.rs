mod project;
mod settings;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            project::load_project_snapshot,
            project::write_entry_file,
            project::delete_entry_file,
            project::create_world_project,
            project::resolve_sample_world_path,
            settings::load_settings,
            settings::save_settings,
            settings::reset_settings,
            settings::get_settings_path
        ])
        .run(tauri::generate_context!())
        .expect("error while running MyShinLapedia application");
}
