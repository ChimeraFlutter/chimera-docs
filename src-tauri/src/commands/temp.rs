#[tauri::command]
pub async fn get_temp_dir() -> Result<String, String> {
    let temp_dir = std::env::temp_dir();
    Ok(temp_dir.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn get_temp_file_path(filename: String) -> Result<String, String> {
    let temp_dir = std::env::temp_dir();
    let file_path = temp_dir.join(filename);
    Ok(file_path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn write_temp_file(filename: String, content: String) -> Result<(), String> {
    use std::io::Write;

    let temp_dir = std::env::temp_dir();
    let file_path = temp_dir.join(filename);

    let mut file = std::fs::File::create(&file_path)
        .map_err(|err| format!("创建临时文件失败: {}", err))?;

    file.write_all(content.as_bytes())
        .map_err(|err| format!("写入临时文件失败: {}", err))?;

    Ok(())
}

#[tauri::command]
pub async fn read_temp_file(filename: String) -> Result<String, String> {
    let temp_dir = std::env::temp_dir();
    let file_path = temp_dir.join(filename);

    std::fs::read_to_string(&file_path)
        .map_err(|err| format!("读取临时文件失败: {}", err))
}

#[tauri::command]
pub async fn cleanup_temp_file(filename: String) -> Result<(), String> {
    let temp_dir = std::env::temp_dir();
    let file_path = temp_dir.join(filename);

    if file_path.exists() {
        std::fs::remove_file(&file_path)
            .map_err(|err| format!("删除临时文件失败: {}", err))?;
    }

    Ok(())
}
