use crate::models::{AIConfig, AIFixResult};
use std::process::Command;

// 发送AI修复请求
pub fn send_ai_fix_request_sync(
    project_name: String,
    problem_description: String,
    config: AIConfig,
) -> Result<AIFixResult, String> {
    println!("[AI Fix] Sending fix request to project: {}", project_name);
    println!("[AI Fix] Problem description length: {} chars", problem_description.len());

    if !config.enabled {
        println!("[AI Fix] ERROR: AI feature is not enabled");
        return Ok(AIFixResult {
            success: false,
            fixed_content: None,
            error_message: Some("AI feature is not enabled".to_string()),
        });
    }

    println!("[AI Fix] Validating controller workspace...");
    let controller_dir = std::path::PathBuf::from(&config.controller_workspace);
    if !controller_dir.exists() {
        let error_msg = format!("Claude controller workspace does not exist: {}", config.controller_workspace);
        println!("[AI Fix] ERROR: {}", error_msg);
        return Ok(AIFixResult {
            success: false,
            fixed_content: None,
            error_message: Some(error_msg),
        });
    }

    println!("[AI Fix] Preparing command: python3.13 src/main.py send -t {} --wait --json", project_name);
    let mut cmd = Command::new(&config.python_path);
    cmd.arg("src/main.py")
        .arg("send")
        .arg("-t")
        .arg(&project_name)
        .arg(&problem_description)
        .arg("--wait")
        .arg("--json")
        .current_dir(&config.controller_workspace);

    println!("[AI Fix] Executing AI fix command...");
    let output = cmd.output()
        .map_err(|err| {
            let error_msg = format!("Failed to execute AI fix command: {}", err);
            println!("[AI Fix] ERROR: {}", error_msg);
            error_msg
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let error_msg = format!("AI service returned error: {}", stderr);
        println!("[AI Fix] ERROR: {}", error_msg);
        return Ok(AIFixResult {
            success: false,
            fixed_content: None,
            error_message: Some(error_msg),
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    println!("[AI Fix] Raw response from AI service: {}", stdout.trim());

    // 尝试解析JSON响应
    match serde_json::from_str::<serde_json::Value>(&stdout) {
        Ok(response) => {
            if let Some(fixed_content) = response.get("fixed_content").and_then(|v| v.as_str()) {
                println!("[AI Fix] Successfully parsed JSON response - fixed content length: {}", fixed_content.len());
                Ok(AIFixResult {
                    success: true,
                    fixed_content: Some(fixed_content.to_string()),
                    error_message: None,
                })
            } else {
                let error_msg = "AI response missing 'fixed_content' field";
                println!("[AI Fix] WARNING: {}", error_msg);
                Ok(AIFixResult {
                    success: false,
                    fixed_content: None,
                    error_message: Some(error_msg.to_string()),
                })
            }
        }
        Err(err) => {
            println!("[AI Fix] WARNING: Failed to parse JSON response: {}. Using raw text.", err);
            // 如果不是JSON格式，直接返回文本内容
            Ok(AIFixResult {
                success: true,
                fixed_content: Some(stdout.trim().to_string()),
                error_message: None,
            })
        }
    }
}
