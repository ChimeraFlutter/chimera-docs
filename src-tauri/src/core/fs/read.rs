use crate::models::{EntryKind, FsEntry};
use std::cmp::Ordering;
use std::path::PathBuf;

pub fn read_directory_sync(path: PathBuf) -> Result<Vec<FsEntry>, String> {
    println!("[FS] Starting directory read operation for: {:?}", path);

    if !path.exists() {
        let error_msg = format!("目标路径不存在: {}", path.display());
        println!("[FS] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    if !path.is_dir() {
        let error_msg = format!("目标路径不是目录: {}", path.display());
        println!("[FS] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    println!("[FS] Directory exists and is valid, checking permissions...");

    // 检查目录权限
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        println!("[FS] Checking Unix directory permissions for: {:?}", path);
        match std::fs::metadata(&path) {
            Ok(metadata) => {
                let permissions = metadata.permissions();
                let mode = permissions.mode();
                println!("[FS] Directory permission mode: {:o}", mode);

                // 检查读权限 (用户读权限 = 0o400, 其他读权限 = 0o044)
                if mode & 0o444 == 0 {
                    let error_msg = format!("没有读取目录的权限: {} - 请在系统偏好设置中授予文件访问权限", path.display());
                    println!("[FS] PERMISSION ERROR: {} (mode: {:o})", error_msg, mode);
                    return Err(error_msg);
                }
                println!("[FS] Directory has read permissions (mode: {:o})", mode);
            }
            Err(err) => {
                let error_msg = format!("无法获取目录元数据: {} - {}", path.display(), err);
                println!("[FS] METADATA ERROR: {}", error_msg);
                return Err(error_msg);
            }
        }
    }

    println!("[FS] Permissions OK, attempting to read directory entries...");
    let mut entries = Vec::new();
    let iterator = std::fs::read_dir(&path).map_err(|err| {
        let error_msg = match err.kind() {
            std::io::ErrorKind::PermissionDenied => {
                format!("权限被拒绝，无法读取目录: {} - 请检查系统安全设置或重新启动应用", path.display())
            }
            std::io::ErrorKind::NotFound => {
                format!("目录不存在: {}", path.display())
            }
            _ => {
                format!("读取目录失败: {} - {}", path.display(), err)
            }
        };
        println!("[FS] READ DIR ERROR: {} (error kind: {:?})", error_msg, err.kind());
        error_msg
    })?;

    println!("[FS] Successfully opened directory, iterating entries...");
    let mut entry_count = 0;
    let mut file_count = 0;
    let mut dir_count = 0;

    for entry_result in iterator {
        let entry = match entry_result {
            Ok(entry) => {
                entry_count += 1;
                entry
            }
            Err(err) => {
                println!("[FS] WARNING: Failed to read directory entry: {}", err);
                continue;
            }
        };

        let metadata = match entry.metadata() {
            Ok(metadata) => metadata,
            Err(err) => {
                println!("[FS] WARNING: Failed to get metadata for entry {:?}: {}", entry.path(), err);
                continue;
            }
        };

        let name = entry.file_name().to_string_lossy().trim().to_string();
        let entry_path = entry.path();

        if metadata.is_dir() {
            dir_count += 1;
            println!("[FS] Found directory: {:?}", name);
            entries.push(FsEntry {
                name,
                path: entry_path.to_string_lossy().to_string(),
                kind: EntryKind::Directory,
            });
        } else if metadata.is_file() {
            file_count += 1;
            println!("[FS] Found file: {:?}", name);
            entries.push(FsEntry {
                name,
                path: entry_path.to_string_lossy().to_string(),
                kind: EntryKind::File,
            });
        }
    }

    println!("[FS] Directory scan complete: {} entries ({} files, {} directories)", entry_count, file_count, dir_count);

    entries.sort_by(|a, b| match a.kind.cmp(&b.kind) {
        Ordering::Equal => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
        other => other,
    });

    println!("[FS] Directory read operation completed successfully, returning {} entries", entries.len());
    Ok(entries)
}

pub fn read_file_sync(path: PathBuf) -> Result<String, String> {
    println!("[FS] Starting file read operation for: {:?}", path);

    if !path.exists() {
        let error_msg = format!("文件不存在: {}", path.display());
        println!("[FS] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    if path.is_dir() {
        let error_msg = format!("无法读取目录内容: {} (这是一个目录)", path.display());
        println!("[FS] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    println!("[FS] File exists and is valid, attempting to read content...");
    match std::fs::read_to_string(&path) {
        Ok(content) => {
            println!("[FS] Successfully read file: {:?} ({} bytes)", path, content.len());
            Ok(content)
        }
        Err(err) => {
            let error_msg = format!("读取文件失败: {} - {}", path.display(), err);
            println!("[FS] READ ERROR: {} (error kind: {:?})", error_msg, err.kind());
            Err(error_msg)
        }
    }
}
