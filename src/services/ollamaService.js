import { ollamaConfig } from '../config/ollama.js';
const ollamaService = {
  async generateResponse(messages) {
    const response = await fetch(ollamaConfig.baseUrl + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: ollamaConfig.chatModel, stream: false, messages }),
      signal: AbortSignal.timeout(180000)
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error('Ollama error (' + response.status + '): ' + detail.slice(0, 300));
    }
    const data = await response.json();
    const reply = data.message?.content?.trim();
    if (!reply) throw new Error('Ollama returned an empty response.');
    return reply;
  }
};
export default ollamaService;
