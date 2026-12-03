import { pool } from '../config/database.js';
const User = {
  async count() {
    const [[row]] = await pool.query('SELECT COUNT(*) AS total FROM llm_users');
    return Number(row.total);
  },
  async findByUsername(username) {
    const [[row]] = await pool.query(
      'SELECT id, full_name, username, phone, password_hash, is_active FROM llm_users WHERE username = ? LIMIT 1',
      [username]
    );
    return row || null;
  },
  async create({ fullName, username, phone, passwordHash }) {
    const [result] = await pool.execute(
      "INSERT INTO llm_users (full_name, username, phone, password_hash, role) VALUES (?, ?, ?, ?, 'SUPER_ADMIN')",
      [fullName, username, phone, passwordHash]
    );
    return result.insertId;
  }
};
export default User;
