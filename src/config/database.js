import mysql from 'mysql2/promise';

const requiredEnv = ['DB_HOST', 'DB_USER', 'DB_NAME'];
const missingEnv = requiredEnv.filter((name) => !process.env[name]?.trim());
if (missingEnv.length) {
  throw new Error(`Missing database environment variables: ${missingEnv.join(', ')}`);
}

const databaseName = process.env.DB_NAME.trim();
if (!/^[a-zA-Z0-9_]+$/.test(databaseName)) {
  throw new Error('DB_NAME may contain only letters, numbers and underscores.');
}

export const pool = mysql.createPool({
  host: process.env.DB_HOST.trim(),
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER.trim(),
  password: process.env.DB_PASSWORD ?? '',
  database: databaseName,
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  queueLimit: 0,
  charset: 'utf8mb4',
  timezone: 'Z',
  enableKeepAlive: true,
  keepAliveInitialDelay: 0
});

export async function initializeDatabase() {
  const connection = await pool.getConnection();
  try {
    await connection.ping();
    await connection.query(`CREATE TABLE IF NOT EXISTS llm_conversations (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id BIGINT UNSIGNED NULL,
      title VARCHAR(180) NOT NULL DEFAULT 'New chat',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_llm_conversations_updated (updated_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    await connection.query(`CREATE TABLE IF NOT EXISTS llm_messages (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      conversation_id BIGINT UNSIGNED NOT NULL,
      role ENUM('user','assistant','system') NOT NULL,
      content MEDIUMTEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_llm_messages_conversation (conversation_id, id),
      CONSTRAINT fk_llm_messages_conversation
        FOREIGN KEY (conversation_id) REFERENCES llm_conversations(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    await connection.query(`CREATE TABLE IF NOT EXISTS llm_documents (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id BIGINT UNSIGNED NULL,
      original_name VARCHAR(255) NOT NULL,
      stored_name VARCHAR(255) NOT NULL,
      mime_type VARCHAR(120) NOT NULL DEFAULT 'application/pdf',
      file_size BIGINT UNSIGNED NOT NULL DEFAULT 0,
      status ENUM('PROCESSING','READY','FAILED') NOT NULL DEFAULT 'PROCESSING',
      chunk_count INT UNSIGNED NOT NULL DEFAULT 0,
      error_message VARCHAR(500) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_llm_documents_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    await connection.query(`CREATE TABLE IF NOT EXISTS llm_document_chunks (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      document_id BIGINT UNSIGNED NOT NULL,
      chunk_index INT UNSIGNED NOT NULL,
      content MEDIUMTEXT NOT NULL,
      embedding_json LONGTEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_llm_document_chunk (document_id, chunk_index),
      CONSTRAINT fk_llm_chunks_document
        FOREIGN KEY (document_id) REFERENCES llm_documents(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

    console.log('MySQL connected and DNS LLM tables are ready.');
  } finally {
    connection.release();
  }
}
