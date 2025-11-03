use std::fs;
use std::path::PathBuf;
use std::process::Command;
use which::which;

/// 查找 node 命令的函数
pub fn find_node() -> Result<PathBuf, String> {
    // 首先尝试系统 PATH 查找
    if let Ok(path) = which("node") {
        println!("在系统 PATH 中找到 node: {:?}", path);
        return Ok(path);
    }

    // 常见的 node 安装路径
    let common_paths = vec![
        // macOS Homebrew paths
        "/opt/homebrew/bin/node",
        "/usr/local/bin/node",
        // Linux/Unix paths
        "/usr/bin/node",
        "/usr/local/bin/node",
        "/snap/bin/node",
        // Windows paths
        "C:\\Program Files\\nodejs\\node.exe",
        "C:\\Program Files (x86)\\nodejs\\node.exe",
    ];

    for path_str in common_paths {
        let path = PathBuf::from(path_str);
        if path.exists() && path.is_file() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if fs::metadata(&path).map(|m| m.permissions().mode() & 0o111 != 0).unwrap_or(false) {
                    return Ok(path);
                }
            }
            #[cfg(windows)]
            {
                if path.extension().and_then(|s| s.to_str()) == Some("exe") {
                    return Ok(path);
                }
            }
        }
    }

    Err(format!(
        "未找到 node 命令。mmdc 需要 node 环境才能运行。\n\
        请安装 Node.js：\n\
        • 官网下载：https://nodejs.org/\n\
        • 使用 Homebrew：brew install node\n\
        • 使用 nvm：nvm install node"
    ))
}

