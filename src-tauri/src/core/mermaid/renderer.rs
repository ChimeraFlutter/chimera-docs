use crate::models::{MermaidCacheMetadata, MermaidRenderResult};
use crate::utils::{current_timestamp, get_file_modified_time, md5_hex_bytes, md5_hex_str};
use super::{find_mmdc, get_cache_key_path, get_default_mermaid_cache_dir, mermaid_cache_directory, read_mermaid_cache_metadata, write_mermaid_cache_metadata};
use std::fs;
use std::path::PathBuf;
use std::process::Command;

/// 查找 Chrome/Chromium 可执行文件路径
fn find_chrome_path() -> Option<PathBuf> {
    let chrome_paths = vec![
        // macOS
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
        // Linux
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/snap/bin/chromium",
        // Windows
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    ];

    for path_str in chrome_paths {
        let path = PathBuf::from(path_str);
        if path.exists() {
            println!("[Chrome] 找到 Chrome: {:?}", path);
            return Some(path);
        }
    }
    println!("[Chrome] 未在常见路径中找到 Chrome");
    None
}

pub fn render_mermaid_svg_sync(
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

    // 获取文件的当前修改时间
    let current_file_mtime = get_file_modified_time(&path)?;

    if let Some(metadata) = read_mermaid_cache_metadata(&meta_path)? {
        // 检查文件修改时间、内容哈希和错误状态
        let file_unchanged = match (metadata.last_modified, current_file_mtime) {
            (Some(cached_mtime), Some(current_mtime)) => cached_mtime == current_mtime,
            _ => false, // 如果缺少时间戳信息，则认为文件已变更
        };

        if file_unchanged && metadata.content_hash == content_hash && metadata.error.is_none() && svg_path.exists() {
            let svg = fs::read_to_string(&svg_path)
                .map_err(|err| format!("读取缓存 SVG 失败：{}", err))?;
            return Ok(MermaidRenderResult {
                svg,
                cache_path: svg_path.to_string_lossy().to_string(),
                from_cache: true,
            });
        }
    }

    let mmdc_path = find_mmdc()?;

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
        .env("PUPPETEER_EXECUTABLE_PATH", find_chrome_path().unwrap_or_else(|| PathBuf::from("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")))
        .output()
        .map_err(|err| format!("执行 mmdc 失败：{}", err))?;

    if !command_output.status.success() {
        let stdout = String::from_utf8_lossy(&command_output.stdout).trim().to_string();
        let mut stderr = String::from_utf8_lossy(&command_output.stderr)
            .trim()
            .to_string();
        if stderr.is_empty() {
            if !stdout.is_empty() {
                stderr = stdout;
            } else {
                let exit_code = command_output.status.code().map(|c| c.to_string()).unwrap_or_else(|| "未知".to_string());
                stderr = format!(
                    "mmdc 命令执行失败（退出码：{}）。\n\
                    可能原因：\n\
                    • mmdc 未正确安装（请运行：npm install -g @mermaid-js/mermaid-cli）\n\
                    • mmdc 依赖的 Puppeteer/Chromium 未安装\n\
                    • 系统资源不足",
                    exit_code
                );
            }
        }
        let metadata = MermaidCacheMetadata {
            content_hash,
            last_modified: None,  // 不再使用文件时间戳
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
        last_modified: current_file_mtime,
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

pub fn render_mermaid_from_content_sync(
    content: String,
    file_path: Option<String>,
    workspace_root: Option<PathBuf>,
) -> Result<MermaidRenderResult, String> {
    // 记录开始渲染的详细信息
    println!("[Mermaid Render] 开始渲染 Mermaid 内容");
    if let Some(ref path) = file_path {
        println!("[Mermaid Render] 文件路径: {}", path);
        println!("[Mermaid Render] 路径字节: {:?}", path.as_bytes());
    }
    if let Some(ref root) = workspace_root {
        println!("[Mermaid Render] 工作区根目录: {:?}", root);
    }
    println!("[Mermaid Render] 内容长度: {} 字节", content.len());

    // 计算内容哈希用于缓存验证
    let content_bytes = content.as_bytes();
    let content_hash = md5_hex_bytes(content_bytes);
    println!("[Mermaid Render] 内容哈希: {}", content_hash);

    // 使用文件路径+内容组合生成缓存键
    let cache_key = if let Some(ref path) = file_path {
        // 组合：文件路径 + Mermaid 内容
        let combined = format!("{}{}", path, content);
        let key = md5_hex_str(&combined);  // 完整 MD5 哈希
        println!("[Mermaid Render] 组合键（路径+内容）: {}", key);
        key
    } else {
        // 如果没有路径，纯用内容哈希
        println!("[Mermaid Render] 使用纯内容哈希");
        content_hash.clone()
    };

    // 统一使用 .xdoc/caches/ 目录
    let cache_dir = if let Some(root) = workspace_root {
        let xdoc_cache = root.join(".xdoc/caches");
        fs::create_dir_all(&xdoc_cache)
            .map_err(|err| format!("创建缓存目录失败：{}", err))?;
        println!("[Mermaid Render] 使用工作区缓存目录: {:?}", xdoc_cache);
        xdoc_cache
    } else {
        // 如果没有工作区，使用默认缓存目录
        let default_cache_dir = get_default_mermaid_cache_dir()?;
        fs::create_dir_all(&default_cache_dir)
            .map_err(|err| format!("创建缓存目录失败：{}", err))?;
        println!("[Mermaid Render] 使用默认缓存目录: {:?}", default_cache_dir);
        default_cache_dir
    };

    let mmd_path = cache_dir.join(format!("{}.mmd", cache_key));
    let svg_path = cache_dir.join(format!("{}.svg", cache_key));
    let meta_path = cache_dir.join(format!("{}.json", cache_key));
    println!("[Mermaid Render] 缓存 MMD 路径: {:?}", mmd_path);
    println!("[Mermaid Render] 缓存 SVG 路径: {:?}", svg_path);
    println!("[Mermaid Render] 缓存元数据路径: {:?}", meta_path);

    // 检查缓存（基于内容哈希）
    if let Some(metadata) = read_mermaid_cache_metadata(&meta_path)? {
        // 只检查内容哈希（路径已在缓存键中）
        if metadata.content_hash == content_hash &&
           metadata.error.is_none() &&
           svg_path.exists() {
            println!("[Mermaid Render] ✅ 使用缓存的 SVG");
            let svg = fs::read_to_string(&svg_path)
                .map_err(|err| format!("读取缓存 SVG 失败：{}", err))?;
            return Ok(MermaidRenderResult {
                svg,
                cache_path: svg_path.to_string_lossy().to_string(),
                from_cache: true,
            });
        } else {
            println!("[Mermaid Render] 缓存失效或有错误，重新渲染");
        }
    } else {
        println!("[Mermaid Render] 无缓存，首次渲染");
    }

    // 检查 mmdc 命令
    let mmdc_path = find_mmdc()?;

    let version_output = Command::new(&mmdc_path)
        .arg("--version")
        .output()
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());

    // 保存 .mmd 文件到缓存目录
    println!("[Mermaid Render] 保存 .mmd 文件到缓存");
    fs::write(&mmd_path, &content).map_err(|err| {
        let error_msg = format!("保存缓存 mmd 文件失败：{}", err);
        println!("[Mermaid Render] ERROR: {}", error_msg);
        error_msg
    })?;
    println!("[Mermaid Render] .mmd 文件保存成功，大小: {} 字节", content.len());

    // 使用缓存的 .mmd 文件渲染
    println!("[Mermaid Render] 执行 mmdc 命令: {:?} -i {:?} -o {:?}", mmdc_path, mmd_path, svg_path);
    let command_output = Command::new(&mmdc_path)
        .arg("-i")
        .arg(&mmd_path)  // 使用缓存的 .mmd 文件
        .arg("-o")
        .arg(&svg_path)
        .env("PUPPETEER_EXECUTABLE_PATH", find_chrome_path().unwrap_or_else(|| PathBuf::from("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")))
        .output()
        .map_err(|err| {
            let error_msg = format!("执行 mmdc 失败：{}", err);
            println!("[Mermaid Render] ERROR: {}", error_msg);
            error_msg
        })?;
    println!("[Mermaid Render] mmdc 命令执行完成，状态: {:?}", command_output.status);

    if !command_output.status.success() {
        let stdout = String::from_utf8_lossy(&command_output.stdout).trim().to_string();
        let mut stderr = String::from_utf8_lossy(&command_output.stderr).trim().to_string();

        println!("[Mermaid Render] ERROR: mmdc 命令执行失败");
        println!("[Mermaid Render] 退出状态: {:?}", command_output.status);
        println!("[Mermaid Render] stdout: {}", stdout);
        println!("[Mermaid Render] stderr: {}", stderr);

        if stderr.is_empty() {
            // 优先使用 stdout 作为错误信息，否则提示 mmdc 可能未正确安装
            if !stdout.is_empty() {
                stderr = stdout.clone();
            } else {
                let exit_code = command_output.status.code().map(|c| c.to_string()).unwrap_or_else(|| "未知".to_string());
                stderr = format!(
                    "mmdc 命令执行失败（退出码：{}）。\n\
                    可能原因：\n\
                    • mmdc 未正确安装（请运行：npm install -g @mermaid-js/mermaid-cli）\n\
                    • mmdc 依赖的 Puppeteer/Chromium 未安装\n\
                    • 系统资源不足",
                    exit_code
                );
            }
        }
        let metadata = MermaidCacheMetadata {
            content_hash,
            last_modified: None,  // 不再使用文件时间戳
            rendered_at: current_timestamp(),
            mmdc_version: version_output,
            error: Some(stderr.clone()),
        };
        let _ = write_mermaid_cache_metadata(&meta_path, &metadata);
        return Err(format!("Mermaid 渲染失败：{}", stderr));
    }

    println!("[Mermaid Render] mmdc 命令执行成功");

    // 读取生成的 SVG
    let svg = fs::read_to_string(&svg_path).map_err(|err| {
        let error_msg = format!("读取生成的 SVG 失败：{}", err);
        println!("[Mermaid Render] ERROR: {}", error_msg);
        error_msg
    })?;
    println!("[Mermaid Render] SVG 文件读取成功，大小: {} 字节", svg.len());

    // 写入缓存元数据
    let metadata = MermaidCacheMetadata {
        content_hash,
        last_modified: None,  // 不再使用文件时间戳
        rendered_at: current_timestamp(),
        mmdc_version: version_output,
        error: None,
    };
    write_mermaid_cache_metadata(&meta_path, &metadata)?;
    println!("[Mermaid Render] 缓存元数据写入成功");
    println!("[Mermaid Render] ✅ 渲染完成");

    Ok(MermaidRenderResult {
        svg,
        cache_path: svg_path.to_string_lossy().to_string(),
        from_cache: false,
    })
}
