use futures::channel::oneshot;
use serde::{Deserialize, Serialize};
use std::{
    cmp::Ordering,
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    process::Command,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::Window;
use tauri_plugin_dialog::{DialogExt, FilePath};
use which::which;

#[derive(Serialize, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
enum EntryKind {
    Directory,
    File,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FsEntry {
    name: String,
    path: String,
    kind: EntryKind,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct HistoryEntry {
    path: String,
    name: String,
    last_opened_at: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct MermaidCacheMetadata {
    content_hash: String,
    rendered_at: u64,
    mmdc_version: Option<String>,
    error: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AIConfig {
    enabled: bool,
    python_path: String,
    controller_workspace: String,
    timeout: u64,
    retry_count: u32,
}

impl Default for AIConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            python_path: "python3.13".to_string(),
            controller_workspace: "/Users/mac/ClaudePilot/claude_controller_py".to_string(),
            timeout: 30000,
            retry_count: 3,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AIProject {
    workspace_path: String,
    project_name: String,
    process_id: Option<u32>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AIFixResult {
    success: bool,
    fixed_content: Option<String>,
    error_message: Option<String>,
}

use std::collections::HashMap;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MermaidRenderResult {
    svg: String,
    cache_path: String,
    from_cache: bool,
}

fn history_file_path() -> Result<PathBuf, String> {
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

fn ensure_history_dir(path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        if parent.exists() {
            return Ok(());
        }
        fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    }
    Ok(())
}

fn load_history_sync() -> Result<Vec<HistoryEntry>, String> {
    let path = history_file_path()?;
    match fs::read(&path) {
        Ok(bytes) => {
            if bytes.is_empty() {
                return Ok(Vec::new());
            }
            serde_json::from_slice(&bytes).map_err(|err| err.to_string())
        }
        Err(err) => {
            if err.kind() == ErrorKind::NotFound {
                return Ok(Vec::new());
            }
            Err(err.to_string())
        }
    }
}

fn save_history_sync(entries: Vec<HistoryEntry>) -> Result<(), String> {
    let path = history_file_path()?;
    ensure_history_dir(&path)?;
    let data = serde_json::to_vec_pretty(&entries).map_err(|err| err.to_string())?;
    fs::write(&path, data).map_err(|err| err.to_string())
}

fn md5_hex_bytes(data: &[u8]) -> String {
    let digest = md5::compute(data);
    format!("{:x}", digest)
}

fn md5_hex_str(value: &str) -> String {
    md5_hex_bytes(value.as_bytes())
}

fn current_timestamp() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn mermaid_cache_directory(
    source_file: &Path,
    workspace_root: Option<&Path>,
) -> Result<PathBuf, String> {
    if let Some(root) = workspace_root {
        if source_file.starts_with(root) {
            return Ok(root.join(".xdoc").join("caches"));
        }
    }

    // 当没有工作区根目录时，在文件所在目录创建 .xdoc/caches
    Ok(source_file
        .parent()
        .ok_or_else(|| "无法确定缓存目录".to_string())?
        .join(".xdoc")
        .join("caches"))
}

// 获取用于缓存键的相对路径
fn get_cache_key_path(source_file: &Path, workspace_root: Option<&Path>) -> String {
    if let Some(root) = workspace_root {
        if source_file.starts_with(root) {
            // 使用相对于工作区根目录的路径
            if let Ok(relative_path) = source_file.strip_prefix(root) {
                return relative_path.to_string_lossy().replace('\\', "/");
            }
        }
    }

    // 如果无法计算相对路径，使用文件名
    source_file
        .file_name()
        .unwrap_or_else(|| std::ffi::OsStr::new("unknown"))
        .to_string_lossy()
        .into_owned()
}

fn read_mermaid_cache_metadata(path: &Path) -> Result<Option<MermaidCacheMetadata>, String> {
    match fs::read(path) {
        Ok(bytes) => {
            if bytes.is_empty() {
                return Ok(None);
            }
            serde_json::from_slice(&bytes)
                .map(Some)
                .map_err(|err| err.to_string())
        }
        Err(err) => {
            if err.kind() == ErrorKind::NotFound {
                Ok(None)
            } else {
                Err(err.to_string())
            }
        }
    }
}

fn write_mermaid_cache_metadata(
    path: &Path,
    metadata: &MermaidCacheMetadata,
) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "无法确定缓存元数据目录".to_string())?;
    fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    let data = serde_json::to_vec_pretty(metadata).map_err(|err| err.to_string())?;
    fs::write(path, data).map_err(|err| err.to_string())
}

fn render_mermaid_svg_sync(
    path: PathBuf,
    workspace_root: Option<PathBuf>,
) -> Result<MermaidRenderResult, String> {
    if !path.exists() {
        return Err("文件不存在".to_string());
    }
    if !path.is_file() {
        return Err("目标不是文件".to_string());
    }

    let source_bytes = fs::read(&path).map_err(|err| format!("读取文件失败：{}", err))?;
    let content_hash = md5_hex_bytes(&source_bytes);

    // 使用相对路径或文件名生成缓存键
    let cache_key_path = get_cache_key_path(&path, workspace_root.as_ref().map(PathBuf::as_path));
    let path_hash = md5_hex_str(&cache_key_path);

    let workspace_root_ref = workspace_root.as_ref().map(PathBuf::as_path);
    let cache_dir = mermaid_cache_directory(&path, workspace_root_ref)?;
    fs::create_dir_all(&cache_dir).map_err(|err| format!("创建缓存目录失败：{}", err))?;

    let svg_path = cache_dir.join(format!("{}.svg", path_hash));
    let meta_path = cache_dir.join(format!("{}.json", path_hash));

    if let Some(metadata) = read_mermaid_cache_metadata(&meta_path)? {
        if metadata.content_hash == content_hash && metadata.error.is_none() && svg_path.exists() {
            let svg = fs::read_to_string(&svg_path)
                .map_err(|err| format!("读取缓存 SVG 失败：{}", err))?;
            return Ok(MermaidRenderResult {
                svg,
                cache_path: svg_path.to_string_lossy().to_string(),
                from_cache: true,
            });
        }
    }

    let mmdc_path = which("mmdc").map_err(|_| {
        "未检测到 mmdc 命令。请先安装 @mermaid-js/mermaid-cli（npm install -g @mermaid-js/mermaid-cli）。".to_string()
    })?;

    let version_output = Command::new(&mmdc_path)
        .arg("--version")
        .output()
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());

    let command_output = Command::new(&mmdc_path)
        .arg("-i")
        .arg(&path)
        .arg("-o")
        .arg(&svg_path)
        .output()
        .map_err(|err| format!("执行 mmdc 失败：{}", err))?;

    if !command_output.status.success() {
        let mut stderr = String::from_utf8_lossy(&command_output.stderr)
            .trim()
            .to_string();
        if stderr.is_empty() {
            stderr = "未知错误".to_string();
        }
        let metadata = MermaidCacheMetadata {
            content_hash,
            rendered_at: current_timestamp(),
            mmdc_version: version_output,
            error: Some(stderr.clone()),
        };
        let _ = write_mermaid_cache_metadata(&meta_path, &metadata);
        return Err(format!("Mermaid 渲染失败：{}", stderr));
    }

    let svg =
        fs::read_to_string(&svg_path).map_err(|err| format!("读取生成的 SVG 失败：{}", err))?;
    let metadata = MermaidCacheMetadata {
        content_hash,
        rendered_at: current_timestamp(),
        mmdc_version: version_output,
        error: None,
    };
    write_mermaid_cache_metadata(&meta_path, &metadata)?;

    Ok(MermaidRenderResult {
        svg,
        cache_path: svg_path.to_string_lossy().to_string(),
        from_cache: false,
    })
}

fn render_mermaid_from_content_sync(
    content: String,
    file_path: Option<String>,
    workspace_root: Option<PathBuf>,
) -> Result<MermaidRenderResult, String> {
    // 计算内容哈希用于缓存
    let content_bytes = content.as_bytes();
    let content_hash = md5_hex_bytes(content_bytes);

    // 使用相对路径或内容哈希来生成缓存键
    let cache_key = if let Some(ref path) = file_path {
        let path_buf = PathBuf::from(path);
        let cache_key_path = get_cache_key_path(&path_buf, workspace_root.as_ref().map(PathBuf::as_path));
        format!("content-{}-{}", md5_hex_str(&cache_key_path), &content_hash[..16])
    } else {
        format!("content-{}", &content_hash[..16])
    };

    let workspace_root_ref = workspace_root.as_ref().map(PathBuf::as_path);
    let cache_dir = if let Some(ref path) = file_path {
        let path_buf = PathBuf::from(path);
        mermaid_cache_directory(&path_buf, workspace_root_ref)?
    } else {
        // 如果没有文件路径，使用默认缓存目录
        let default_cache_dir = get_default_mermaid_cache_dir()?;
        fs::create_dir_all(&default_cache_dir).map_err(|err| format!("创建缓存目录失败：{}", err))?;
        default_cache_dir
    };

    let svg_path = cache_dir.join(format!("{}.svg", cache_key));
    let meta_path = cache_dir.join(format!("{}.json", cache_key));

    // 检查缓存
    if let Some(metadata) = read_mermaid_cache_metadata(&meta_path)? {
        if metadata.content_hash == content_hash && metadata.error.is_none() && svg_path.exists() {
            let svg = fs::read_to_string(&svg_path)
                .map_err(|err| format!("读取缓存 SVG 失败：{}", err))?;
            return Ok(MermaidRenderResult {
                svg,
                cache_path: svg_path.to_string_lossy().to_string(),
                from_cache: true,
            });
        }
    }

    // 检查 mmdc 命令
    let mmdc_path = which("mmdc").map_err(|_| {
        "未检测到 mmdc 命令。请先安装 @mermaid-js/mermaid-cli（npm install -g @mermaid-js/mermaid-cli）。".to_string()
    })?;

    let version_output = Command::new(&mmdc_path)
        .arg("--version")
        .output()
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());

    // 创建临时文件用于渲染
    let temp_dir = std::env::temp_dir();
    let temp_file = temp_dir.join(format!("mermaid_temp_{}.mmd", cache_key));

    // 写入临时文件
    fs::write(&temp_file, &content).map_err(|err| format!("写入临时文件失败：{}", err))?;

    // 使用 mmdc 渲染
    let command_output = Command::new(&mmdc_path)
        .arg("-i")
        .arg(&temp_file)
        .arg("-o")
        .arg(&svg_path)
        .output()
        .map_err(|err| format!("执行 mmdc 失败：{}", err))?;

    // 清理临时文件
    let _ = fs::remove_file(&temp_file);

    if !command_output.status.success() {
        let mut stderr = String::from_utf8_lossy(&command_output.stderr)
            .trim()
            .to_string();
        if stderr.is_empty() {
            stderr = "未知错误".to_string();
        }
        let metadata = MermaidCacheMetadata {
            content_hash,
            rendered_at: current_timestamp(),
            mmdc_version: version_output,
            error: Some(stderr.clone()),
        };
        let _ = write_mermaid_cache_metadata(&meta_path, &metadata);
        return Err(format!("Mermaid 渲染失败：{}", stderr));
    }

    // 读取生成的 SVG
    let svg = fs::read_to_string(&svg_path).map_err(|err| format!("读取生成的 SVG 失败：{}", err))?;

    // 写入缓存元数据
    let metadata = MermaidCacheMetadata {
        content_hash,
        rendered_at: current_timestamp(),
        mmdc_version: version_output,
        error: None,
    };
    write_mermaid_cache_metadata(&meta_path, &metadata)?;

    Ok(MermaidRenderResult {
        svg,
        cache_path: svg_path.to_string_lossy().to_string(),
        from_cache: false,
    })
}

fn load_ai_config() -> Result<AIConfig, String> {
    println!("[AI Config] Loading AI configuration...");
    let config_path = PathBuf::from("ai-config.json");

    if !config_path.exists() {
        println!("[AI Config] Config file not found at {:?}, using defaults", config_path);
        return Ok(AIConfig::default());
    }

    println!("[AI Config] Reading config file from {:?}", config_path);
    let config_content = fs::read_to_string(&config_path)
        .map_err(|err| {
            let error_msg = format!("Failed to read AI config file: {}", err);
            println!("[AI Config] ERROR: {}", error_msg);
            error_msg
        })?;

    println!("[AI Config] Parsing JSON configuration...");
    let config: serde_json::Value = serde_json::from_str(&config_content)
        .map_err(|err| {
            let error_msg = format!("Failed to parse AI config JSON: {}", err);
            println!("[AI Config] ERROR: {}", error_msg);
            error_msg
        })?;

    let ai_fix_config = config.get("aiFix")
        .ok_or_else(|| {
            let error_msg = "Missing 'aiFix' field in config file".to_string();
            println!("[AI Config] ERROR: {}", error_msg);
            error_msg
        })?;

    let result: AIConfig = serde_json::from_value(ai_fix_config.clone())
        .map_err(|err| {
            let error_msg = format!("Failed to convert AI config: {}", err);
            println!("[AI Config] ERROR: {}", error_msg);
            error_msg
        })?;

    println!("[AI Config] AI config loaded successfully - enabled: {}", result.enabled);
    Ok(result)
}

// 全局AI项目���理器
struct AIProjectManager {
    projects: HashMap<String, AIProject>,
}

impl AIProjectManager {
    fn new() -> Self {
        Self {
            projects: HashMap::new(),
        }
    }

    fn add_project(&mut self, workspace_path: String, project_name: String, process_id: u32) {
        let project = AIProject {
            workspace_path,
            project_name: project_name.clone(),
            process_id: Some(process_id),
        };
        self.projects.insert(project_name, project);
    }

    fn remove_project(&mut self, project_name: &str) {
        self.projects.remove(project_name);
    }

    fn get_project(&self, project_name: &str) -> Option<&AIProject> {
        self.projects.get(project_name)
    }

    fn clear_all(&mut self) {
        self.projects.clear();
    }
}

// 启动AI服务
fn start_ai_service_sync(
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

// 发送AI修复请求
fn send_ai_fix_request_sync(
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
    let controller_dir = PathBuf::from(&config.controller_workspace);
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

// 停止AI服务
fn stop_ai_service_sync(project_name: String) -> Result<(), String> {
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

// 创建临时文件
fn create_temp_mermaid_file(content: &str) -> Result<PathBuf, String> {
    let temp_dir = std::env::temp_dir();
    let timestamp = current_timestamp();
    let random_num = rand::random::<u32>();
    let filename = format!("mermaid_fix_{}_{}.mmd", timestamp, random_num);
    let temp_file = temp_dir.join(filename);

    fs::write(&temp_file, content)
        .map_err(|err| format!("创建临时文件失败：{}", err))?;

    Ok(temp_file)
}

fn get_default_mermaid_cache_dir() -> Result<PathBuf, String> {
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

#[tauri::command]
async fn check_mmdc_available() -> bool {
    which("mmdc").is_ok()
}

#[tauri::command]
async fn get_ai_config() -> Result<AIConfig, String> {
    tauri::async_runtime::spawn_blocking(move || load_ai_config())
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn start_ai_service(workspace_path: String, project_name: String) -> Result<u32, String> {
    let config = load_ai_config()?;
    tauri::async_runtime::spawn_blocking(move || start_ai_service_sync(workspace_path, project_name, config))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn fix_mermaid_with_ai(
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
async fn stop_ai_service(project_name: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || stop_ai_service_sync(project_name))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn render_mermaid_svg(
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
async fn render_mermaid_from_content(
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

#[tauri::command]
async fn read_directory(path: String) -> Result<Vec<FsEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || read_directory_sync(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}

fn read_directory_sync(path: PathBuf) -> Result<Vec<FsEntry>, String> {
    println!("[FS] Starting directory read operation for: {:?}", path);

    if !path.exists() {
        let error_msg = format!("目标路径不存在: {}", path.display());
        println!("[FS] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    if !path.is_dir() {
        let error_msg = format!("目标路径不是目录: {}", path.display());
        println!("[FS] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    println!("[FS] Directory exists and is valid, checking permissions...");

    // 检查目录权限
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        println!("[FS] Checking Unix directory permissions for: {:?}", path);
        match std::fs::metadata(&path) {
            Ok(metadata) => {
                let permissions = metadata.permissions();
                let mode = permissions.mode();
                println!("[FS] Directory permission mode: {:o}", mode);

                // 检查读权限 (用户读权限 = 0o400, 其他读权限 = 0o044)
                if mode & 0o444 == 0 {
                    let error_msg = format!("没有读取目录的权限: {} - 请在系统偏好设置中授予文件访问权限", path.display());
                    println!("[FS] PERMISSION ERROR: {} (mode: {:o})", error_msg, mode);
                    return Err(error_msg);
                }
                println!("[FS] Directory has read permissions (mode: {:o})", mode);
            }
            Err(err) => {
                let error_msg = format!("无法获取目录元数据: {} - {}", path.display(), err);
                println!("[FS] METADATA ERROR: {}", error_msg);
                return Err(error_msg);
            }
        }
    }

    println!("[FS] Permissions OK, attempting to read directory entries...");
    let mut entries = Vec::new();
    let iterator = std::fs::read_dir(&path).map_err(|err| {
        let error_msg = match err.kind() {
            std::io::ErrorKind::PermissionDenied => {
                format!("权限被拒绝，无法读取目录: {} - 请检查系统安全设置或重新启动应用", path.display())
            }
            std::io::ErrorKind::NotFound => {
                format!("目录不存在: {}", path.display())
            }
            _ => {
                format!("读取目录失败: {} - {}", path.display(), err)
            }
        };
        println!("[FS] READ DIR ERROR: {} (error kind: {:?})", error_msg, err.kind());
        error_msg
    })?;

    println!("[FS] Successfully opened directory, iterating entries...");
    let mut entry_count = 0;
    let mut file_count = 0;
    let mut dir_count = 0;

    for entry_result in iterator {
        let entry = match entry_result {
            Ok(entry) => {
                entry_count += 1;
                entry
            }
            Err(err) => {
                println!("[FS] WARNING: Failed to read directory entry: {}", err);
                continue;
            }
        };

        let metadata = match entry.metadata() {
            Ok(metadata) => metadata,
            Err(err) => {
                println!("[FS] WARNING: Failed to get metadata for entry {:?}: {}", entry.path(), err);
                continue;
            }
        };

        let name = entry.file_name().to_string_lossy().trim().to_string();
        let entry_path = entry.path();

        if metadata.is_dir() {
            dir_count += 1;
            println!("[FS] Found directory: {:?}", name);
            entries.push(FsEntry {
                name,
                path: entry_path.to_string_lossy().to_string(),
                kind: EntryKind::Directory,
            });
        } else if metadata.is_file() {
            file_count += 1;
            println!("[FS] Found file: {:?}", name);
            entries.push(FsEntry {
                name,
                path: entry_path.to_string_lossy().to_string(),
                kind: EntryKind::File,
            });
        }
    }

    println!("[FS] Directory scan complete: {} entries ({} files, {} directories)", entry_count, file_count, dir_count);

    entries.sort_by(|a, b| match a.kind.cmp(&b.kind) {
        Ordering::Equal => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
        other => other,
    });

    println!("[FS] Directory read operation completed successfully, returning {} entries", entries.len());
    Ok(entries)
}

#[tauri::command]
async fn read_file(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || read_file_sync(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}

fn read_file_sync(path: PathBuf) -> Result<String, String> {
    println!("[FS] Starting file read operation for: {:?}", path);

    if !path.exists() {
        let error_msg = format!("文件不存在: {}", path.display());
        println!("[FS] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    if path.is_dir() {
        let error_msg = format!("无法读取目录内容: {} (这是一个目录)", path.display());
        println!("[FS] ERROR: {}", error_msg);
        return Err(error_msg);
    }

    println!("[FS] File exists and is valid, attempting to read content...");
    match std::fs::read_to_string(&path) {
        Ok(content) => {
            println!("[FS] Successfully read file: {:?} ({} bytes)", path, content.len());
            Ok(content)
        }
        Err(err) => {
            let error_msg = format!("读取文件失败: {} - {}", path.display(), err);
            println!("[FS] READ ERROR: {} (error kind: {:?})", error_msg, err.kind());
            Err(error_msg)
        }
    }
}

#[tauri::command]
async fn write_file(path: String, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || write_file_sync(PathBuf::from(path), content))
        .await
        .map_err(|err| err.to_string())?
}

fn write_file_sync(path: PathBuf, content: String) -> Result<(), String> {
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

fn validate_name(name: &str) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err("名称不能为空".to_string());
    }
    if name.contains('/') || name.contains('\\') {
        return Err("名称中不能包含路径分隔符".to_string());
    }
    Ok(())
}

fn ensure_directory(path: &Path) -> Result<(), String> {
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

fn copy_dir_recursive(source: &Path, target: &Path) -> Result<(), String> {
    for entry in fs::read_dir(source).map_err(|err| err.to_string())? {
        let entry = entry.map_err(|err| err.to_string())?;
        let path = entry.path();
        let metadata = entry.metadata().map_err(|err| err.to_string())?;
        let dst = target.join(entry.file_name());
        if metadata.is_dir() {
            fs::create_dir(&dst).map_err(|err| err.to_string())?;
            copy_dir_recursive(&path, &dst)?;
        } else if metadata.is_file() {
            fs::copy(&path, &dst).map_err(|err| err.to_string())?;
        }
    }
    Ok(())
}

fn create_file_sync(parent: PathBuf, name: String) -> Result<String, String> {
    validate_name(&name)?;
    ensure_directory(&parent)?;
    let target = parent.join(&name);
    if target.exists() {
        return Err("同名文件或文件夹已存在".to_string());
    }
    fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&target)
        .map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

fn create_directory_sync(parent: PathBuf, name: String) -> Result<String, String> {
    validate_name(&name)?;
    ensure_directory(&parent)?;
    let target = parent.join(&name);
    if target.exists() {
        return Err("同名文件或文件夹已存在".to_string());
    }
    fs::create_dir(&target).map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

fn delete_path_sync(path: PathBuf) -> Result<(), String> {
    if !path.exists() {
        return Err("目标路径不存在".to_string());
    }
    if path.is_dir() {
        fs::remove_dir_all(&path).map_err(|err| err.to_string())
    } else if path.is_file() {
        fs::remove_file(&path).map_err(|err| err.to_string())
    } else {
        Err("不支持的路径类型".to_string())
    }
}

fn rename_path_sync(path: PathBuf, name: String) -> Result<String, String> {
    if !path.exists() {
        return Err("目标路径不存在".to_string());
    }
    validate_name(&name)?;
    let parent = path
        .parent()
        .ok_or_else(|| "无法确定目标位置".to_string())?;
    ensure_directory(parent)?;
    let target = parent.join(&name);
    if target.exists() {
        return Err("同名文件或文件夹已存在".to_string());
    }
    fs::rename(&path, &target).map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

fn copy_path_sync(source: PathBuf, destination: PathBuf) -> Result<String, String> {
    if !source.exists() {
        return Err("源路径不存在".to_string());
    }
    ensure_directory(&destination)?;
    let name = source
        .file_name()
        .ok_or_else(|| "无法解析源名称".to_string())?
        .to_owned();
    let target = destination.join(&name);
    if target.exists() {
        return Err("目标位置已存在同名项".to_string());
    }
    if source.is_dir() {
        fs::create_dir(&target).map_err(|err| err.to_string())?;
        copy_dir_recursive(&source, &target)?;
    } else if source.is_file() {
        fs::copy(&source, &target).map_err(|err| err.to_string())?;
    } else {
        return Err("不支持的源类型".to_string());
    }
    Ok(target.to_string_lossy().to_string())
}

fn move_path_sync(source: PathBuf, destination: PathBuf) -> Result<String, String> {
    if !source.exists() {
        return Err("源路径不存在".to_string());
    }
    ensure_directory(&destination)?;
    let name = source
        .file_name()
        .ok_or_else(|| "无法解析源名称".to_string())?
        .to_owned();
    let target = destination.join(&name);
    if target.exists() {
        return Err("目标位置已存在同名项".to_string());
    }
    fs::rename(&source, &target).map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
async fn create_file(parent: String, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || create_file_sync(PathBuf::from(parent), name))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn create_directory(parent: String, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || create_directory_sync(PathBuf::from(parent), name))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn delete_path(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || delete_path_sync(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn rename_path(path: String, name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || rename_path_sync(PathBuf::from(path), name))
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn copy_path(source: String, destination: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        copy_path_sync(PathBuf::from(source), PathBuf::from(destination))
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn move_path(source: String, destination: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        move_path_sync(PathBuf::from(source), PathBuf::from(destination))
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn pick_folder(window: Window) -> Result<Option<String>, String> {
    let (sender, receiver) = oneshot::channel();

    window
        .dialog()
        .file()
        .set_title("选择文件夹")
        .pick_folder(move |folder| {
            let selected = folder.and_then(|path| match path {
                FilePath::Path(buf) => Some(buf.to_string_lossy().to_string()),
                FilePath::Url(url) => url
                    .to_file_path()
                    .ok()
                    .map(|buf| buf.to_string_lossy().to_string()),
            });
            let _ = sender.send(selected);
        });

    receiver.await.map_err(|err| err.to_string())
}

#[tauri::command]
async fn path_info(path: String) -> Result<FsEntry, String> {
    tauri::async_runtime::spawn_blocking(move || inspect_path(PathBuf::from(path)))
        .await
        .map_err(|err| err.to_string())?
}

fn inspect_path(path: PathBuf) -> Result<FsEntry, String> {
    let metadata = std::fs::metadata(&path).map_err(|err| err.to_string())?;

    let kind = if metadata.is_dir() {
        EntryKind::Directory
    } else if metadata.is_file() {
        EntryKind::File
    } else {
        return Err("该路径不是文件或文件夹".to_string());
    };

    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| path.to_string_lossy().to_string());

    Ok(FsEntry {
        name,
        path: path.to_string_lossy().to_string(),
        kind,
    })
}

#[tauri::command]
async fn load_history() -> Result<Vec<HistoryEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || load_history_sync())
        .await
        .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn save_history(entries: Vec<HistoryEntry>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || save_history_sync(entries))
        .await
        .map_err(|err| err.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            read_directory,
            read_file,
            write_file,
            create_file,
            create_directory,
            delete_path,
            rename_path,
            copy_path,
            move_path,
            pick_folder,
            path_info,
            load_history,
            save_history,
            render_mermaid_svg,
            render_mermaid_from_content,
            check_mmdc_available,
            get_ai_config,
            start_ai_service,
            fix_mermaid_with_ai,
            stop_ai_service
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
