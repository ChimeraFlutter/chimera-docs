use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AIConfig {
    pub enabled: bool,
    pub python_path: String,
    pub controller_workspace: String,
    pub timeout: u64,
    pub retry_count: u32,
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
pub struct AIProject {
    pub workspace_path: String,
    pub project_name: String,
    pub process_id: Option<u32>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AIFixResult {
    pub success: bool,
    pub fixed_content: Option<String>,
    pub error_message: Option<String>,
}
