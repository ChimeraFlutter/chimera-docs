use crate::utils::get_mmdc_config_path;
use std::fs;
use std::path::PathBuf;

/// 读取用户自定义的 mmdc 路径配置
pub fn read_custom_mmdc_path() -> Option<PathBuf> {
    if let Ok(config_path) = get_mmdc_config_path() {
        if config_path.exists() {
            if let Ok(content) = fs::read_to_string(&config_path) {
                if let Ok(config) = serde_json::from_str::<serde_json::Value>(&content) {
                    if let Some(path_str) = config.get("customMmdcPath").and_then(|v| v.as_str()) {
                        let path = PathBuf::from(path_str);
                        if path.exists() && path.is_file() {
                            println!("使用用户自定义的 mmdc 路径: {:?}", path);
                            return Some(path);
                        } else {
                            println!("用户自定义的 mmdc 路径不存在: {:?}", path);
                        }
                    }
                }
            }
        }
    }
    None
}

pub fn get_default_mermaid_cache_dir() -> Result<PathBuf, String> {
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
