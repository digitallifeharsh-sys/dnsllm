const baseUrl = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
export const ollamaConfig = {
  baseUrl,
  chatModel: process.env.OLLAMA_CHAT_MODEL || 'qwen2.5:0.5b',
  embeddingModel: process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text'
};
