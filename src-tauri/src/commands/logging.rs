use crate::core::logging::get_log_file_path;
use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::process::Command;

#[tauri::command]
pub async fn get_log_file_path_for_frontend() -> Result<String, String> {
    get_log_file_path().map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn read_log_file() -> Result<String, String> {
    let log_path = get_log_file_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        if !log_path.exists() {
            return Ok("日志文件不存在".to_string());
        }

        // 只读取最后 10KB 的日志内容
        let metadata = fs::metadata(&log_path).map_err(|err| err.to_string())?;
        let file_size = metadata.len();

        if file_size == 0 {
            return Ok("日志文件为空".to_string());
        }

        let read_size = std::cmp::min(10240, file_size); // 最多读取 10KB
        let start_pos = file_size - read_size;

        let mut file = fs::OpenOptions::new()
            .read(true)
            .open(&log_path)
            .map_err(|err| err.to_string())?;

        file.seek(SeekFrom::Start(start_pos)).map_err(|err| err.to_string())?;

        let mut buffer = vec![0u8; read_size as usize];
        let bytes_read = file.read(&mut buffer).map_err(|err| err.to_string())?;

        let content = String::from_utf8_lossy(&buffer[..bytes_read]).to_string();

        // 如果不是从文件开头开始读取，去掉第一行（可能是不完整的）
        if start_pos > 0 {
            if let Some(newline_pos) = content.find('\n') {
                return Ok(content[newline_pos + 1..].to_string());
            }
        }

        Ok(content)
    }).await.map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn open_log_folder() -> Result<(), String> {
    let log_path = get_log_file_path()?;
    let log_dir = log_path.parent().ok_or_else(|| "无法获取日志目录".to_string())?;

    #[cfg(target_os = "macos")]
    {
        let output = Command::new("open")
            .arg(log_dir)
            .output()
            .map_err(|err| format!("打开日志目录失败: {}", err))?;

        if !output.status.success() {
            return Err("打开日志目录失败".to_string());
        }
    }

    #[cfg(target_os = "windows")]
    {
        let output = Command::new("explorer")
            .arg(log_dir)
            .output()
            .map_err(|err| format!("打开日志目录失败: {}", err))?;

        if !output.status.success() {
            return Err("打开日志目录失败".to_string());
        }
    }

    #[cfg(target_os = "linux")]
    {
        let output = Command::new("xdg-open")
            .arg(log_dir)
            .output()
            .map_err(|err| format!("打开日志目录失败: {}", err))?;

        if !output.status.success() {
            return Err("打开日志目录失败".to_string());
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn write_log_line(line: String) -> Result<(), String> {
    let log_path = get_log_file_path()?;

    tauri::async_runtime::spawn_blocking(move || {
        use std::fs::OpenOptions;
        use std::io::Write;

        // 确保日志目录存在
        if let Some(parent) = log_path.parent() {
            fs::create_dir_all(parent).map_err(|err| format!("创建日志目录失败: {}", err))?;
        }

        // 追加写入日志行
        let mut file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&log_path)
            .map_err(|err| format!("无法打开日志文件: {}", err))?;

        file.write_all(line.as_bytes()).map_err(|err| format!("写入日志失败: {}", err))?;
        file.write_all(b"\n").map_err(|err| format!("写入换行符失败: {}", err))?;

        Ok::<(), String>(())
    })
    .await
    .map_err(|err| err.to_string())?
}
