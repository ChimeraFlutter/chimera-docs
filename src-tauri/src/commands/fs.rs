use crate::core::fs::{
    cleanup_just_opened_temp_log_file_sync, copy_path_sync, create_directory_sync, create_file_sync,
    create_temp_log_from_line_sync, delete_path_sync, inspect_path, move_path_sync,
    read_directory_sync, read_file_sync, rename_path_sync, write_file_sync,
};
use crate::models::{FsEntry, EntryKind};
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

#[tauri::command]
pub async fn scan_workspace(root: String) -> Result<Vec<FsEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || scan_workspace_sync(PathBuf::from(root)))
        .await
        .map_err(|err| err.to_string())?
}

/// 递归扫描工作区中的所有文件和文件夹
fn scan_workspace_sync(root: PathBuf) -> Result<Vec<FsEntry>, String> {
    let mut entries = Vec::new();
    let mut dirs_to_scan = vec![root.clone()];

    // 需要忽略的目录
    let ignore_dirs = [
        ".git",
        ".xdoc",
        "node_modules",
        ".vscode",
        ".idea",
        "target",
        "dist",
        "build",
        ".DS_Store",
    ];

    while let Some(current_dir) = dirs_to_scan.pop() {
        // 限制扫描数量，避免性能问题
        if entries.len() > 10000 {
            break;
        }

        match std::fs::read_dir(&current_dir) {
            Ok(read_dir) => {
                for entry_result in read_dir {
                    if let Ok(entry) = entry_result {
                        let path = entry.path();
                        let name = path
                            .file_name()
                            .and_then(|n| n.to_str())
                            .unwrap_or("")
                            .to_string();

                        // 跳过隐藏文件和忽略的目录
                        if name.starts_with('.') || ignore_dirs.contains(&name.as_str()) {
                            continue;
                        }

                        if let Ok(metadata) = entry.metadata() {
                            let kind = if metadata.is_dir() {
                                EntryKind::Directory
                            } else {
                                EntryKind::File
                            };

                            entries.push(FsEntry {
                                name,
                                path: path.to_string_lossy().to_string(),
                                kind,
                            });

                            // 如果是目录，加入扫描队列
                            if metadata.is_dir() {
                                dirs_to_scan.push(path);
                            }
                        }
                    }
                }
            }
            Err(_) => {
                // 忽略无法读取的目录
                continue;
            }
        }
    }

    Ok(entries)
}

/// 从指定行开始创建临时日志文件
///
/// 用于日志查看器的右键菜单功能："在新标签页中打开（从此行开始）"
/// 此命令会读取原始日志文件，从指定行开始截取到文件末尾，
/// 并在 .xdoc/temp/ 目录下创建一个临时文件。
#[tauri::command]
pub async fn create_temp_log_from_line(
    source_path: String,
    from_line: usize,
    temp_dir: String,
) -> Result<String, String> {
    println!("[COMMAND] create_temp_log_from_line called with:");
    println!("  source_path: {}", source_path);
    println!("  from_line: {}", from_line);
    println!("  temp_dir: {}", temp_dir);

    tauri::async_runtime::spawn_blocking(move || {
        create_temp_log_from_line_sync(
            PathBuf::from(source_path),
            from_line,
            PathBuf::from(temp_dir),
        )
    })
    .await
    .map_err(|err| err.to_string())?
}

/// 清理刚刚打开的临时日志文件
///
/// 特别说明：
/// 此命令专门用于清理刚刚通过 create_temp_log_from_line 命令创建的临时文件。
/// 当用户关闭包含临时日志内容的标签页时，自动调用此命令清理该标签页对应的临时文件，
/// 避免磁盘空间被大量临时文件占用。
#[tauri::command]
pub async fn cleanup_temp_log_file(temp_path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || cleanup_just_opened_temp_log_file_sync(PathBuf::from(temp_path)))
        .await
        .map_err(|err| err.to_string())?
}
