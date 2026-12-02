import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../config/database.js';

const router = Router();
const ollamaUrl = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const chatModel = process.env.OLLAMA_CHAT_MODEL || 'qwen2.5:0.5b';

function requireAuth(req, res, next) {
  if (!req.session.userId) return res.redirect('/login');
  next();
}

async function userCount() {
  const [[row]] = await pool.query('SELECT COUNT(*) AS total FROM llm_users');
  return Number(row.total);
}

router.get('/', async (req, res, next) => {
  if (!req.session.userId) {
    try {
      return res.redirect((await userCount()) === 0 ? '/setup' : '/login');
    } catch (error) { return next(error); }
  }
  try {
    const [rows] = await pool.query(
      'SELECT id, title, updated_at FROM llm_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 15',
      [req.session.userId]
    );
    res.render('chat/index', {
      title: 'DNS AI Dashboard',
      conversations: rows,
      activeConversation: null,
      messages: [],
      model: chatModel,
      currentUser: req.session.userName
    });
  } catch (error) { next(error); }
});

router.get('/setup', async (_req, res, next) => {
  try {
    if (await userCount()) return res.redirect('/login');
    res.render('auth/setup', { title: 'Create DNS LLM Admin', error: null });
  } catch (error) { next(error); }
});

router.post('/setup', async (req, res, next) => {
  const fullName = String(req.body.fullName || '').trim();
  const username = String(req.body.username || '').trim();
  const phone = String(req.body.phone || '').replace(/\D/g, '');
  const password = String(req.body.password || '');
  const twofactorApiKey = String(req.body.twofactor_api_key || '').trim();
  if (!fullName || !/^[a-zA-Z0-9_.-]{3,40}$/.test(username) || !/^[6-9]\d{9}$/.test(phone) || password.length < 8 || !twofactorApiKey) {
    return res.status(400).render('auth/setup', {
      title: 'Create DNS LLM Admin',
      error: 'Name, username, valid 10-digit Indian mobile, password (minimum 8 characters), and 2Factor API key are required.'
    });
  }
  try {
    if (await userCount()) return res.redirect('/login');
    const hash = await bcrypt.hash(password, 12);
    await pool.execute(
      "INSERT INTO llm_users (full_name, username, phone, password_hash, role) VALUES (?, ?, ?, ?, 'SUPER_ADMIN')",
      [fullName, username, phone, hash]
    );
    await pool.execute(
      'INSERT INTO llm_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
      ['twofactor_api_key', twofactorApiKey]
    );
    res.redirect('/login?created=1');
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).render('auth/setup', { title: 'Create DNS LLM Admin', error: 'This username is already registered.' });
    }
    next(error);
  }
});

router.get('/login', async (req, res, next) => {
  try {
    if (!(await userCount())) return res.redirect('/setup');
    if (req.session.userId) return res.redirect('/');
    res.render('auth/login', {
      title: 'Sign in · DNS LLM',
      error: null,
      success: req.query.created ? 'Admin account created. Sign in to continue.' : null
    });
  } catch (error) { next(error); }
});

router.post('/login', async (req, res, next) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  try {
    const [[user]] = await pool.query(
      'SELECT id, full_name, username, phone, password_hash, is_active FROM llm_users WHERE username = ? LIMIT 1',
      [username]
    );
    if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).render('auth/login', { title: 'Sign in · DNS LLM', error: 'Invalid username or password.', success: null });
    }

    const [[setting]] = await pool.query('SELECT setting_value FROM llm_settings WHERE setting_key = ? LIMIT 1', ['twofactor_api_key']);
    const apiKey = setting?.setting_value;
    if (!apiKey) {
      return res.status(503).render('auth/login', {
        title: 'Sign in · DNS LLM',
        error: '2Factor API key is not configured in DNS LLM settings. Complete the first-time setup with your API key.',
        success: null
      });
    }

    const otpResponse = await fetch(
      'https://2factor.in/API/V1/' + encodeURIComponent(apiKey) + '/SMS/' + encodeURIComponent('91' + user.phone) + '/AUTOGEN',
      { method: 'POST', signal: AbortSignal.timeout(20000) }
    );
    const otpData = await otpResponse.json();
    if (!otpResponse.ok || otpData.Status !== 'Success' || !otpData.Details) {
      return res.status(502).render('auth/login', {
        title: 'Sign in · DNS LLM',
        error: 'Could not send OTP. Check your 2Factor API account and mobile number.',
        success: null
      });
    }

    req.session.pendingLogin = {
      userId: user.id,
      fullName: user.full_name,
      username: user.username,
      phone: user.phone,
      otpSessionId: String(otpData.Details),
      createdAt: Date.now()
    };
    res.redirect('/login/verify');
  } catch (error) {
    if (error.name === 'TimeoutError') {
      return res.status(504).render('auth/login', { title: 'Sign in · DNS LLM', error: '2Factor OTP request timed out. Please try again.', success: null });
    }
    next(error);
  }
});

