export function isMarkdown(fileName: string) {
  return /\.(md|markdown|mdown|mkd|mkdn)$/i.test(fileName);
}

export function isSvg(fileName: string) {
  return /\.svg$/i.test(fileName);
}

export function resolveFileIcon(name: string) {
  if (isMarkdown(name)) return "📝";
  if (isSvg(name)) return "🖼";
  return "📄";
}
