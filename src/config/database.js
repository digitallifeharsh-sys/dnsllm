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
  allowPublicKeyRetrieval: true,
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
    await connection.query(`CREATE TABLE IF NOT EXISTS llm_users (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      full_name VARCHAR(120) NOT NULL,
      username VARCHAR(100) NOT NULL,
      phone VARCHAR(24) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('SUPER_ADMIN','ADMIN','USER') NOT NULL DEFAULT 'USER',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id), UNIQUE KEY uq_llm_users_username (username), KEY idx_llm_users_phone (phone)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await connection.query(`CREATE TABLE IF NOT EXISTS llm_settings (
      setting_key VARCHAR(100) NOT NULL,
      setting_value TEXT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (setting_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log('MySQL connected. Login tables are ready.');
  } finally {
    connection.release();
  }
}
