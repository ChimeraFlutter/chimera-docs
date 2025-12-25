use std::fs::{File, create_dir_all};
use std::io::{BufRead, BufReader, BufWriter, Write};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

/// 从指定行开始创建临时日志文件
///
/// # 性能优化
/// - 使用 BufReader 按行读取，避免加载整个文件到内存
/// - 使用 BufWriter 高效写入临时文件
/// - 跳过不需要的行而不解析内容
pub fn create_temp_log_from_line_sync(
    source_path: PathBuf,
    from_line: usize,
    temp_dir: PathBuf,
) -> Result<String, String> {
    println!(
        "[TEMP] Creating temp log from line {} of {:?}",
        from_line, source_path
    );

    // 1. 验证源文件存在
    if !source_path.exists() {
        return Err(format!("源文件不存在: {}", source_path.display()));
    }

    if !source_path.is_file() {
        return Err(format!("源路径不是文件: {}", source_path.display()));
    }

    // 2. 确保临时目录存在
    create_dir_all(&temp_dir).map_err(|err| {
        format!("无法创建临时目录 {}: {}", temp_dir.display(), err)
    })?;

    // 3. 生成临时文件名（带时间戳和随机数避免冲突）
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis();
    let random = rand::random::<u32>();
    let temp_filename = format!("log_from_line_{}_{}.log", timestamp, random);
    let temp_path = temp_dir.join(temp_filename);

    println!("[TEMP] Temp file path: {:?}", temp_path);

    // 4. 打开源文件进行读取
    let source_file = File::open(&source_path).map_err(|err| {
        format!("无法打开源文件 {}: {}", source_path.display(), err)
    })?;

    let reader = BufReader::new(source_file);
    let mut lines = reader.lines();

    // 5. 跳过前 N 行（性能优化：不解析内容）
    println!("[TEMP] Skipping first {} lines", from_line);
    for i in 0..from_line {
        if lines.next().is_none() {
            // 如果文件行数少于 from_line，返回空文件
            println!("[TEMP] Source file has fewer than {} lines, creating empty temp file", from_line);
            File::create(&temp_path).map_err(|err| {
                format!("无法创建临时文件 {}: {}", temp_path.display(), err)
            })?;
            return Ok(temp_path.to_string_lossy().to_string());
        }
        if i % 1000 == 0 && i > 0 {
            println!("[TEMP] Skipped {} lines...", i);
        }
    }

    // 6. 创建临时文件并写入剩余内容
    let temp_file = File::create(&temp_path).map_err(|err| {
        format!("无法创建临时文件 {}: {}", temp_path.display(), err)
    })?;

    let mut writer = BufWriter::new(temp_file);
    let mut line_count = 0;

    println!("[TEMP] Writing remaining lines to temp file");
    for line_result in lines {
        match line_result {
            Ok(line) => {
                writeln!(writer, "{}", line).map_err(|err| {
                    format!("写入临时文件失败: {}", err)
                })?;
                line_count += 1;

                if line_count % 10000 == 0 {
                    println!("[TEMP] Written {} lines...", line_count);
                }
            }
            Err(err) => {
                println!("[TEMP] WARNING: Failed to read line: {}", err);
                continue;
            }
        }
    }

    // 7. 确保所有数据写入磁盘
    writer.flush().map_err(|err| {
        format!("刷新临时文件缓冲区失败: {}", err)
    })?;

    println!(
        "[TEMP] Successfully created temp file with {} lines: {:?}",
        line_count, temp_path
    );

    Ok(temp_path.to_string_lossy().to_string())
}

/// 清理刚刚打开的临时日志文件
///
/// 特别说明：
/// 此函数专门用于清理通过日志查看器右键菜单"在新标签页中打开（从此行开始）"
/// 功能刚刚创建的临时日志文件。当用户关闭包含临时日志的标签页时调用。
///
/// 安全检查：
/// - 只删除 .xdoc/temp/ 目录下的文件
/// - 防止误删用户的重要文件
pub fn cleanup_just_opened_temp_log_file_sync(temp_path: PathBuf) -> Result<(), String> {
    println!("[TEMP] 正在清理刚刚打开的临时日志文件: {:?}", temp_path);

    if !temp_path.exists() {
        println!("[TEMP] 临时文件不存在，跳过清理");
        return Ok(());
    }

    // 安全检查：只删除 .xdoc/temp/ 目录下的文件，防止误删用户文件
    let path_str = temp_path.to_string_lossy();
    if !path_str.contains(".xdoc/temp/") && !path_str.contains(".xdoc\\temp\\") {
        return Err(format!(
            "安全检查失败：只能删除 .xdoc/temp/ 目录下的临时文件: {}",
            path_str
        ));
    }

    std::fs::remove_file(&temp_path).map_err(|err| {
        format!("删除临时文件失败 {}: {}", temp_path.display(), err)
    })?;

    println!("[TEMP] 成功清理临时文件");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn test_create_temp_log_from_line() {
        // 创建测试源文件
        let temp_dir = std::env::temp_dir();
        let source_path = temp_dir.join("test_source.log");
        let mut source_file = File::create(&source_path).unwrap();

        for i in 0..100 {
            writeln!(source_file, "Line {}", i).unwrap();
        }
        source_file.flush().unwrap();

        // 测试从第 50 行开始创建临时文件
        let output_dir = temp_dir.join(".xdoc/temp");
        let result = create_temp_log_from_line_sync(
            source_path.clone(),
            50,
            output_dir.clone(),
        );

        assert!(result.is_ok());
        let temp_path = PathBuf::from(result.unwrap());

        // 验证临时文件内容
        let content = std::fs::read_to_string(&temp_path).unwrap();
        let lines: Vec<&str> = content.lines().collect();
        assert_eq!(lines.len(), 50); // 应该有 50 行（从 50 到 99）
        assert_eq!(lines[0], "Line 50");
        assert_eq!(lines[49], "Line 99");

        // 清理
        cleanup_temp_file_sync(temp_path).unwrap();
        std::fs::remove_file(source_path).unwrap();
    }
}
