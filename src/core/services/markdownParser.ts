export interface MarkdownBlock {
  type: "paragraph" | "heading" | "list-item" | "code" | "other";
  content: string;
  translatable: boolean;
  level?: number;
}

export class MarkdownParser {
  parse(markdown: string): MarkdownBlock[] {
    const lines = markdown.split("\n");
    const blocks: MarkdownBlock[] = [];
    let inCodeBlock = false;
    let codeBlockContent: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Handle code blocks
      if (line.trim().startsWith("```")) {
        if (inCodeBlock) {
          codeBlockContent.push(line);
          blocks.push({
            type: "code",
            content: codeBlockContent.join("\n"),
            translatable: false
          });
          codeBlockContent = [];
          inCodeBlock = false;
        } else {
          inCodeBlock = true;
          codeBlockContent.push(line);
        }
        continue;
      }

      if (inCodeBlock) {
        codeBlockContent.push(line);
        continue;
      }

      // Skip empty lines
      if (!line.trim()) {
        blocks.push({ type: "other", content: line, translatable: false });
        continue;
      }

      // Headings
      const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        blocks.push({
          type: "heading",
          content: line,
          translatable: this.isEnglish(headingMatch[2]),
          level: headingMatch[1].length
        });
        continue;
      }

      // List items
      if (line.match(/^\s*[-*+]\s+/) || line.match(/^\s*\d+\.\s+/)) {
        const textContent = line.replace(/^\s*[-*+\d.]+\s+/, "");
        blocks.push({
          type: "list-item",
          content: line,
          translatable: this.isEnglish(textContent)
        });
        continue;
      }

      // Regular paragraphs
      blocks.push({
        type: "paragraph",
        content: line,
        translatable: this.isEnglish(line)
      });
    }

    return blocks;
  }

  private isEnglish(text: string): boolean {
    const cleanText = text
      .replace(/`[^`]+`/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[#*_~]/g, "");

    const asciiLetters = cleanText.match(/[a-zA-Z]/g)?.length || 0;
    const totalChars = cleanText.replace(/\s/g, "").length;

    return totalChars > 0 && (asciiLetters / totalChars) > 0.6;
  }
}
