use crate::core::history::{load_history_sync, save_history_sync};
use crate::models::HistoryEntry;

#[tauri::command]
pub async fn load_history() -> Result<Vec<HistoryEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || load_history_sync())
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn save_history(entries: Vec<HistoryEntry>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || save_history_sync(entries))
        .await
        .map_err(|err| err.to_string())?
}
