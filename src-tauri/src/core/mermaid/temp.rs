use crate::utils::current_timestamp;
use std::fs;
use std::path::PathBuf;

// 创建临时文件
pub fn create_temp_mermaid_file(content: &str) -> Result<PathBuf, String> {
    let temp_dir = std::env::temp_dir();
    let timestamp = current_timestamp();
    let random_num = rand::random::<u32>();
    let filename = format!("mermaid_fix_{}_{}.mmd", timestamp, random_num);
    let temp_file = temp_dir.join(filename);

    fs::write(&temp_file, content)
        .map_err(|err| format!("创建临时文件失败：{}", err))?;

    Ok(temp_file)
}
