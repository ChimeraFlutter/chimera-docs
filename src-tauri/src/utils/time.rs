use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

pub fn current_timestamp() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub fn get_file_modified_time(path: &Path) -> Result<Option<u64>, String> {
    if !path.exists() {
        return Ok(None);
    }

    let metadata = std::fs::metadata(path)
        .map_err(|err| format!("获取文件元数据失败: {}", err))?;

    let modified = metadata.modified()
        .map_err(|err| format!("获取文件修改时间失败: {}", err))?;

    let timestamp = modified.duration_since(UNIX_EPOCH)
        .map_err(|_| "文件修改时间早于系统时间".to_string())?
        .as_secs();

    Ok(Some(timestamp))
}
