use crate::utils::{ensure_directory, validate_name};
use std::fs;
use std::path::PathBuf;

pub fn create_file_sync(parent: PathBuf, name: String) -> Result<String, String> {
    validate_name(&name)?;
    ensure_directory(&parent)?;
    let target = parent.join(&name);
    if target.exists() {
        return Err("同名文件或文件夹已存在".to_string());
    }
    fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&target)
        .map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

pub fn create_directory_sync(parent: PathBuf, name: String) -> Result<String, String> {
    validate_name(&name)?;
    ensure_directory(&parent)?;
    let target = parent.join(&name);
    if target.exists() {
        return Err("同名文件或文件夹已存在".to_string());
    }
    fs::create_dir(&target).map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

pub fn delete_path_sync(path: PathBuf) -> Result<(), String> {
    if !path.exists() {
        return Err("目标路径不存在".to_string());
    }
    if path.is_dir() {
        fs::remove_dir_all(&path).map_err(|err| err.to_string())
    } else if path.is_file() {
        fs::remove_file(&path).map_err(|err| err.to_string())
    } else {
        Err("不支持的路径类型".to_string())
    }
}

pub fn rename_path_sync(path: PathBuf, name: String) -> Result<String, String> {
    if !path.exists() {
        return Err("目标路径不存在".to_string());
    }
    validate_name(&name)?;
    let parent = path
        .parent()
        .ok_or_else(|| "无法确定目标位置".to_string())?;
    ensure_directory(parent)?;
    let target = parent.join(&name);
    if target.exists() {
        return Err("同名文件或文件夹已存在".to_string());
    }
    fs::rename(&path, &target).map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

pub fn copy_path_sync(source: PathBuf, destination: PathBuf) -> Result<String, String> {
    use super::copy_dir_recursive;

    if !source.exists() {
        return Err("源路径不存在".to_string());
    }
    ensure_directory(&destination)?;
    let name = source
        .file_name()
        .ok_or_else(|| "无法解析源名称".to_string())?
        .to_owned();
    let target = destination.join(&name);
    if target.exists() {
        return Err("目标位置已存在同名项".to_string());
    }
    if source.is_dir() {
        fs::create_dir(&target).map_err(|err| err.to_string())?;
        copy_dir_recursive(&source, &target)?;
    } else if source.is_file() {
        fs::copy(&source, &target).map_err(|err| err.to_string())?;
    } else {
        return Err("不支持的源类型".to_string());
    }
    Ok(target.to_string_lossy().to_string())
}

pub fn move_path_sync(source: PathBuf, destination: PathBuf) -> Result<String, String> {
    if !source.exists() {
        return Err("源路径不存在".to_string());
    }
    ensure_directory(&destination)?;
    let name = source
        .file_name()
        .ok_or_else(|| "无法解析源名称".to_string())?
        .to_owned();
    let target = destination.join(&name);
    if target.exists() {
        return Err("目标位置已存在同名项".to_string());
    }
    fs::rename(&source, &target).map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}
