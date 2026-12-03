import { pool } from '../config/database.js';
const Conversation = {
  async listByUser(userId, limit = 15) {
    const [rows] = await pool.query(
      'SELECT id, title, updated_at FROM llm_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?',
      [userId, limit]
    );
    return rows;
  },
  async findByIdAndUser(id, userId) {
    const [[row]] = await pool.query(
      'SELECT id, title FROM llm_conversations WHERE id = ? AND user_id = ?',
      [id, userId]
    );
    return row || null;
  },
  async create(userId, title = 'New chat') {
    const [result] = await pool.execute(
      'INSERT INTO llm_conversations (user_id, title) VALUES (?, ?)',
      [userId, title]
    );
    return result.insertId;
  },
  async touch(id) {
    await pool.execute('UPDATE llm_conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  }
};
export default Conversation;
