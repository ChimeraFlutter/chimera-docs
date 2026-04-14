interface TranslationResponse {
  original_text: string;
  translated_text: string;
  source_language: string;
  target_language: string;
}

interface BatchTranslationResponse {
  translations: TranslationResponse[];
}

export class TranslationService {
  private readonly API_URL = "http://localhost:38798";
  private serviceChecked = false;

  async ensureServiceRunning(): Promise<void> {
    if (this.serviceChecked) return;

    const isRunning = await this.checkService();
    if (!isRunning) {
      throw new Error("Translation service is not running. Please start it manually at port 38798.");
    }
    this.serviceChecked = true;
  }

  private async checkService(): Promise<boolean> {
    try {
      const response = await fetch(`${this.API_URL}/health`, {
        method: "GET",
        signal: AbortSignal.timeout(2000)
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async translate(text: string, targetLanguage = "zh"): Promise<string> {
    const response = await fetch(`${this.API_URL}/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, target_language: targetLanguage }),
      signal: AbortSignal.timeout(30000)
    });

    if (!response.ok) {
      throw new Error(`Translation failed: ${response.statusText}`);
    }

    const data: TranslationResponse = await response.json();
    return data.translated_text;
  }

  async translateBatch(texts: string[], targetLanguage = "zh"): Promise<string[]> {
    const response = await fetch(`${this.API_URL}/translate/batch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts, target_language: targetLanguage }),
      signal: AbortSignal.timeout(30000)
    });

    if (!response.ok) {
      throw new Error(`Batch translation failed: ${response.statusText}`);
    }

    const data: BatchTranslationResponse = await response.json();
    return data.translations.map(t => t.translated_text);
  }
}
