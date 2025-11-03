use std::path::PathBuf;

pub fn history_file_path() -> Result<PathBuf, String> {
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

/// 获取应用配置目录路径
pub fn get_config_dir() -> Result<PathBuf, String> {
    let app_dir = dirs::config_dir()
        .ok_or("无法获取配置目录")?
        .join("xdoc-typora2");

    // 确保配置目录存在
    std::fs::create_dir_all(&app_dir).map_err(|err| format!("创建配置目录失败: {}", err))?;

    Ok(app_dir)
}

/// 获取 mmdc 自定义配置文件路径
pub fn get_mmdc_config_path() -> Result<PathBuf, String> {
    let config_dir = get_config_dir()?;
    Ok(config_dir.join("mmdc_config.json"))
}
