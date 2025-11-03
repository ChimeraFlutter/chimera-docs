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

/**
 * Check if a link href is a relative path (not an absolute URL or anchor)
 */
export function isRelativeLink(href: string): boolean {
  // External URLs (http://, https://, mailto:, etc.)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href)) {
    return false;
  }
  // Anchor links (#heading)
  if (href.startsWith("#")) {
    return false;
  }
  // Everything else is considered relative
  return true;
}

/**
 * Resolve a relative path from a base file path
 * @param baseFilePath - The path of the current file (not directory)
 * @param relativePath - The relative path to resolve
 * @returns The resolved absolute path
 */
export function resolveRelativePath(baseFilePath: string, relativePath: string): string {
  // Get the directory of the base file
  const baseDir = getParentDirectory(baseFilePath);
  if (!baseDir) {
    return relativePath;
  }

  // Normalize separators
  const normalizedBase = normalizePathSeparators(baseDir);
  const normalizedRelative = normalizePathSeparators(relativePath);

  // Split into segments
  const baseSegments = normalizedBase.split("/").filter(s => s.length > 0);
  const relativeSegments = normalizedRelative.split("/").filter(s => s.length > 0);

  // Process relative segments
  for (const segment of relativeSegments) {
    if (segment === ".") {
      // Current directory, skip
      continue;
    } else if (segment === "..") {
      // Parent directory, pop from base
      if (baseSegments.length > 0) {
        baseSegments.pop();
      }
    } else {
      // Regular segment, add to base
      baseSegments.push(segment);
    }
  }

  // Reconstruct path
  let resolved = baseSegments.join("/");

  // Handle absolute paths (Unix: starts with /, Windows: starts with drive letter)
  if (normalizedBase.startsWith("/")) {
    resolved = "/" + resolved;
  } else if (/^[a-zA-Z]:/.test(baseFilePath)) {
    // Windows path - preserve drive letter
    const driveLetter = baseFilePath.charAt(0);
    resolved = `${driveLetter}:/${resolved}`;
  }

  return resolved;
}
