import { pool } from '../config/database.js';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import ollamaService from '../services/ollamaService.js';
import ragService from '../services/ragService.js';

const chatController = {
  async showDashboard(req, res, next) {
    try {
      const conversations = await Conversation.listByUser(req.session.userId);
      res.render('chat/index', { title: 'DNS AI Dashboard', conversations, activeConversation: null, messages: [], model: process.env.OLLAMA_CHAT_MODEL || 'qwen2.5:0.5b', currentUser: req.session.userName });
    } catch (error) { next(error); }
  },
  async showConversation(req, res, next) {
    try {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id < 1) return res.status(400).send('Invalid conversation ID');
      const conversation = await Conversation.findByIdAndUser(id, req.session.userId);
      if (!conversation) return res.status(404).render('errors/404', { title: 'Chat not found' });
      const [messages, conversations] = await Promise.all([Message.listByConversation(id), Conversation.listByUser(req.session.userId)]);
      res.render('chat/index', { title: conversation.title, conversations, model: process.env.OLLAMA_CHAT_MODEL || 'qwen2.5:0.5b', activeConversation: conversation, messages, currentUser: req.session.userName });
    } catch (error) { next(error); }
  },
  async createConversation(req, res) {
    try {
      const conversationId = await Conversation.create(req.session.userId);
      res.json({ success: true, conversationId });
    } catch {
      res.status(500).json({ success: false, message: 'Could not create a new chat.' });
    }
  },
  async sendMessage(req, res) {
    const message = String(req.body?.message || '').trim();
    const requestedId = Number(req.body?.conversationId || 0);
    if (!message || message.length > 12000) return res.status(400).json({ success: false, message: 'Message is required (maximum 12,000 characters).' });
    let connection;
    try {
      connection = await pool.getConnection();
      await connection.beginTransaction();
      let conversationId = requestedId;
      if (conversationId) {
        const [[existing]] = await connection.query('SELECT id FROM llm_conversations WHERE id = ? AND user_id = ? FOR UPDATE', [conversationId, req.session.userId]);
        if (!existing) throw new Error('Conversation not found.');
      } else {
        const [created] = await connection.query('INSERT INTO llm_conversations (user_id, title) VALUES (?, ?)', [req.session.userId, message.slice(0, 70)]);
        conversationId = created.insertId;
      }
      await Message.create(conversationId, 'user', message, connection);
      const [historyRows] = await connection.query('SELECT role, content FROM llm_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 12', [conversationId]);
      await connection.commit();
      const context = await ragService.buildContext(message, req.session.userId);
      const messages = historyRows.reverse().map(item => ({ role: item.role, content: item.content }));
      if (context) messages.unshift({ role: 'system', content: 'Use this supplied document context when answering.\n' + context });
      const reply = await ollamaService.generateResponse(messages);
      await Message.create(conversationId, 'assistant', reply);
      await Conversation.touch(conversationId);
      res.json({ success: true, conversationId, reply });
    } catch (error) {
      if (connection) { try { await connection.rollback(); } catch {} }
      const status = error.message === 'Conversation not found.' ? 404 : 502;
      res.status(status).json({ success: false, message: error.name === 'TimeoutError' ? 'Ollama response timed out. Try a shorter question.' : error.message });
    } finally {
      connection?.release();
    }
  }
};
export default chatController;
