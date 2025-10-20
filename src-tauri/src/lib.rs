use futures::channel::oneshot;
use serde::{Deserialize, Serialize};
use std::{cmp::Ordering, fs, io::ErrorKind, path::{Path, PathBuf}};
use tauri::Window;
use tauri_plugin_dialog::{DialogExt, FilePath};

#[derive(Serialize, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
enum EntryKind {
    Directory,
    File,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FsEntry {
    name: String,
    path: String,
    kind: EntryKind,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct HistoryEntry {
    path: String,
    name: String,
    last_opened_at: String,
}

fn history_file_path() -> Result<PathBuf, String> {
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var("HOME").map_err(|_| "无法获取 HOME 环境变量".to_string())?;
        return Ok(PathBuf::from(home)
            .join("Library")
            .join("Application Support")
            .join("XDoc-Typora2")
            .join("history.json"));
    }

    #[cfg(target_os = "windows")]
    {
        let appdata = std::env::var("APPDATA").map_err(|_| "无法获取 APPDATA 环境变量".to_string())?;
        return Ok(PathBuf::from(appdata)
            .join("XDoc-Typora2")
            .join("history.json"));
    }

    #[cfg(target_os = "linux")]
    {
        let home = std::env::var("HOME").map_err(|_| "无法获取 HOME 环境变量".to_string())?;
        return Ok(PathBuf::from(home)
            .join(".config")
            .join("xdoctypora2")
            .join("history.json"));
    }

    #[allow(unreachable_code)]
    Err("当前平台暂不支持历史记录路径解析".to_string())
}

fn ensure_history_dir(path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        if parent.exists() {
            return Ok(());
        }
        fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    }
    Ok(())
}

fn load_history_sync() -> Result<Vec<HistoryEntry>, String> {
    let path = history_file_path()?;
    match fs::read(&path) {
        Ok(bytes) => {
            if bytes.is_empty() {
                return Ok(Vec::new());
            }
            serde_json::from_slice(&bytes).map_err(|err| err.to_string())
        }
        Err(err) => {
            if err.kind() == ErrorKind::NotFound {
                return Ok(Vec::new());
            }
            Err(err.to_string())
        }
    }
}

fn save_history_sync(entries: Vec<HistoryEntry>) -> Result<(), String> {
    let path = history_file_path()?;
    ensure_history_dir(&path)?;
    let data = serde_json::to_vec_pretty(&entries).map_err(|err| err.to_string())?;
    fs::write(&path, data).map_err(|err| err.to_string())
}

#[tauri::command]
async fn read_directory(path: String) -> Result<Vec<FsEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || read_directory_sync(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}

fn read_directory_sync(path: PathBuf) -> Result<Vec<FsEntry>, String> {
    if !path.is_dir() {
        return Err("目标路径不是目录".to_string());
    }

    let mut entries = Vec::new();
    let iterator = std::fs::read_dir(&path).map_err(|err| err.to_string())?;

    for entry_result in iterator {
        let entry = entry_result.map_err(|err| err.to_string())?;
        let metadata = entry.metadata().map_err(|err| err.to_string())?;
        let name = entry
            .file_name()
            .to_string_lossy()
            .trim()
            .to_string();
        let entry_path = entry.path();

        if metadata.is_dir() {
            entries.push(FsEntry {
                name,
                path: entry_path.to_string_lossy().to_string(),
                kind: EntryKind::Directory,
            });
        } else if metadata.is_file() {
            entries.push(FsEntry {
                name,
                path: entry_path.to_string_lossy().to_string(),
                kind: EntryKind::File,
            });
        }
    }

    entries.sort_by(|a, b| match a.kind.cmp(&b.kind) {
        Ordering::Equal => a
            .name
            .to_lowercase()
            .cmp(&b.name.to_lowercase()),
        other => other,
    });

    Ok(entries)
}

#[tauri::command]
async fn read_file(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || read_file_sync(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}

fn read_file_sync(path: PathBuf) -> Result<String, String> {
    if !path.exists() {
        return Err("文件不存在".to_string());
    }
    if path.is_dir() {
        return Err("无法读取目录内容".to_string());
    }

    std::fs::read_to_string(&path).map_err(|err| err.to_string())
}

#[tauri::command]
async fn write_file(path: String, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || write_file_sync(PathBuf::from(path), content))
        .await
        .map_err(|err| err.to_string())?
}

fn write_file_sync(path: PathBuf, content: String) -> Result<(), String> {
    if path.is_dir() {
        return Err("无法将内容写入目录".to_string());
    }

    if let Some(parent) = path.parent() {
        if !parent.exists() {
            return Err("目标文件夹不存在".to_string());
        }
    }

    let bytes = content.into_bytes();
    std::fs::write(&path, bytes).map_err(|err| err.to_string())
}

#[tauri::command]
async fn pick_folder(window: Window) -> Result<Option<String>, String> {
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
async fn path_info(path: String) -> Result<FsEntry, String> {
    tauri::async_runtime::spawn_blocking(move || inspect_path(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}

fn inspect_path(path: PathBuf) -> Result<FsEntry, String> {
    let metadata = std::fs::metadata(&path).map_err(|err| err.to_string())?;

    let kind = if metadata.is_dir() {
        EntryKind::Directory
    } else if metadata.is_file() {
        EntryKind::File
    } else {
        return Err("该路径不是文件或文件夹".to_string());
    };

    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| path.to_string_lossy().to_string());

    Ok(FsEntry {
        name,
        path: path.to_string_lossy().to_string(),
        kind,
    })
}

#[tauri::command]
async fn load_history() -> Result<Vec<HistoryEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || load_history_sync())
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn save_history(entries: Vec<HistoryEntry>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || save_history_sync(entries))
        .await
        .map_err(|err| err.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            read_directory,
            read_file,
            write_file,
            pick_folder,
            path_info,
            load_history,
            save_history
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
