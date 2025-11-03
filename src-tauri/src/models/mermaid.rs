use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct MermaidCacheMetadata {
    pub content_hash: String,
    pub last_modified: Option<u64>, // 文件最后修改时间
    pub rendered_at: u64,
    pub mmdc_version: Option<String>,
    pub error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MermaidRenderResult {
    pub svg: String,
    pub cache_path: String,
    pub from_cache: bool,
}
