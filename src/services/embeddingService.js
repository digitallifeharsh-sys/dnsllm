import { ollamaConfig } from '../config/ollama.js';
const embeddingService = {
  async embed(text) {
    const response = await fetch(ollamaConfig.baseUrl + '/api/embed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: ollamaConfig.embeddingModel, input: text }),
      signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) throw new Error('Ollama embedding request failed.');
    const data = await response.json();
    return data.embeddings?.[0] || [];
  }
};
export default embeddingService;
