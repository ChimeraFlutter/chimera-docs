use futures::channel::oneshot;
use serde::{Deserialize, Serialize};
use std::{
    cmp::Ordering,
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    process::Command,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::Window;
use tauri_plugin_dialog::{DialogExt, FilePath};
use which::which;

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

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct MermaidCacheMetadata {
    content_hash: String,
    rendered_at: u64,
    mmdc_version: Option<String>,
    error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MermaidRenderResult {
    svg: String,
    cache_path: String,
    from_cache: bool,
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
        let appdata =
            std::env::var("APPDATA").map_err(|_| "无法获取 APPDATA 环境变量".to_string())?;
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

fn md5_hex_bytes(data: &[u8]) -> String {
    let digest = md5::compute(data);
    format!("{:x}", digest)
}

fn md5_hex_str(value: &str) -> String {
    md5_hex_bytes(value.as_bytes())
}

fn current_timestamp() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn mermaid_cache_directory(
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
fn get_cache_key_path(source_file: &Path, workspace_root: Option<&Path>) -> String {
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

fn read_mermaid_cache_metadata(path: &Path) -> Result<Option<MermaidCacheMetadata>, String> {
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

fn write_mermaid_cache_metadata(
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

fn render_mermaid_svg_sync(
    path: PathBuf,
    workspace_root: Option<PathBuf>,
) -> Result<MermaidRenderResult, String> {
    if !path.exists() {
        return Err("文件不存在".to_string());
    }
    if !path.is_file() {
        return Err("目标不是文件".to_string());
    }

    let source_bytes = fs::read(&path).map_err(|err| format!("读取文件失败：{}", err))?;
    let content_hash = md5_hex_bytes(&source_bytes);

    // 使用相对路径或文件名生成缓存键
    let cache_key_path = get_cache_key_path(&path, workspace_root.as_ref().map(PathBuf::as_path));
    let path_hash = md5_hex_str(&cache_key_path);

    let workspace_root_ref = workspace_root.as_ref().map(PathBuf::as_path);
    let cache_dir = mermaid_cache_directory(&path, workspace_root_ref)?;
    fs::create_dir_all(&cache_dir).map_err(|err| format!("创建缓存目录失败：{}", err))?;

    let svg_path = cache_dir.join(format!("{}.svg", path_hash));
    let meta_path = cache_dir.join(format!("{}.json", path_hash));

    if let Some(metadata) = read_mermaid_cache_metadata(&meta_path)? {
        if metadata.content_hash == content_hash && metadata.error.is_none() && svg_path.exists() {
            let svg = fs::read_to_string(&svg_path)
                .map_err(|err| format!("读取缓存 SVG 失败：{}", err))?;
            return Ok(MermaidRenderResult {
                svg,
                cache_path: svg_path.to_string_lossy().to_string(),
                from_cache: true,
            });
        }
    }

    let mmdc_path = which("mmdc").map_err(|_| {
        "未检测到 mmdc 命令。请先安装 @mermaid-js/mermaid-cli（npm install -g @mermaid-js/mermaid-cli）。".to_string()
    })?;

    let version_output = Command::new(&mmdc_path)
        .arg("--version")
        .output()
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());

    let command_output = Command::new(&mmdc_path)
        .arg("-i")
        .arg(&path)
        .arg("-o")
        .arg(&svg_path)
        .output()
        .map_err(|err| format!("执行 mmdc 失败：{}", err))?;

    if !command_output.status.success() {
        let mut stderr = String::from_utf8_lossy(&command_output.stderr)
            .trim()
            .to_string();
        if stderr.is_empty() {
            stderr = "未知错误".to_string();
        }
        let metadata = MermaidCacheMetadata {
            content_hash,
            rendered_at: current_timestamp(),
            mmdc_version: version_output,
            error: Some(stderr.clone()),
        };
        let _ = write_mermaid_cache_metadata(&meta_path, &metadata);
        return Err(format!("Mermaid 渲染失败：{}", stderr));
    }

    let svg =
        fs::read_to_string(&svg_path).map_err(|err| format!("读取生成的 SVG 失败：{}", err))?;
    let metadata = MermaidCacheMetadata {
        content_hash,
        rendered_at: current_timestamp(),
        mmdc_version: version_output,
        error: None,
    };
    write_mermaid_cache_metadata(&meta_path, &metadata)?;

    Ok(MermaidRenderResult {
        svg,
        cache_path: svg_path.to_string_lossy().to_string(),
        from_cache: false,
    })
}

fn render_mermaid_from_content_sync(
    content: String,
    file_path: Option<String>,
    workspace_root: Option<PathBuf>,
) -> Result<MermaidRenderResult, String> {
    // 计算内容哈希用于缓存
    let content_bytes = content.as_bytes();
    let content_hash = md5_hex_bytes(content_bytes);

    // 使用相对路径或内容哈希来生成缓存键
    let cache_key = if let Some(ref path) = file_path {
        let path_buf = PathBuf::from(path);
        let cache_key_path = get_cache_key_path(&path_buf, workspace_root.as_ref().map(PathBuf::as_path));
        format!("content-{}-{}", md5_hex_str(&cache_key_path), &content_hash[..16])
    } else {
        format!("content-{}", &content_hash[..16])
    };

    let workspace_root_ref = workspace_root.as_ref().map(PathBuf::as_path);
    let cache_dir = if let Some(ref path) = file_path {
        let path_buf = PathBuf::from(path);
        mermaid_cache_directory(&path_buf, workspace_root_ref)?
    } else {
        // 如果没有文件路径，使用默认缓存目录
        let default_cache_dir = get_default_mermaid_cache_dir()?;
        fs::create_dir_all(&default_cache_dir).map_err(|err| format!("创建缓存目录失败：{}", err))?;
        default_cache_dir
    };

    let svg_path = cache_dir.join(format!("{}.svg", cache_key));
    let meta_path = cache_dir.join(format!("{}.json", cache_key));

    // 检查缓存
    if let Some(metadata) = read_mermaid_cache_metadata(&meta_path)? {
        if metadata.content_hash == content_hash && metadata.error.is_none() && svg_path.exists() {
            let svg = fs::read_to_string(&svg_path)
                .map_err(|err| format!("读取缓存 SVG 失败：{}", err))?;
            return Ok(MermaidRenderResult {
                svg,
                cache_path: svg_path.to_string_lossy().to_string(),
                from_cache: true,
            });
        }
    }

    // 检查 mmdc 命令
    let mmdc_path = which("mmdc").map_err(|_| {
        "未检测到 mmdc 命令。请先安装 @mermaid-js/mermaid-cli（npm install -g @mermaid-js/mermaid-cli）。".to_string()
    })?;

    let version_output = Command::new(&mmdc_path)
        .arg("--version")
        .output()
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());

    // 创建临时文件用于渲染
    let temp_dir = std::env::temp_dir();
    let temp_file = temp_dir.join(format!("mermaid_temp_{}.mmd", cache_key));

    // 写入临时文件
    fs::write(&temp_file, &content).map_err(|err| format!("写入临时文件失败：{}", err))?;

    // 使用 mmdc 渲染
    let command_output = Command::new(&mmdc_path)
        .arg("-i")
        .arg(&temp_file)
        .arg("-o")
        .arg(&svg_path)
        .output()
        .map_err(|err| format!("执行 mmdc 失败：{}", err))?;

    // 清理临时文件
    let _ = fs::remove_file(&temp_file);

    if !command_output.status.success() {
        let mut stderr = String::from_utf8_lossy(&command_output.stderr)
            .trim()
            .to_string();
        if stderr.is_empty() {
            stderr = "未知错误".to_string();
        }
        let metadata = MermaidCacheMetadata {
            content_hash,
            rendered_at: current_timestamp(),
            mmdc_version: version_output,
            error: Some(stderr.clone()),
        };
        let _ = write_mermaid_cache_metadata(&meta_path, &metadata);
        return Err(format!("Mermaid 渲染失败：{}", stderr));
    }

    // 读取生成的 SVG
    let svg = fs::read_to_string(&svg_path).map_err(|err| format!("读取生成的 SVG 失败：{}", err))?;

    // 写入缓存元数据
    let metadata = MermaidCacheMetadata {
        content_hash,
        rendered_at: current_timestamp(),
        mmdc_version: version_output,
        error: None,
    };
    write_mermaid_cache_metadata(&meta_path, &metadata)?;

    Ok(MermaidRenderResult {
        svg,
        cache_path: svg_path.to_string_lossy().to_string(),
        from_cache: false,
    })
}

fn get_default_mermaid_cache_dir() -> Result<PathBuf, String> {
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var("HOME").map_err(|_| "无法获取 HOME 环境变量".to_string())?;
        Ok(PathBuf::from(home)
            .join("Library")
            .join("Application Support")
            .join("XDoc-Typora2")
            .join("caches")
            .join("mermaid"))
    }

    #[cfg(target_os = "windows")]
    {
        let appdata = std::env::var("APPDATA").map_err(|_| "无法获取 APPDATA 环境变量".to_string())?;
        Ok(PathBuf::from(appdata)
            .join("XDoc-Typora2")
            .join("caches")
            .join("mermaid"))
    }

    #[cfg(target_os = "linux")]
    {
        let home = std::env::var("HOME").map_err(|_| "无法获取 HOME 环境变量".to_string())?;
        Ok(PathBuf::from(home)
            .join(".config")
            .join("xdoc-typora2")
            .join("caches")
            .join("mermaid"))
    }
}

#[tauri::command]
async fn check_mmdc_available() -> bool {
    which("mmdc").is_ok()
}

#[tauri::command]
async fn render_mermaid_svg(
    path: String,
    workspace_root: Option<String>,
) -> Result<MermaidRenderResult, String> {
    let root = workspace_root.and_then(|value| {
        let trimmed = value.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(PathBuf::from(trimmed))
        }
    });

    tauri::async_runtime::spawn_blocking(move || render_mermaid_svg_sync(PathBuf::from(path), root))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn render_mermaid_from_content(
    content: String,
    file_path: Option<String>,
    workspace_root: Option<String>,
) -> Result<MermaidRenderResult, String> {
    let root = workspace_root.and_then(|value| {
        let trimmed = value.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(PathBuf::from(trimmed))
        }
    });

    tauri::async_runtime::spawn_blocking(move || render_mermaid_from_content_sync(content, file_path, root))
        .await
        .map_err(|err| err.to_string())?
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
        let name = entry.file_name().to_string_lossy().trim().to_string();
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
        Ordering::Equal => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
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

fn validate_name(name: &str) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err("名称不能为空".to_string());
    }
    if name.contains('/') || name.contains('\\') {
        return Err("名称中不能包含路径分隔符".to_string());
    }
    Ok(())
}

fn ensure_directory(path: &Path) -> Result<(), String> {
    if !path.exists() {
        return Err("目标文件夹不存在".to_string());
    }
    if !path.is_dir() {
        return Err("目标路径不是文件夹".to_string());
    }
    Ok(())
}

fn copy_dir_recursive(source: &Path, target: &Path) -> Result<(), String> {
    for entry in fs::read_dir(source).map_err(|err| err.to_string())? {
        let entry = entry.map_err(|err| err.to_string())?;
        let path = entry.path();
        let metadata = entry.metadata().map_err(|err| err.to_string())?;
        let dst = target.join(entry.file_name());
        if metadata.is_dir() {
            fs::create_dir(&dst).map_err(|err| err.to_string())?;
            copy_dir_recursive(&path, &dst)?;
        } else if metadata.is_file() {
            fs::copy(&path, &dst).map_err(|err| err.to_string())?;
        }
    }
    Ok(())
}

fn create_file_sync(parent: PathBuf, name: String) -> Result<String, String> {
    validate_name(&name)?;
    ensure_directory(&parent)?;
    let target = parent.join(&name);
    if target.exists() {
        return Err("同名文件或文件夹已存在".to_string());
    }
    fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&target)
        .map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

fn create_directory_sync(parent: PathBuf, name: String) -> Result<String, String> {
    validate_name(&name)?;
    ensure_directory(&parent)?;
    let target = parent.join(&name);
    if target.exists() {
        return Err("同名文件或文件夹已存在".to_string());
    }
    fs::create_dir(&target).map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

fn delete_path_sync(path: PathBuf) -> Result<(), String> {
    if !path.exists() {
        return Err("目标路径不存在".to_string());
    }
    if path.is_dir() {
        fs::remove_dir_all(&path).map_err(|err| err.to_string())
    } else if path.is_file() {
        fs::remove_file(&path).map_err(|err| err.to_string())
    } else {
        Err("不支持的路径类型".to_string())
    }
}

fn rename_path_sync(path: PathBuf, name: String) -> Result<String, String> {
    if !path.exists() {
        return Err("目标路径不存在".to_string());
    }
    validate_name(&name)?;
    let parent = path
        .parent()
        .ok_or_else(|| "无法确定目标位置".to_string())?;
    ensure_directory(parent)?;
    let target = parent.join(&name);
    if target.exists() {
        return Err("同名文件或文件夹已存在".to_string());
    }
    fs::rename(&path, &target).map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

fn copy_path_sync(source: PathBuf, destination: PathBuf) -> Result<String, String> {
    if !source.exists() {
        return Err("源路径不存在".to_string());
    }
    ensure_directory(&destination)?;
    let name = source
        .file_name()
        .ok_or_else(|| "无法解析源名称".to_string())?
        .to_owned();
    let target = destination.join(&name);
    if target.exists() {
        return Err("目标位置已存在同名项".to_string());
    }
    if source.is_dir() {
        fs::create_dir(&target).map_err(|err| err.to_string())?;
        copy_dir_recursive(&source, &target)?;
    } else if source.is_file() {
        fs::copy(&source, &target).map_err(|err| err.to_string())?;
    } else {
        return Err("不支持的源类型".to_string());
    }
    Ok(target.to_string_lossy().to_string())
}

fn move_path_sync(source: PathBuf, destination: PathBuf) -> Result<String, String> {
    if !source.exists() {
        return Err("源路径不存在".to_string());
    }
    ensure_directory(&destination)?;
    let name = source
        .file_name()
        .ok_or_else(|| "无法解析源名称".to_string())?
        .to_owned();
    let target = destination.join(&name);
    if target.exists() {
        return Err("目标位置已存在同名项".to_string());
    }
    fs::rename(&source, &target).map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
async fn create_file(parent: String, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || create_file_sync(PathBuf::from(parent), name))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn create_directory(parent: String, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || create_directory_sync(PathBuf::from(parent), name))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn delete_path(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || delete_path_sync(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn rename_path(path: String, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || rename_path_sync(PathBuf::from(path), name))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn copy_path(source: String, destination: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        copy_path_sync(PathBuf::from(source), PathBuf::from(destination))
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn move_path(source: String, destination: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        move_path_sync(PathBuf::from(source), PathBuf::from(destination))
    })
    .await
    .map_err(|err| err.to_string())?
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
            create_file,
            create_directory,
            delete_path,
            rename_path,
            copy_path,
            move_path,
            pick_folder,
            path_info,
            load_history,
            save_history,
            render_mermaid_svg,
            render_mermaid_from_content,
            check_mmdc_available
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
