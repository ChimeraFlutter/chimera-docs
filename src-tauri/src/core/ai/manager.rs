use crate::models::AIProject;
use std::collections::HashMap;

// 全局AI项目管理器
pub struct AIProjectManager {
    pub projects: HashMap<String, AIProject>,
}

impl AIProjectManager {
    pub fn new() -> Self {
        Self {
            projects: HashMap::new(),
        }
    }

    pub fn add_project(&mut self, workspace_path: String, project_name: String, process_id: u32) {
        let project = AIProject {
            workspace_path,
            project_name: project_name.clone(),
            process_id: Some(process_id),
        };
        self.projects.insert(project_name, project);
    }

    pub fn remove_project(&mut self, project_name: &str) {
        self.projects.remove(project_name);
    }

    pub fn get_project(&self, project_name: &str) -> Option<&AIProject> {
        self.projects.get(project_name)
    }

    pub fn clear_all(&mut self) {
        self.projects.clear();
    }
}
