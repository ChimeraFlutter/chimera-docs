import { MarkdownParser, MarkdownBlock } from "./markdownParser";
import { TranslationCache } from "./translationCache";
import { TranslationService } from "./translationService";

export interface BilingualProcessorOptions {
  onProgress?: (current: number, total: number) => void;
}

export class BilingualProcessor {
  constructor(
    private parser: MarkdownParser,
    private cache: TranslationCache,
    private service: TranslationService
  ) {}

  async process(markdown: string, options: BilingualProcessorOptions = {}): Promise<string> {
    const blocks = this.parser.parse(markdown);
    const translatableBlocks = blocks.filter(b => b.translatable);

    if (translatableBlocks.length === 0) {
      return markdown;
    }

    // Check cache and collect blocks that need translation
    const blocksToTranslate: MarkdownBlock[] = [];
    const translations = new Map<string, string>();

    for (const block of translatableBlocks) {
      const cached = await this.cache.get(block.content);
      if (cached) {
        translations.set(block.content, cached);
      } else {
        blocksToTranslate.push(block);
      }
    }

    // Translate uncached blocks in batches
    if (blocksToTranslate.length > 0) {
      const batchSize = 20;
      for (let i = 0; i < blocksToTranslate.length; i += batchSize) {
        const batch = blocksToTranslate.slice(i, i + batchSize);
        const texts = batch.map(b => this.extractTranslatableText(b.content));

        try {
          const translated = await this.service.translateBatch(texts);

          for (let j = 0; j < batch.length; j++) {
            const block = batch[j];
            const translatedText = translated[j];
            const reconstructed = this.reconstructBlock(block, translatedText);

            translations.set(block.content, reconstructed);
            await this.cache.set(block.content, reconstructed, "en");
          }

          options.onProgress?.(i + batch.length, blocksToTranslate.length);
        } catch (error) {
          console.error("Translation batch failed:", error);
        }
      }
    }

    // Reconstruct markdown with translations
    return blocks.map(block => {
      if (block.translatable && translations.has(block.content)) {
        return translations.get(block.content)!;
      }
      return block.content;
    }).join("\n");
  }

  private extractTranslatableText(content: string): string {
    // Remove markdown syntax but keep the text
    return content
      .replace(/^#{1,6}\s+/, "")
      .replace(/^\s*[-*+\d.]+\s+/, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/`([^`]+)`/g, "$1");
  }

  private reconstructBlock(block: MarkdownBlock, translatedText: string): string {
    const content = block.content;

    if (block.type === "heading") {
      const match = content.match(/^(#{1,6}\s+)/);
      return match ? match[1] + translatedText : translatedText;
    }

    if (block.type === "list-item") {
      const match = content.match(/^(\s*[-*+\d.]+\s+)/);
      return match ? match[1] + translatedText : translatedText;
    }

    return translatedText;
  }
}
