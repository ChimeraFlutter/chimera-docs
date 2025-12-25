export function isMarkdown(fileName: string) {
  return /\.(md|markdown|mdown|mkd|mkdn)$/i.test(fileName);
}

export function isMermaid(fileName: string) {
  return /\.mmd$/i.test(fileName);
}

export function isSvg(fileName: string) {
  return /\.svg$/i.test(fileName);
}

// 检测是否为文本文件
export function isTextFile(fileName: string) {
  // 常见的文本文件扩展名
  const textExtensions = [
    // 通用文本文件
    'txt', 'log', 'readme', 'changelog', 'license',
    // 配置文件
    'json', 'jsonl', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'config',
    'env', 'gitignore', 'dockerignore', 'editorconfig', 'prettierrc', 'eslintrc',
    // 代码文件
    'js', 'jsx', 'ts', 'tsx', 'vue', 'svelte', 'html', 'htm', 'css', 'scss', 'sass', 'less',
    'py', 'java', 'c', 'cpp', 'cc', 'cxx', 'h', 'hpp', 'cs', 'php', 'rb', 'go', 'rs', 'dart',
    'swift', 'kt', 'scala', 'clj', 'hs', 'ml', 'fs', 'r', 'sql', 'sh', 'bash', 'zsh', 'fish',
    'bat', 'cmd', 'ps1', 'pl', 'lua', 'vim', 'el', 'asm', 's', 'makefile', 'cmake',
    'dockerfile', 'procfile', 'rakefile', 'gemfile', 'package', 'lock', 'podspec',
    'proto', 'protodevel',
    // 文档文件
    'md', 'markdown', 'mdown', 'mkd', 'mkdn', 'rst', 'adoc', 'tex', 'latex',
    // 特殊文件（无扩展名或以点开头的配置文件）
    'gitignore', 'gitattributes', 'gitmodules', 'editorconfig', 'eslintignore'
  ];

  const lowerFileName = fileName.toLowerCase();

  // 检查扩展名
  for (const ext of textExtensions) {
    if (lowerFileName.endsWith(`.${ext}`) || lowerFileName.endsWith(`.${ext}.template`)) {
      return true;
    }
  }

  // 检查特殊的无扩展名文件
  const specialFiles = [
    'dockerfile', 'makefile', 'rakefile', 'gemfile', 'procfile',
    'readme', 'license', 'changelog', 'authors', 'contributors',
    'license', 'licence', 'copying', 'copyright', 'install',
    'history', 'news', 'todo', 'changes', 'version',
    '.gitignore', '.gitattributes', '.gitmodules', '.editorconfig',
    '.eslintrc', '.prettierrc', '.babelrc', '.dockerignore'
  ];

  const baseName = lowerFileName.replace(/\.(template|example|sample|dist|prod|dev|test)$/i, '');
  if (specialFiles.includes(baseName) || specialFiles.includes(baseName.replace(/^\./, ''))) {
    return true;
  }

  // 检查是否以点开头的配置文件（大多数是文本文件）
  if (fileName.startsWith('.') && !fileName.match(/\.(exe|dll|so|dylib|bin|app|img|iso|dmg|pkg|deb|rpm|zip|tar|gz|rar|7z|pdf|doc|docx|xls|xlsx|ppt|pptx|jpg|jpeg|png|gif|bmp|svg|ico|mp3|mp4|avi|mov|wmv|flv|swf)$/i)) {
    return true;
  }

  return false;
}

export function resolveFileIcon(name: string) {
  if (isMarkdown(name)) return "📝";
  if (isMermaid(name)) return "🧩";
  if (isSvg(name)) return "🖼";
  if (isTextFile(name)) return "📄";
  return "📄";
}
