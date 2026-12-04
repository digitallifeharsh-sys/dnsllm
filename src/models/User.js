import { pool } from '../config/database.js';

export const User = {
  async count() {
    const [[row]] = await pool.query('SELECT COUNT(*) AS total FROM llm_users');
    return Number(row.total);
  },

  async findByUsername(username) {
    const [[user]] = await pool.query(
      'SELECT id, full_name, username, phone, password_hash, is_active FROM llm_users WHERE username = ? LIMIT 1',
      [username]
    );
    return user || null;
  },

  async create({ fullName, username, phone, passwordHash, apiKey }) {
    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      await connection.execute(
        "INSERT INTO llm_users (full_name, username, phone, password_hash, role) VALUES (?, ?, ?, ?, 'SUPER_ADMIN')",
        [fullName, username, phone, passwordHash]
      );

      await connection.execute(
        'INSERT INTO llm_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
        ['twofactor_api_key', apiKey]
      );

      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  async getTwoFactorKey() {
    const [[row]] = await pool.query(
      'SELECT setting_value FROM llm_settings WHERE setting_key = ? LIMIT 1',
      ['twofactor_api_key']
    );
    return row?.setting_value || null;
  }
};
