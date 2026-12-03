import { pool } from '../config/database.js';
const Message = {
  async listByConversation(conversationId) {
    const [rows] = await pool.query(
      'SELECT role, content, created_at FROM llm_messages WHERE conversation_id = ? ORDER BY id',
      [conversationId]
    );
    return rows;
  },
  async getRecentHistory(conversationId, limit = 12) {
    const [rows] = await pool.query(
      'SELECT role, content FROM llm_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?',
      [conversationId, limit]
    );
    return rows.reverse();
  },
  async create(conversationId, role, content, connection = pool) {
    const [result] = await connection.execute(
      'INSERT INTO llm_messages (conversation_id, role, content) VALUES (?, ?, ?)',
      [conversationId, role, content]
    );
    return result.insertId;
  }
};
export default Message;
