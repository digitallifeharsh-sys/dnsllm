# DNS LLM

DNS AI lead assistant built with **Node.js, Express, EJS, Tailwind CSS, MySQL, MongoDB Atlas Vector Search and Ollama**.

## Features
- Existing first-admin setup, username/password login and 2Factor SMS OTP flow retained.
- Login opens an analytics dashboard (not the chat screen).
- Lead management with search, manual lead entry and status tracking.
- Conversation and message totals with recent conversation/lead lists.
- PDF upload, text extraction, chunking and Ollama embeddings.
- MongoDB Atlas Vector Search retrieval-augmented generation (RAG).
- Ollama chat answers grounded in matching PDF content with source filenames.

## Requirements
- Node.js 20+
- MySQL 8+
- MongoDB Atlas cluster with Vector Search support
- Ollama running locally
- 2Factor.in SMS API key for the existing OTP login

## Installation

```bash
npm install
cp .env.example .env
nano .env
```

Keep your real `.env` local. Never commit credentials or the MongoDB URI to GitHub. If a MongoDB password was ever shared in chat, rotate it in Atlas before using it.

Create the MySQL database if needed:

```sql
CREATE DATABASE llm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Configure the existing MySQL values in `.env` and add:
- `MONGODB_URI`: Atlas connection string. URL-encode reserved characters in the password.
- `MONGODB_DB_NAME=dnsllm`
- `MONGODB_VECTOR_COLLECTION=document_chunks`
- `MONGODB_VECTOR_INDEX=vector_index`

Pull the configured Ollama models:

```bash
ollama pull qwen2.5:0.5b
ollama pull nomic-embed-text
sudo systemctl start ollama
```

Install dependencies and start:

```bash
npm install
npm start
```

Open http://localhost:8100. First run redirects to the one-time admin setup. Subsequent login uses the existing 2Factor OTP flow and opens the analytics dashboard.

## MongoDB Atlas Vector Search index

After the first PDF upload creates the `document_chunks` collection, create a Vector Search index in Atlas:
- Database: value of `MONGODB_DB_NAME` (default `dnsllm`)
- Collection: `document_chunks`
- Index name: `vector_index`

Use this index definition (nomic-embed-text produces 768-dimensional vectors):

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 768,
      "similarity": "cosine"
    },
    {
      "type": "filter",
      "path": "documentId"
    }
  ]
}
```

The application stores each chunk with its source filename and document ID. The chat API embeds the question, retrieves the closest chunks using `$vectorSearch`, and asks Ollama to answer from that context. If no relevant chunk is found, the assistant is instructed not to invent document facts.

## PDF upload notes
- PDF uploads are limited to 20 MB.
- Text-based PDFs are supported.
- Scanned/image-only PDFs currently need OCR before upload.
- Embeddings are generated sequentially using the configured Ollama embedding model.
- Original PDF files are kept in the local `uploads/` folder; extracted chunks and vectors are stored in MongoDB Atlas; document metadata is stored in MySQL.

## Environment variables

See `.env.example`. Existing `DB_*`, `OLLAMA_*`, `PORT`, `SESSION_SECRET` and OTP configuration are retained. Add the `MONGODB_*` settings there. The actual `.env` is ignored by Git.

## Important deployment notes
- Keep MongoDB Atlas network access restricted to the application server where possible.
- Use a dedicated least-privilege Atlas database user and rotate credentials if exposed.
- Use HTTPS and a persistent production session store before public deployment.
- Set a strong random `SESSION_SECRET`.
- Back up MySQL and MongoDB data.
