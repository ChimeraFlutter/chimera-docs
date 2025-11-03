use crate::core::mermaid::{find_mmdc, read_custom_mmdc_path, render_mermaid_from_content_sync, render_mermaid_svg_sync};
use crate::models::MermaidRenderResult;
use crate::utils::get_mmdc_config_path;
use std::fs;
use std::path::PathBuf;
use tauri::Window;

#[tauri::command]
pub async fn check_mmdc_available() -> bool {
    find_mmdc().is_ok()
}

#[tauri::command]
pub async fn get_mmdc_path() -> Result<String, String> {
    let path = find_mmdc()?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn check_mmdc_with_shell(_app: tauri::AppHandle) -> Result<bool, String> {
    // 此函数已弃用，改为使用前端 shell 插件直接调用 mmdc
    // 保留此函数仅为了向后兼容
    Ok(check_mmdc_available().await)
}

#[tauri::command]
pub async fn render_mermaid_svg(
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
pub async fn render_mermaid_from_content(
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

/// 设置用户自定义的 mmdc 路径
#[tauri::command]
pub async fn set_custom_mmdc_path(path: String) -> Result<(), String> {
    let config_path = get_mmdc_config_path()?;

    // 验证路径是否存在且可执行
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() || !path_buf.is_file() {
        return Err("指定的路径不存在或不是文件".to_string());
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if fs::metadata(&path_buf).map(|m| m.permissions().mode() & 0o111 == 0).unwrap_or(true) {
            return Err("指定的文件不可执行".to_string());
        }
    }

    // 读取现有配置
    let mut config = if config_path.exists() {
        if let Ok(content) = fs::read_to_string(&config_path) {
            serde_json::from_str(&content).unwrap_or(serde_json::json!({}))
        } else {
            serde_json::json!({})
        }
    } else {
        serde_json::json!({})
    };

    // 设置新的路径
    config["customMmdcPath"] = serde_json::Value::String(path);

    // 写入配置文件
    fs::write(&config_path, serde_json::to_string_pretty(&config).unwrap())
        .map_err(|err| format!("写入配置文件失败: {}", err))?;

    println!("已保存用户自定义的 mmdc 路径: {:?}", config_path);
    Ok(())
}

/// 获取用户自定义的 mmdc 路径配置
#[tauri::command]
pub async fn get_custom_mmdc_path() -> Result<Option<String>, String> {
    if let Some(path) = read_custom_mmdc_path() {
        Ok(Some(path.to_string_lossy().to_string()))
    } else {
        Ok(None)
    }
}

/// 清除用户自定义的 mmdc 路径配置
#[tauri::command]
pub async fn clear_custom_mmdc_path() -> Result<(), String> {
    let config_path = get_mmdc_config_path()?;

    if config_path.exists() {
        // 读取现有配置
        let mut config = if let Ok(content) = fs::read_to_string(&config_path) {
            serde_json::from_str(&content).unwrap_or(serde_json::json!({}))
        } else {
            serde_json::json!({})
        };

        // 移除自定义路径配置
        config.as_object_mut().unwrap().remove("customMmdcPath");

        // 如果配置为空，删除配置文件
        if config.as_object().unwrap().is_empty() {
            fs::remove_file(&config_path).map_err(|err| format!("删除配置文件失败: {}", err))?;
        } else {
            // 否则写入更新后的配置
            fs::write(&config_path, serde_json::to_string_pretty(&config).unwrap())
                .map_err(|err| format!("写入配置文件失败: {}", err))?;
        }

        println!("已清除用户自定义的 mmdc 路径配置");
    }

    Ok(())
}

/// 选择 mmdc 可执行文件
#[tauri::command]
pub async fn pick_mmdc_file(window: Window) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;

    let file_path = window
        .dialog()
        .file()
        .add_filter("mmdc 可执行文件", &["mmdc"])
        .add_filter("可执行文件", &["cmd", "exe", ""])
        .set_title("选择 mmdc 可执行文件")
        .blocking_pick_file();

    match file_path {
        Some(path) => Ok(Some(path.to_string())),
        None => Ok(None),
    }
}
