import { pool } from '../config/database.js';
const Setting = {
  async get(key) {
    const [[row]] = await pool.query('SELECT setting_value FROM llm_settings WHERE setting_key = ? LIMIT 1', [key]);
    return row?.setting_value ?? null;
  },
  async set(key, value) {
    await pool.execute(
      'INSERT INTO llm_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
      [key, value]
    );
  }
};
export default Setting;