/// 增强的 mmdc 命令查找函数，支持多路径查找和沙箱环境
pub fn find_mmdc() -> Result<PathBuf, String> {
    use super::read_custom_mmdc_path;

    println!("正在查找 mmdc 命令...");

    // 首先检查 node 依赖
    println!("检查 node 依赖...");
    if let Err(node_error) = find_node() {
        println!("Node 检查失败: {}", node_error);
        return Err(format!("Node.js 环境缺失\n\n{}\n\nmmdc 需要 Node.js 环境才能运行。", node_error));
    }
    println!("Node.js 环境检查通过");

    // 优先使用系统 PATH 查找
    println!("优先检查系统 PATH 中的 mmdc...");
    if let Ok(path) = which("mmdc") {
        println!("✅ 在系统 PATH 中找到 mmdc: {:?}", path);
        return Ok(path);
    }
    println!("系统 PATH 中未找到 mmdc，开始检查固定路径...");

    // 然后检查用户自定义的路径
    if let Some(custom_path) = read_custom_mmdc_path() {
        println!("使用用户自定义的 mmdc 路径: {:?}", custom_path);
        return Ok(custom_path);
    }

    // 扩展的 mmdc 安装路径，适应沙箱环境
    let common_paths = vec![
        // macOS Homebrew paths (ARM64 和 Intel)
        "/opt/homebrew/bin/mmdc",
        "/usr/local/bin/mmdc",
        "/opt/homebrew/lib/node_modules/.bin/mmdc",
        "/usr/local/lib/node_modules/.bin/mmdc",
        // Linux/Unix paths
        "/usr/bin/mmdc",
        "/usr/local/bin/mmdc",
        "/snap/bin/mmdc",
        "/usr/lib/node_modules/.bin/mmdc",
        // npm global install paths (更多可能的位置)
        "/usr/local/bin/node_modules/.bin/mmdc",
        "/opt/homebrew/lib/node_modules/.bin/mmdc",
        "/home/linuxbrew/.linuxbrew/bin/mmdc",
        "/home/linuxbrew/.linuxbrew/lib/node_modules/.bin/mmdc",
        // Windows paths (will be checked on Windows systems)
        "C:\\Program Files\\nodejs\\node_modules\\.bin\\mmdc.cmd",
        "C:\\Program Files (x86)\\nodejs\\node_modules\\.bin\\mmdc.cmd",
        "%APPDATA%\\npm\\mmdc.cmd",
        "%LOCALAPPDATA%\\npm\\mmdc.cmd",
    ];

    for path_str in common_paths {
        let path = PathBuf::from(path_str);
        println!("检查路径: {:?}", path);

        if path.exists() && path.is_file() {
            println!("找到文件: {:?}", path);

            // 检查文件是否可执行
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if fs::metadata(&path).map(|m| m.permissions().mode() & 0o111 != 0).unwrap_or(false) {
                    println!("文件可执行，返回路径: {:?}", path);
                    return Ok(path);
                } else {
                    println!("文件不可执行，权限: {:?}", fs::metadata(&path).map(|m| m.permissions().mode()));
                }
            }
            #[cfg(windows)]
            {
                if path.extension().and_then(|s| s.to_str()) == Some("cmd") ||
                   path.extension().and_then(|s| s.to_str()) == Some("exe") {
                    println!("Windows 可执行文件，返回路径: {:?}", path);
                    return Ok(path);
                }
            }
        } else {
            println!("路径不存在或不是文件: {:?}", path);
        }
    }

    // 如果都找不到，尝试通过 npm 全局路径查找
    println!("尝试通过 npm 全局路径查找 mmdc...");
    if let Ok(output) = Command::new("npm").arg("root").arg("-g").output() {
        if let Ok(npm_root) = String::from_utf8(output.stdout) {
            let npm_root = npm_root.trim();
            println!("npm 全局模块路径: {}", npm_root);

            let npm_mmdc = PathBuf::from(npm_root).join(".bin/mmdc");
            println!("检查 npm 全局 mmdc 路径: {:?}", npm_mmdc);

            #[cfg(unix)]
            {
                if npm_mmdc.exists() && npm_mmdc.is_file() {
                    use std::os::unix::fs::PermissionsExt;
                    if fs::metadata(&npm_mmdc).map(|m| m.permissions().mode() & 0o111 != 0).unwrap_or(false) {
                        println!("在 npm 全局路径中找到可执行的 mmdc: {:?}", npm_mmdc);
                        return Ok(npm_mmdc);
                    }
                }
            }
            #[cfg(windows)]
            {
                let npm_mmdc_bat = npm_mmdc.with_extension("cmd");
                if npm_mmdc_bat.exists() && npm_mmdc_bat.is_file() {
                    println!("在 npm 全局路径中找到 Windows mmdc: {:?}", npm_mmdc_bat);
                    return Ok(npm_mmdc_bat);
                }
            }
        } else {
            println!("无法解析 npm 输出");
        }
    } else {
        println!("无法执行 npm root -g 命令");
    }

    // 最后尝试使用 yarn 全局路径
    println!("尝试通过 yarn 全局路径查找 mmdc...");
    if let Ok(output) = Command::new("yarn").arg("global").arg("bin").output() {
        if let Ok(yarn_bin) = String::from_utf8(output.stdout) {
            let yarn_bin = yarn_bin.trim();
            println!("yarn 全局 bin 路径: {}", yarn_bin);

            let yarn_mmdc = PathBuf::from(yarn_bin).join("mmdc");
            println!("检查 yarn 全局 mmdc 路径: {:?}", yarn_mmdc);

            if yarn_mmdc.exists() && yarn_mmdc.is_file() {
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    if fs::metadata(&yarn_mmdc).map(|m| m.permissions().mode() & 0o111 != 0).unwrap_or(false) {
                        println!("在 yarn 全局路径中找到可执行的 mmdc: {:?}", yarn_mmdc);
                        return Ok(yarn_mmdc);
                    }
                }
                #[cfg(windows)]
                {
                    if yarn_mmdc.extension().and_then(|s| s.to_str()) == Some("cmd") ||
                       yarn_mmdc.extension().and_then(|s| s.to_str()) == Some("exe") {
                        println!("在 yarn 全局路径中找到 Windows mmdc: {:?}", yarn_mmdc);
                        return Ok(yarn_mmdc);
                    }
                }
            }
        }
    }

    let error_msg = format!(
        "未找到 mmdc 命令。请确保已安装 @mermaid-js/mermaid-cli：\n\
        \n\
        安装方法：\n\
        • npm: npm install -g @mermaid-js/mermaid-cli\n\
        • yarn: yarn global add @mermaid-js/mermaid-cli\n\
        • Homebrew (macOS): brew install mermaid-cli\n\
        \n\
        如果已安装但仍然出现此错误：\n\
        1. 重启应用程序\n\
        2. 检查 mmdc 是否在系统 PATH 中\n\
        3. 尝试重新安装 Mermaid CLI\n\
        \n\
        检测到的常见路径（均不存在）:\n\
        - /opt/homebrew/bin/mmdc (macOS Homebrew ARM64)\n\
        - /usr/local/bin/mmdc (macOS Homebrew Intel)\n\
        - /usr/bin/mmdc (Linux)\n\
        - npm 全局模块目录"
    );

    println!("{}", error_msg);
    Err(error_msg)
}
