# DNS LLM

DNS local AI assistant built with **Node.js, Express, EJS, Tailwind CSS, MySQL and Ollama**.

## Requirements
- Node.js 20+
- MySQL 8+
- Ollama installed and running
- 2Factor.in SMS API key for OTP login

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create the database in MySQL:
   ```sql
   CREATE DATABASE llm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

3. Create and edit the local environment file:
   ```bash
   cp .env.example .env
   nano .env
   ```
   Set your MySQL values, a long random `SESSION_SECRET`, and your 2Factor API key in `TWOFACTOR_API_KEY`. Keep `.env` private and never commit it.

4. Download and start the Ollama model:
   ```bash
   ollama pull qwen2.5:0.5b
   ollama pull nomic-embed-text
   sudo systemctl start ollama
   ```

5. Start the app. Tailwind CSS is built automatically before the server starts:
   ```bash
   npm start
   ```

6. Open http://localhost:8100. On the first run, create the first administrator account at the one-time setup screen. After that, every visit opens the login page.

## Login flow
1. Enter administrator username and password.
2. The server requests an OTP from 2Factor.in using the configured `TWOFACTOR_API_KEY`.
3. Enter the SMS OTP. The server verifies it with 2Factor and then creates the authenticated session.
4. The user is redirected to the private DNS LLM dashboard. Chat history is scoped to the signed-in user.

The 2Factor API key must only be stored in the server's local `.env` file. Never put it in browser JavaScript or commit it to GitHub.

## Tailwind CSS
- Source: `src/styles/input.css`
- Tailwind scans EJS templates using `tailwind.config.js`
- Generated stylesheet: `public/css/app.css`
- `npm start` runs `npm run css:build` automatically. For live CSS development, run `npm run css:watch` in another terminal.

## Database
The MySQL connection is centralized in `src/config/database.js`. At startup, the app creates the user, settings, conversation, message, document and document-chunk tables if they do not exist. Use a MySQL account with permission to create tables in the selected database.

## Ollama
Default API: `http://127.0.0.1:11434`. Configure `OLLAMA_CHAT_MODEL` in `.env` to select a different downloaded model. The embedding model is reserved for the PDF/RAG phase and is not yet used by chat.

## Current scope
- First administrator setup.
- Username/password login followed by 2Factor SMS OTP verification.
- Session-protected dashboard and per-user chat history.
- EJS views styled with Tailwind CSS.
- Local Ollama chat responses.
- MySQL conversation and message storage.
- Initial document/chunk schema for a later PDF/RAG phase.

Use HTTPS and a persistent production session store before exposing the application publicly.
