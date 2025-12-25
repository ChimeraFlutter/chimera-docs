// 模块声明
pub mod commands;
pub mod core;
pub mod models;
pub mod utils;

// 导入命令
use commands::*;
use core::logging::init_logging;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // 修复 PATH 环境变量（必须在最早期执行）
    // 这解决了打包后的 macOS app 无法访问 shell PATH 的问题
    if let Err(e) = fix_path_env::fix() {
        eprintln!("Warning: Failed to fix PATH environment: {}", e);
    }

    // 初始化日志系统
    if let Err(err) = init_logging() {
        eprintln!("Failed to initialize logging: {}", err);
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            // File system commands
            read_directory,
            read_file,
            write_file,
            create_file,
            create_directory,
            delete_path,
            rename_path,
            copy_path,
            move_path,
            pick_folder,
            path_info,
            scan_workspace,
            create_temp_log_from_line,
            cleanup_temp_log_file,
            // History commands
            load_history,
            save_history,
            // Explorer state commands
            load_explorer_state,
            save_explorer_state,
            // Mermaid commands
            render_mermaid_svg,
            render_mermaid_from_content,
            check_mmdc_available,
            get_mmdc_path,
            check_mmdc_with_shell,
            set_custom_mmdc_path,
            get_custom_mmdc_path,
            clear_custom_mmdc_path,
            pick_mmdc_file,
            // AI commands
            get_ai_config,
            start_ai_service,
            fix_mermaid_with_ai,
            stop_ai_service,
            // Logging commands
            get_log_file_path_for_frontend,
            read_log_file,
            open_log_folder,
            write_log_line,
            // Temp file commands
            get_temp_dir,
            get_temp_file_path,
            write_temp_file,
            read_temp_file,
            cleanup_temp_file,
            // Search commands
            search_text
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
