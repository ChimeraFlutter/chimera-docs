use crate::core::{load_explorer_state_sync, save_explorer_state_sync};
use crate::models::ExplorerState;
use std::path::PathBuf;

/// 加载资源管理器状态
///
/// # Arguments
/// * `workspace_root` - 工作区根目录路径
///
/// # Returns
/// * `Ok(Some(ExplorerState))` - 成功加载状态
/// * `Ok(None)` - 文件不存在（首次打开）
/// * `Err(String)` - 加载失败
#[tauri::command]
pub async fn load_explorer_state(workspace_root: String) -> Result<Option<ExplorerState>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        load_explorer_state_sync(PathBuf::from(workspace_root))
    })
    .await
    .map_err(|err| err.to_string())?
}

/// 保存资源管理器状态
///
/// # Arguments
/// * `state` - 要保存的状态
///
/// # Returns
/// * `Ok(())` - 保存成功
/// * `Err(String)` - 保存失败
#[tauri::command]
pub async fn save_explorer_state(state: ExplorerState) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || save_explorer_state_sync(state))
        .await
        .map_err(|err| err.to_string())?
}
