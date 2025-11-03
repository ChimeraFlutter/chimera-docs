use std::path::Path;

pub fn validate_name(name: &str) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err("名称不能为空".to_string());
    }
    if name.contains('/') || name.contains('\\') {
        return Err("名称中不能包含路径分隔符".to_string());
    }
    Ok(())
}

pub fn ensure_directory(path: &Path) -> Result<(), String> {
    println!("[FS] Ensuring directory exists and is valid: {:?}", path);

    if !path.exists() {
        let error_msg = format!("目标文件夹不存在: {}", path.display());
        println!("[FS] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    if !path.is_dir() {
        let error_msg = format!("目标路径不是文件夹: {} (这是一个文件)", path.display());
        println!("[FS] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    println!("[FS] Directory validation passed: {:?}", path);
    Ok(())
}
