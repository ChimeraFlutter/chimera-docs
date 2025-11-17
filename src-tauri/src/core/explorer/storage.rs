use crate::models::ExplorerState;
use std::fs;
use std::io::ErrorKind;
use std::path::PathBuf;

/// 资源管理器状态文件名
const STATE_FILE_NAME: &str = "explorer-state.json";

/// 获取资源管理器状态文件路径
fn get_state_path(workspace_root: &PathBuf) -> PathBuf {
    workspace_root.join(".xdoc").join(STATE_FILE_NAME)
}

/// 同步加载资源管理器状态
///
/// # Arguments
/// * `workspace_root` - 工作区根目录路径
///
/// # Returns
/// * `Ok(Some(ExplorerState))` - 成功加载状态
/// * `Ok(None)` - 文件不存在（首次打开）
/// * `Err(String)` - 读取或解析失败
pub fn load_explorer_state_sync(workspace_root: PathBuf) -> Result<Option<ExplorerState>, String> {
    let path = get_state_path(&workspace_root);

    match fs::read(&path) {
        Ok(bytes) => {
            if bytes.is_empty() {
                return Ok(None);
            }

            serde_json::from_slice(&bytes)
                .map(Some)
                .map_err(|err| format!("Failed to parse explorer state: {}", err))
        }
        Err(err) => {
            if err.kind() == ErrorKind::NotFound {
                // 文件不存在是正常情况（首次打开工作区）
                Ok(None)
            } else {
                Err(format!("Failed to read explorer state: {}", err))
            }
        }
    }
}

/// 同步保存资源管理器状态
///
/// # Arguments
/// * `state` - 要保存的状态
///
/// # Returns
/// * `Ok(())` - 保存成功
/// * `Err(String)` - 保存失败
pub fn save_explorer_state_sync(state: ExplorerState) -> Result<(), String> {
    let workspace_root = PathBuf::from(&state.workspace_root);
    let path = get_state_path(&workspace_root);

    // 确保 .xdoc 目录存在
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|err| format!("Failed to create .xdoc directory: {}", err))?;
    }

    // 序列化为 JSON（格式化输出，便于阅读）
    let data = serde_json::to_vec_pretty(&state)
        .map_err(|err| format!("Failed to serialize explorer state: {}", err))?;

    // 写入文件
    fs::write(&path, data).map_err(|err| format!("Failed to write explorer state: {}", err))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn test_load_nonexistent_state() {
        let temp_dir = TempDir::new().unwrap();
        let result = load_explorer_state_sync(temp_dir.path().to_path_buf());
        assert!(result.is_ok());
        assert!(result.unwrap().is_none());
    }

    #[test]
    fn test_save_and_load_state() {
        let temp_dir = TempDir::new().unwrap();
        let workspace_root = temp_dir.path().to_str().unwrap().to_string();

        let state = ExplorerState {
            workspace_root: workspace_root.clone(),
            expanded_paths: vec!["/src".to_string(), "/docs".to_string()],
            selected_path: Some("/src/main.rs".to_string()),
            scroll_top: 100.0,
            scroll_left: 0.0,
            last_saved_at: "2025-11-17T12:00:00Z".to_string(),
        };

        // 保存
        let save_result = save_explorer_state_sync(state.clone());
        assert!(save_result.is_ok());

        // 加载
        let load_result = load_explorer_state_sync(temp_dir.path().to_path_buf());
        assert!(load_result.is_ok());

        let loaded_state = load_result.unwrap().unwrap();
        assert_eq!(loaded_state.workspace_root, state.workspace_root);
        assert_eq!(loaded_state.expanded_paths, state.expanded_paths);
        assert_eq!(loaded_state.selected_path, state.selected_path);
        assert_eq!(loaded_state.scroll_top, state.scroll_top);
    }
}
