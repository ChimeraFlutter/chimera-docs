use log::info;
use std::fs;
use std::io::Write;
use std::path::PathBuf;

pub fn get_log_file_path() -> Result<PathBuf, String> {
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var("HOME").map_err(|_| "无法获取 HOME 环境变量".to_string())?;
        Ok(PathBuf::from(home)
            .join("Library")
            .join("Application Support")
            .join("XDoc-Typora2")
            .join("logs")
            .join("app.log"))
    }

    #[cfg(target_os = "windows")]
    {
        let appdata = std::env::var("APPDATA").map_err(|_| "无法获取 APPDATA 环境变量".to_string())?;
        Ok(PathBuf::from(appdata)
            .join("XDoc-Typora2")
            .join("logs")
            .join("app.log"))
    }

    #[cfg(target_os = "linux")]
    {
        let home = std::env::var("HOME").map_err(|_| "无法获取 HOME 环境变量".to_string())?;
        Ok(PathBuf::from(home)
            .join(".config")
            .join("xdoc-typora2")
            .join("logs")
            .join("app.log"))
    }
}

pub fn init_logging() -> Result<(), String> {
    let log_path = get_log_file_path()?;

    // 确保日志目录存在
    if let Some(parent) = log_path.parent() {
        fs::create_dir_all(parent).map_err(|err| format!("创建日志目录失败: {}", err))?;
    }

    // 配置 env_logger 输出到文件和控制台
    env_logger::Builder::from_default_env()
        .filter_level(log::LevelFilter::Info)
        .format(|buf, record| {
            use chrono::Local;
            let now = Local::now();
            writeln!(buf,
                "{} [{}] [{}] {}",
                now.format("%Y-%m-%d %H:%M:%S"),
                record.level(),
                record.target(),
                record.args()
            )
        })
        .target(env_logger::Target::Pipe(Box::new(fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&log_path)
            .map_err(|err| format!("无法打开日志文件: {}", err))?)))
        .init();

    info!("日志系统初始化完成,日志文件: {:?}", log_path);
    Ok(())
}
