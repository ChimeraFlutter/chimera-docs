use crate::core::fs::{
    copy_path_sync, create_directory_sync, create_file_sync, delete_path_sync, inspect_path,
    move_path_sync, read_directory_sync, read_file_sync, rename_path_sync, write_file_sync,
};
use crate::models::FsEntry;
use futures::channel::oneshot;
use std::path::PathBuf;
use tauri::Window;
use tauri_plugin_dialog::{DialogExt, FilePath};

#[tauri::command]
pub async fn read_directory(path: String) -> Result<Vec<FsEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || read_directory_sync(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn read_file(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || read_file_sync(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn write_file(path: String, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || write_file_sync(PathBuf::from(path), content))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn create_file(parent: String, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || create_file_sync(PathBuf::from(parent), name))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn create_directory(parent: String, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || create_directory_sync(PathBuf::from(parent), name))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn delete_path(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || delete_path_sync(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn rename_path(path: String, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || rename_path_sync(PathBuf::from(path), name))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn copy_path(source: String, destination: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        copy_path_sync(PathBuf::from(source), PathBuf::from(destination))
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn move_path(source: String, destination: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        move_path_sync(PathBuf::from(source), PathBuf::from(destination))
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn pick_folder(window: Window) -> Result<Option<String>, String> {
    let (sender, receiver) = oneshot::channel();

    window
        .dialog()
        .file()
        .set_title("选择文件夹")
        .pick_folder(move |folder| {
            let selected = folder.and_then(|path| match path {
                FilePath::Path(buf) => Some(buf.to_string_lossy().to_string()),
                FilePath::Url(url) => url
                    .to_file_path()
                    .ok()
                    .map(|buf| buf.to_string_lossy().to_string()),
            });
            let _ = sender.send(selected);
        });

    receiver.await.map_err(|err| err.to_string())
}

#[tauri::command]
pub async fn path_info(path: String) -> Result<FsEntry, String> {
    tauri::async_runtime::spawn_blocking(move || inspect_path(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}
