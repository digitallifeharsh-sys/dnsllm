# DNS LLM

Minimal DNS LLM application using **Node.js, Express, EJS, Tailwind CSS, MySQL and MongoDB Atlas**.

## Included
- First-time admin setup.
- Username/password login with 2Factor SMS OTP verification.
- Protected dashboard and logout.
- Simple MongoDB Atlas connection from Node.js using Mongoose.
- MVC separation for models, controllers, routes and middleware.

## Removed
- PDF upload and PDF text extraction.
- Text chunking and document embedding.
- MongoDB Atlas Vector Search and Top-K retrieval.
- Ollama embedding and answer generation.
- RAG chatbot endpoints and related dependencies.

## Requirements
- Node.js 20+
- MySQL 8+
- MongoDB Atlas cluster
- 2Factor.in SMS API key (entered during first admin setup)

## Setup

```bash
npm install
cp .env.example .env
nano .env
```

Fill in the MySQL settings and MongoDB Atlas URI in `.env`. URL-encode reserved characters in the MongoDB password. Never upload the real `.env` file to GitHub.

Create the MySQL database if it does not exist:

```sql
CREATE DATABASE llm CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Start the application:

```bash
npm start
```

Open http://localhost:8100. On first run, create the administrator and provide the 2Factor API key. Later logins use password and SMS OTP.

## MVC structure

```text
src/
├── config/
│   ├── database.js
│   └── mongodb.js
├── models/
│   └── User.js
├── controllers/
│   ├── authController.js
│   └── dashboardController.js
├── middleware/
│   └── auth.js
├── routes/
│   ├── authRoutes.js
│   └── dashboardRoutes.js
└── views/
    ├── auth/
    ├── dashboard/
    └── partials/
```

MongoDB Atlas is only connected at startup. No vector index, embedding, retrieval or AI generation is configured.
