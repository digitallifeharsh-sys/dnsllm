import { Router } from 'express';
import { pool } from '../config/database.js';

const router = Router();
const ollamaUrl = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const chatModel = process.env.OLLAMA_CHAT_MODEL || 'qwen2.5:0.5b';

router.get('/', async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, title, updated_at FROM llm_conversations ORDER BY updated_at DESC LIMIT 15'
    );
    res.render('chat/index', {
      title: 'DNS AI Assistant',
      conversations: rows,
      activeConversation: null,
      messages: [],
      model: chatModel
    });
  } catch (error) {
    next(error);
  }
});

router.get('/chat/:id', async (req, res, next) => {
  try {
    const conversationId = Number(req.params.id);
    if (!Number.isSafeInteger(conversationId) || conversationId < 1) {
      return res.status(400).send('Invalid conversation ID');
    }
    const [[conversation]] = await pool.query(
      'SELECT id, title FROM llm_conversations WHERE id = ?',
      [conversationId]
    );
    if (!conversation) return res.status(404).render('errors/404', { title: 'Chat not found' });
    const [messages] = await pool.query(
      'SELECT role, content, created_at FROM llm_messages WHERE conversation_id = ? ORDER BY id',
      [conversationId]
    );
    const [conversations] = await pool.query(
      'SELECT id, title, updated_at FROM llm_conversations ORDER BY updated_at DESC LIMIT 15'
    );
    res.render('chat/index', { title: conversation.title, conversations, model: chatModel, activeConversation: conversation, messages });
  } catch (error) {
    next(error);
  }
});

router.post('/api/chat', async (req, res) => {
  const message = String(req.body?.message || '').trim();
  const requestedId = Number(req.body?.conversationId || 0);
  if (!message || message.length > 12000) {
    return res.status(400).json({ success: false, message: 'Message is required (maximum 12,000 characters).' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    let conversationId = requestedId;
    if (conversationId) {
      const [[existing]] = await connection.query(
        'SELECT id FROM llm_conversations WHERE id = ? FOR UPDATE',
        [conversationId]
      );
      if (!existing) throw new Error('Conversation not found.');
    } else {
      const title = message.slice(0, 70);
      const [created] = await connection.query(
        'INSERT INTO llm_conversations (title) VALUES (?)',
        [title]
      );
      conversationId = created.insertId;
    }

    await connection.query(
      'INSERT INTO llm_messages (conversation_id, role, content) VALUES (?, ?, ?)',
      [conversationId, 'user', message]
    );
    const [history] = await connection.query(
      'SELECT role, content FROM llm_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 12',
      [conversationId]
    );
    await connection.commit();

    const response = await fetch(`${ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: chatModel,
        stream: false,
        messages: history.reverse().map((item) => ({ role: item.role, content: item.content }))
      }),
      signal: AbortSignal.timeout(180000)
    });
    if (!response.ok) {
      const detail = await response.text();
      return res.status(502).json({ success: false, message: `Ollama error (${response.status}): ${detail.slice(0, 300)}`, conversationId });
    }

    const result = await response.json();
    const reply = result.message?.content?.trim();
    if (!reply) throw new Error('Ollama returned an empty response.');

    await pool.execute(
      'INSERT INTO llm_messages (conversation_id, role, content) VALUES (?, ?, ?)',
      [conversationId, 'assistant', reply]
    );
    await pool.execute('UPDATE llm_conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [conversationId]);
    res.json({ success: true, conversationId, reply });
  } catch (error) {
    if (connection) {
      try { await connection.rollback(); } catch {}
    }
    const status = error.message === 'Conversation not found.' ? 404 : 502;
    res.status(status).json({
      success: false,
      message: error.name === 'TimeoutError'
        ? 'Ollama response timed out. Try a shorter question.'
        : error.message.includes('fetch failed')
          ? 'Ollama is not reachable. Check that Ollama is running and the model is downloaded.'
          : error.message
    });
  } finally {
    connection?.release();
  }
});

router.post('/api/conversations', async (_req, res) => {
  try {
    const [result] = await pool.execute('INSERT INTO llm_conversations (title) VALUES (?)', ['New chat']);
    res.json({ success: true, conversationId: result.insertId });
  } catch {
    res.status(500).json({ success: false, message: 'Could not create a new chat.' });
  }
});

export default router;
