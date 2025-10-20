export function extractName(fullPath: string) {
  const segments = fullPath.split(/\\|\//);
  return segments[segments.length - 1] || fullPath;
}

export function normalizePathSeparators(path: string) {
  return path.replace(/\\/g, "/");
}

export function normalizePathForComparison(path: string) {
  return normalizePathSeparators(path).replace(/\/+$/, "").toLowerCase();
}

export function sanitizeWorkspaceRoot(path: string) {
  const normalized = normalizePathSeparators(path);
  if (normalized === "/") {
    return normalized;
  }
  if (/^[a-zA-Z]:\/?$/.test(normalized)) {
    return normalized.endsWith("/") ? normalized : `${normalized}/`;
  }
  return normalized.replace(/\/+$/, "");
}

export function getParentDirectory(path: string) {
  const sanitized = path.replace(/[\\/]+$/, "");
  const separatorIndex = Math.max(sanitized.lastIndexOf("/"), sanitized.lastIndexOf("\\"));
  if (separatorIndex < 0) {
    return null;
  }
  let parent = sanitized.slice(0, separatorIndex);
  if (parent.length === 0) {
    return sanitized.startsWith("/") ? "/" : null;
  }
  if (/^[a-zA-Z]:$/.test(parent)) {
    parent += "\\";
  }
  return parent;
}