router.get('/login/verify', (req, res) => {
  if (!req.session.pendingLogin) return res.redirect('/login');
  res.render('auth/verify', { title: 'Verify OTP · DNS LLM', error: null, phone: req.session.pendingLogin.phone });
});

router.post('/login/verify', async (req, res, next) => {
  const pending = req.session.pendingLogin;
  const otp = String(req.body.otp || '').replace(/\D/g, '');
  if (!pending || Date.now() - pending.createdAt > 5 * 60 * 1000) {
    delete req.session.pendingLogin;
    return res.status(401).redirect('/login');
  }
  if (!/^\d{4,8}$/.test(otp)) {
    return res.status(400).render('auth/verify', { title: 'Verify OTP · DNS LLM', error: 'Enter the OTP received on your phone.', phone: pending.phone });
  }
  try {
    const [[setting]] = await pool.query('SELECT setting_value FROM llm_settings WHERE setting_key = ? LIMIT 1', ['twofactor_api_key']);
    const apiKey = setting?.setting_value;
    if (!apiKey) throw new Error('2Factor API key is not configured. Contact the administrator.');
    const verifyResponse = await fetch(
      'https://2factor.in/API/V1/' + encodeURIComponent(apiKey) + '/SMS/VERIFY/' +
      encodeURIComponent(pending.otpSessionId) + '/' + encodeURIComponent(otp),
      { method: 'POST', signal: AbortSignal.timeout(20000) }
    );
    const verifyData = await verifyResponse.json();
    if (!verifyResponse.ok || verifyData.Status !== 'Success' || verifyData.Details !== 'OTP Matched') {
      return res.status(401).render('auth/verify', {
        title: 'Verify OTP · DNS LLM',
        error: 'OTP is incorrect or expired. Please try again.',
        phone: pending.phone
      });
    }

    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.userId = pending.userId;
      req.session.userName = pending.fullName;
      req.session.username = pending.username;
      req.session.save((saveError) => {
        if (saveError) return next(saveError);
        res.redirect('/');
      });
    });
  } catch (error) {
    if (error.name === 'TimeoutError') {
      return res.status(504).render('auth/verify', { title: 'Verify OTP · DNS LLM', error: 'OTP verification timed out. Try again.', phone: pending.phone });
    }
    next(error);
  }
});

router.post('/logout', (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('dnsllm.sid');
    res.redirect('/login');
  });
});

router.get('/chat/:id', requireAuth, async (req, res, next) => {
  try {
    const conversationId = Number(req.params.id);
    if (!Number.isSafeInteger(conversationId) || conversationId < 1) {
      return res.status(400).send('Invalid conversation ID');
    }
    const [[conversation]] = await pool.query(
      'SELECT id, title FROM llm_conversations WHERE id = ? AND user_id = ?',
      [conversationId, req.session.userId]
    );
    if (!conversation) return res.status(404).render('errors/404', { title: 'Chat not found' });
    const [messages] = await pool.query(
      'SELECT role, content, created_at FROM llm_messages WHERE conversation_id = ? ORDER BY id',
      [conversationId]
    );
    const [conversations] = await pool.query(
      'SELECT id, title, updated_at FROM llm_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 15',
      [req.session.userId]
    );
    res.render('chat/index', {
      title: conversation.title, conversations, model: chatModel,
      activeConversation: conversation, messages, currentUser: req.session.userName
    });
  } catch (error) { next(error); }
});

router.post('/api/chat', requireAuth, async (req, res) => {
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
        'SELECT id FROM llm_conversations WHERE id = ? AND user_id = ? FOR UPDATE',
        [conversationId, req.session.userId]
      );
      if (!existing) throw new Error('Conversation not found.');
    } else {
      const [created] = await connection.query(
        'INSERT INTO llm_conversations (user_id, title) VALUES (?, ?)',
        [req.session.userId, message.slice(0, 70)]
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

    const response = await fetch(ollamaUrl + '/api/chat', {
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
      return res.status(502).json({ success: false, message: 'Ollama error (' + response.status + '): ' + detail.slice(0, 300), conversationId });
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

router.post('/api/conversations', requireAuth, async (req, res) => {
  try {
    const [result] = await pool.execute(
      'INSERT INTO llm_conversations (user_id, title) VALUES (?, ?)',
      [req.session.userId, 'New chat']
    );
    res.json({ success: true, conversationId: result.insertId });
  } catch {
    res.status(500).json({ success: false, message: 'Could not create a new chat.' });
  }
});

export default router;
