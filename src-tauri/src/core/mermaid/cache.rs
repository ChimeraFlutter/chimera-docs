use crate::models::MermaidCacheMetadata;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

pub fn mermaid_cache_directory(
    source_file: &Path,
    workspace_root: Option<&Path>,
) -> Result<PathBuf, String> {
    if let Some(root) = workspace_root {
        if source_file.starts_with(root) {
            return Ok(root.join(".xdoc").join("caches"));
        }
    }

    // 当没有工作区根目录时，在文件所在目录创建 .xdoc/caches
    Ok(source_file
        .parent()
        .ok_or_else(|| "无法确定缓存目录".to_string())?
        .join(".xdoc")
        .join("caches"))
}

// 获取用于缓存键的相对路径
pub fn get_cache_key_path(source_file: &Path, workspace_root: Option<&Path>) -> String {
    if let Some(root) = workspace_root {
        if source_file.starts_with(root) {
            // 使用相对于工作区根目录的路径
            if let Ok(relative_path) = source_file.strip_prefix(root) {
                return relative_path.to_string_lossy().replace('\\', "/");
            }
        }
    }

    // 如果无法计算相对路径，使用文件名
    source_file
        .file_name()
        .unwrap_or_else(|| std::ffi::OsStr::new("unknown"))
        .to_string_lossy()
        .into_owned()
}

pub fn read_mermaid_cache_metadata(path: &Path) -> Result<Option<MermaidCacheMetadata>, String> {
    match fs::read(path) {
        Ok(bytes) => {
            if bytes.is_empty() {
                return Ok(None);
            }
            serde_json::from_slice(&bytes)
                .map(Some)
                .map_err(|err| err.to_string())
        }
        Err(err) => {
            if err.kind() == ErrorKind::NotFound {
                Ok(None)
            } else {
                Err(err.to_string())
            }
        }
    }
}

pub fn write_mermaid_cache_metadata(
    path: &Path,
    metadata: &MermaidCacheMetadata,
) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "无法确定缓存元数据目录".to_string())?;
    fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    let data = serde_json::to_vec_pretty(metadata).map_err(|err| err.to_string())?;
    fs::write(path, data).map_err(|err| err.to_string())
}
