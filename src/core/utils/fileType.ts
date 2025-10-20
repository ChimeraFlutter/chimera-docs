export function isMarkdown(fileName: string) {
  return /\.(md|markdown|mdown|mkd|mkdn)$/i.test(fileName);
}

export function isMermaid(fileName: string) {
  return /\.mmd$/i.test(fileName);
}

export function isSvg(fileName: string) {
  return /\.svg$/i.test(fileName);
}

export function resolveFileIcon(name: string) {
  if (isMarkdown(name)) return "📝";
  if (isMermaid(name)) return "🧩";
  if (isSvg(name)) return "🖼";
  return "📄";
}
