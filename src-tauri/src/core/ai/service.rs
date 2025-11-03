use crate::models::AIConfig;
use std::path::PathBuf;
use std::process::Command;

// 启动AI服务
pub fn start_ai_service_sync(
    workspace_path: String,
    project_name: String,
    config: AIConfig,
) -> Result<u32, String> {
    println!("[AI Service] Starting AI service...");
    println!("[AI Service] Project: {}", project_name);
    println!("[AI Service] Workspace: {}", workspace_path);

    if !config.enabled {
        let error_msg = "AI feature is not enabled in configuration";
        println!("[AI Service] ERROR: {}", error_msg);
        return Err(error_msg.to_string());
    }

    println!("[AI Service] Validating workspace path...");
    let workspace_dir = PathBuf::from(&workspace_path);
    if !workspace_dir.exists() || !workspace_dir.is_dir() {
        let error_msg = format!("Workspace path does not exist or is not a directory: {}", workspace_path);
        println!("[AI Service] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    println!("[AI Service] Validating controller workspace...");
    let controller_dir = PathBuf::from(&config.controller_workspace);
    if !controller_dir.exists() || !controller_dir.is_dir() {
        let error_msg = format!("Claude controller workspace does not exist: {}", config.controller_workspace);
        println!("[AI Service] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    let main_script = controller_dir.join("src/main.py");
    if !main_script.exists() {
        let error_msg = format!("Main script not found: {:?}", main_script);
        println!("[AI Service] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    println!("[AI Service] Checking Python path: {}", config.python_path);
    let python_check = Command::new(&config.python_path)
        .arg("--version")
        .output();

    match python_check {
        Ok(output) => {
            let version_str = String::from_utf8_lossy(&output.stdout);
            let version = version_str.trim();
            println!("[AI Service] Python version: {}", version);
        }
        Err(err) => {
            let error_msg = format!("Python check failed: {} - Python path: {}", err, config.python_path);
            println!("[AI Service] ERROR: {}", error_msg);
            return Err(error_msg);
        }
    }

    println!("[AI Service] Starting AI service with command: python3.13 src/main.py start -w {} -t {}", workspace_path, project_name);
    let mut cmd = Command::new(&config.python_path);
    cmd.arg("src/main.py")
        .arg("start")
        .arg("-w")
        .arg(&workspace_path)
        .arg("-t")
        .arg(&project_name)
        .current_dir(&config.controller_workspace);

    match cmd.spawn() {
        Ok(child) => {
            let process_id = child.id();
            println!("[AI Service] AI service started successfully - PID: {}", process_id);
            Ok(process_id)
        }
        Err(err) => {
            let error_msg = format!("Failed to start AI service: {}", err);
            println!("[AI Service] ERROR: {}", error_msg);
            Err(error_msg)
        }
    }
}

// 停止AI服务
pub fn stop_ai_service_sync(project_name: String) -> Result<(), String> {
    println!("[AI Service] Stopping AI service for project: {}", project_name);

    // 在实现中，这里需要根据存储的进程ID来终止对应的Python进程
    // 由于Rust的安全限制，这里简化处理
    #[cfg(target_os = "macos")]
    {
        println!("[AI Service] macOS: Using pkill to terminate processes");
        let pattern = format!("python.*src/main.py.*-t {}", project_name);
        println!("[AI Service] Kill pattern: {}", pattern);

        let output = Command::new("pkill")
            .arg("-f")
            .arg(&pattern)
            .output()
            .map_err(|err| {
                let error_msg = format!("Failed to stop AI service: {}", err);
                println!("[AI Service] ERROR: {}", error_msg);
                error_msg
            })?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let error_msg = format!("Stop AI service failed: {}", stderr);
            println!("[AI Service] ERROR: {}", error_msg);
            return Err(error_msg);
        }

        println!("[AI Service] Successfully terminated AI service processes");
    }

    #[cfg(target_os = "linux")]
    {
        println!("[AI Service] Linux: Using pkill to terminate processes");
        let pattern = format!("python.*src/main.py.*-t {}", project_name);
        println!("[AI Service] Kill pattern: {}", pattern);

        let output = Command::new("pkill")
            .arg("-f")
            .arg(&pattern)
            .output()
            .map_err(|err| {
                let error_msg = format!("Failed to stop AI service: {}", err);
                println!("[AI Service] ERROR: {}", error_msg);
                error_msg
            })?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let error_msg = format!("Stop AI service failed: {}", stderr);
            println!("[AI Service] ERROR: {}", error_msg);
            return Err(error_msg);
        }

        println!("[AI Service] Successfully terminated AI service processes");
    }

    #[cfg(target_os = "windows")]
    {
        println!("[AI Service] Windows: Using taskkill to terminate processes");
        let filter = format!("WINDOWTITLE eq *-t {}", project_name);
        println!("[AI Service] Filter: {}", filter);

        let output = Command::new("taskkill")
            .arg("/F")
            .arg("/IM")
            .arg("python.exe")
            .arg("/FI")
            .arg(&filter)
            .output()
            .map_err(|err| {
                let error_msg = format!("Failed to stop AI service: {}", err);
                println!("[AI Service] ERROR: {}", error_msg);
                error_msg
            })?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let error_msg = format!("Stop AI service failed: {}", stderr);
            println!("[AI Service] ERROR: {}", error_msg);
            return Err(error_msg);
        }

        println!("[AI Service] Successfully terminated AI service processes");
    }

    println!("[AI Service] AI service stopped successfully");
    Ok(())
}
