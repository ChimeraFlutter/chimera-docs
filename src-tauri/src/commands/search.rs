/// 搜索相关命令

/// 在文本中搜索关键词，返回所有匹配位置
///
/// # Arguments
/// * `content` - 要搜索的文本内容
/// * `query` - 搜索关键词
/// * `case_sensitive` - 是否区分大小写
///
/// # Returns
/// 所有匹配位置的索引数组
#[tauri::command]
pub fn search_text(content: &str, query: &str, case_sensitive: bool) -> Vec<usize> {
    if query.is_empty() {
        return Vec::new();
    }

    let mut matches = Vec::new();

    if case_sensitive {
        // 区分大小写搜索
        let mut start = 0;
        while let Some(pos) = content[start..].find(query) {
            let absolute_pos = start + pos;
            matches.push(absolute_pos);
            start = absolute_pos + query.len();
        }
    } else {
        // 不区分大小写搜索
        let content_lower = content.to_lowercase();
        let query_lower = query.to_lowercase();

        let mut start = 0;
        while let Some(pos) = content_lower[start..].find(&query_lower) {
            let absolute_pos = start + pos;
            matches.push(absolute_pos);
            start = absolute_pos + query_lower.len();
        }
    }

    matches
}
