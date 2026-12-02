# DNS LLM

DNS local AI assistant built with **Node.js, Express, EJS, Tailwind CSS, MySQL and Ollama**.

## Requirements
- Node.js 20+
- MySQL 8+
- Ollama installed and running

## Setup
1. Clone the repository and install packages:
   ```bash
   npm install
   ```
2. Create the database in MySQL:
   ```sql
   CREATE DATABASE llm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
3. Create your environment file:
   ```bash
   cp .env.example .env
   nano .env
   ```
   Fill in your own MySQL host, username, password and database. Do not commit `.env`.
4. Download the Ollama chat model:
   ```bash
   ollama pull qwen2.5:0.5b
   ```
5. Build Tailwind CSS and start:
   ```bash
   npm run css:build
   npm start
   ```
6. Open http://localhost:8100.

For development, run the app with `npm run dev` and in another terminal run `npm run css:watch`.

## Database
The MySQL connection is centralized in `src/config/database.js` and reads configuration from `.env`. The app checks the connection at startup and creates the chat, message, document and document-chunk tables if they do not exist. Use a MySQL account with permission to create tables in the selected database.

## Ollama
Default API: `http://127.0.0.1:11434`. Change `OLLAMA_CHAT_MODEL` in `.env` if you download another model.

## Current scope
- EJS server-rendered chat interface.
- Tailwind CSS build pipeline.
- Local Ollama chat responses.
- MySQL conversation and message history.
- Initial document and document-chunk schema for the next PDF/RAG phase.

Authentication/2Factor OTP, PDF text extraction, embeddings and retrieval-augmented answers are not implemented in this starter phase yet. Do not expose this app publicly until authentication and production security are added.
