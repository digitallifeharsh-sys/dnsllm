import { pool } from '../config/database.js';
const Document = {
  async create({ userId, originalName, storedName, mimeType, fileSize }) {
    const [result] = await pool.execute(
      'INSERT INTO llm_documents (user_id, original_name, stored_name, mime_type, file_size, status) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, originalName, storedName, mimeType, fileSize, 'PROCESSING']
    );
    return result.insertId;
  },
  async listByUser(userId) {
    const [rows] = await pool.query(
      'SELECT id, original_name, file_size, status, chunk_count, error_message, created_at FROM llm_documents WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    );
    return rows;
  }
};
export default Document;
