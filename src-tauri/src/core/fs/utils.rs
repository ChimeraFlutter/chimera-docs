use std::fs;
use std::path::Path;

pub fn copy_dir_recursive(source: &Path, target: &Path) -> Result<(), String> {
    for entry in fs::read_dir(source).map_err(|err| err.to_string())? {
        let entry = entry.map_err(|err| err.to_string())?;
        let path = entry.path();
        let metadata = entry.metadata().map_err(|err| err.to_string())?;
        let dst = target.join(entry.file_name());
        if metadata.is_dir() {
            fs::create_dir(&dst).map_err(|err| err.to_string())?;
            copy_dir_recursive(&path, &dst)?;
        } else if metadata.is_file() {
            fs::copy(&path, &dst).map_err(|err| err.to_string())?;
        }
    }
    Ok(())
}
