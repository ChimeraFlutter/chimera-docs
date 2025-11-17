use serde::{Deserialize, Serialize};

/// 资源管理器状态
/// 用于保存和恢复展开的文件夹、选中项和滚动位置
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ExplorerState {
    /// 工作区根目录路径
    pub workspace_root: String,

    /// 展开的文件夹路径列表
    pub expanded_paths: Vec<String>,

    /// 当前选中的文件/文件夹路径
    pub selected_path: Option<String>,

    /// 垂直滚动位置
    pub scroll_top: f64,

    /// 水平滚动位置
    pub scroll_left: f64,

    /// 最后保存时间（ISO 8601 格式）
    pub last_saved_at: String,
}

impl ExplorerState {
    /// 创建新的资源管理器状态
    pub fn new(workspace_root: String) -> Self {
        Self {
            workspace_root,
            expanded_paths: Vec::new(),
            selected_path: None,
            scroll_top: 0.0,
            scroll_left: 0.0,
            last_saved_at: chrono::Utc::now().to_rfc3339(),
        }
    }
}
