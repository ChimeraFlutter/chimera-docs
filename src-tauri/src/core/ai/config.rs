use crate::models::AIConfig;
use std::fs;
use std::path::PathBuf;

pub fn load_ai_config() -> Result<AIConfig, String> {
    println!("[AI Config] Loading AI configuration...");
    let config_path = PathBuf::from("ai-config.json");

    if !config_path.exists() {
        println!("[AI Config] Config file not found at {:?}, using defaults", config_path);
        return Ok(AIConfig::default());
    }

    println!("[AI Config] Reading config file from {:?}", config_path);
    let config_content = fs::read_to_string(&config_path)
        .map_err(|err| {
            let error_msg = format!("Failed to read AI config file: {}", err);
            println!("[AI Config] ERROR: {}", error_msg);
            error_msg
        })?;

    println!("[AI Config] Parsing JSON configuration...");
    let config: serde_json::Value = serde_json::from_str(&config_content)
        .map_err(|err| {
            let error_msg = format!("Failed to parse AI config JSON: {}", err);
            println!("[AI Config] ERROR: {}", error_msg);
            error_msg
        })?;

    let ai_fix_config = config.get("aiFix")
        .ok_or_else(|| {
            let error_msg = "Missing 'aiFix' field in config file".to_string();
            println!("[AI Config] ERROR: {}", error_msg);
            error_msg
        })?;

    let result: AIConfig = serde_json::from_value(ai_fix_config.clone())
        .map_err(|err| {
            let error_msg = format!("Failed to convert AI config: {}", err);
            println!("[AI Config] ERROR: {}", error_msg);
            error_msg
        })?;

    println!("[AI Config] AI config loaded successfully - enabled: {}", result.enabled);
    Ok(result)
}
