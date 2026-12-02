# DNS LLM

Local LLM starter using Ollama, Express and MySQL.

## Requirements
- Node.js 20+
- MySQL 8+
- Ollama installed and running

## Install
```bash
npm install
cp .env.example .env
```

Edit `.env` with your own MySQL credentials. Create the database once:
```sql
CREATE DATABASE llm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Pull lightweight models:
```bash
ollama pull qwen2.5:0.5b
ollama pull nomic-embed-text
ollama list
```

Run:
```bash
npm start
```

Open http://localhost:8100. Health check: http://localhost:8100/health.

## Notes
- Ollama API defaults to http://127.0.0.1:11434.
- Chat requests are sent to the local Ollama model configured by `OLLAMA_CHAT_MODEL`.
- The MySQL schema initializer creates the LLM users, settings, conversations, messages and document tables.
- Current commit is a runnable starter chat screen. Admin first-time setup, 2Factor OTP, PDF ingestion, embeddings and RAG retrieval are not yet wired into the UI/API. These should be added before production use.
- Never commit `.env`, passwords, 2Factor API keys or uploaded documents.
