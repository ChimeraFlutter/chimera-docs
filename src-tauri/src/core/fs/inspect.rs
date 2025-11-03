use crate::models::{EntryKind, FsEntry};
use std::path::PathBuf;

pub fn inspect_path(path: PathBuf) -> Result<FsEntry, String> {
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
