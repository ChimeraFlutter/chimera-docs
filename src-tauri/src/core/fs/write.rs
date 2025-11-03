use std::path::PathBuf;

pub fn write_file_sync(path: PathBuf, content: String) -> Result<(), String> {
    println!("[FS] Starting file write operation for: {:?}", path);

    if path.is_dir() {
        let error_msg = format!("无法将内容写入目录: {} (这是一个目录)", path.display());
        println!("[FS] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    if let Some(parent) = path.parent() {
        println!("[FS] Checking parent directory: {:?}", parent);
        if !parent.exists() {
            let error_msg = format!("目标文件夹不存在: {}", parent.display());
            println!("[FS] ERROR: {}", error_msg);
            return Err(error_msg);
        }
        println!("[FS] Parent directory exists");
    }

    let content_len = content.len();
    println!("[FS] Writing {} bytes to file...", content_len);

    let bytes = content.into_bytes();
    match std::fs::write(&path, bytes) {
        Ok(_) => {
            println!("[FS] Successfully wrote {} bytes to file: {:?}", content_len, path);
            Ok(())
        }
        Err(err) => {
            let error_msg = format!("写入文件失败: {} - {}", path.display(), err);
            println!("[FS] WRITE ERROR: {} (error kind: {:?})", error_msg, err.kind());
            Err(error_msg)
        }
    }
}
