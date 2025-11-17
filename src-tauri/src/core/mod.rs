pub mod ai;
pub mod explorer;
pub mod fs;
pub mod history;
pub mod logging;
pub mod mermaid;

// Re-export submodules individually to avoid naming conflicts
pub use ai::{load_ai_config, send_ai_fix_request_sync, start_ai_service_sync, stop_ai_service_sync, AIProjectManager};
pub use explorer::storage::{load_explorer_state_sync, save_explorer_state_sync};
pub use fs::{
    copy_dir_recursive, copy_path_sync, create_directory_sync, create_file_sync, delete_path_sync,
    inspect_path, move_path_sync, read_directory_sync, read_file_sync, rename_path_sync,
    write_file_sync,
};
pub use history::{ensure_history_dir, load_history_sync, save_history_sync};
pub use logging::{get_log_file_path, init_logging};
pub use mermaid::{
    create_temp_mermaid_file, find_mmdc, find_node, get_cache_key_path,
    get_default_mermaid_cache_dir, mermaid_cache_directory, read_custom_mmdc_path,
    read_mermaid_cache_metadata, render_mermaid_from_content_sync, render_mermaid_svg_sync,
    write_mermaid_cache_metadata,
};
