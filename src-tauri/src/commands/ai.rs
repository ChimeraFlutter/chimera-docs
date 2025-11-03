use crate::core::ai::{load_ai_config, send_ai_fix_request_sync, start_ai_service_sync, stop_ai_service_sync};
use crate::core::mermaid::create_temp_mermaid_file;
use crate::models::{AIConfig, AIFixResult};
use std::fs;

#[tauri::command]
pub async fn get_ai_config() -> Result<AIConfig, String> {
    tauri::async_runtime::spawn_blocking(move || load_ai_config())
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn start_ai_service(workspace_path: String, project_name: String) -> Result<u32, String> {
    let config = load_ai_config()?;
    tauri::async_runtime::spawn_blocking(move || start_ai_service_sync(workspace_path, project_name, config))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn fix_mermaid_with_ai(
    _workspace_path: String,
    project_name: String,
    mermaid_content: String,
    error_message: String,
) -> Result<AIFixResult, String> {
    let config = load_ai_config()?;

    // 克隆mermaid_content以避免所有权问题
    let mermaid_content_clone = mermaid_content.clone();

    // 创建临时文件保存错误的Mermaid内容
    let temp_file = tauri::async_runtime::spawn_blocking(move || {
        create_temp_mermaid_file(&mermaid_content_clone)
    })
    .await
    .map_err(|err| err.to_string())?;

    // 获取临时文件路径用于问题描述
    let temp_file_path = match &temp_file {
        Ok(path) => path.to_string_lossy().to_string(),
        Err(_) => "无法创建临时文件".to_string(),
    };

    // 构建问题描述
    let problem_description = format!(
        "请修复以下Mermaid图表的语法错误。\n\n错误信息：{}\n\n原始代码：\n```\n{}\n```\n\n临时文件路径：{}\n\n请提供修复后的完整Mermaid代码。",
        error_message,
        mermaid_content,
        temp_file_path
    );

    // 发送AI修复请求
    let result = tauri::async_runtime::spawn_blocking(move || {
        send_ai_fix_request_sync(project_name, problem_description, config)
    })
    .await
    .map_err(|err| err.to_string())??;

    // 清理临时文件
    if let Ok(temp_file_path) = temp_file {
        let _ = tauri::async_runtime::spawn_blocking(move || {
            let _ = fs::remove_file(&temp_file_path);
        }).await;
    }

    Ok(result)
}

#[tauri::command]
pub async fn stop_ai_service(project_name: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || stop_ai_service_sync(project_name))
        .await
        .map_err(|err| err.to_string())?
}
