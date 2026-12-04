import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../config/database.js';
import multer from 'multer';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pdfParse from 'pdf-parse';
import { answerFromKnowledgeBase, saveDocumentChunks, splitIntoChunks } from '../services/ragService.js';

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


router.get('/assistant', (req, res) => {
  res.render('assistant/index', { title: 'DNS AI Assistant', leadActive: Boolean(req.session.publicLeadId) });
});

router.post('/api/public/leads', async (req, res) => {
  const fullName = String(req.body?.fullName || '').trim().slice(0, 150);
  const phone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10);
  const email = String(req.body?.email || '').trim().slice(0, 190) || null;
  if (!fullName || !/^[6-9]\d{9}$/.test(phone)) {
    return res.status(400).json({ success: false, message: 'Enter your name and a valid 10-digit Indian mobile number.' });
  }
  try {
    await pool.execute(
      \`INSERT INTO llm_leads (full_name, phone, email, source) VALUES (?, ?, ?, 'CHATBOT')
       ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), email = VALUES(email), updated_at = CURRENT_TIMESTAMP\`,
      [fullName, phone, email]
    );
    const [[lead]] = await pool.query('SELECT id FROM llm_leads WHERE phone = ? LIMIT 1', [phone]);
    req.session.publicLeadId = lead.id;
    res.json({ success: true, message: 'Thanks! You can now chat with DNS AI.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/api/public/chat', async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!req.session.publicLeadId) return res.status(401).json({ success: false, message: 'Please share your contact details before starting the chat.' });
  if (!message || message.length > 12000) return res.status(400).json({ success: false, message: 'Enter a message (maximum 12,000 characters).' });
  try {
    let conversationId = req.session.publicConversationId;
    if (conversationId) {
      const [[existing]] = await pool.query('SELECT id FROM llm_conversations WHERE id = ? AND user_id IS NULL', [conversationId]);
      if (!existing) conversationId = null;
    }
    if (!conversationId) {
      const [created] = await pool.execute(
        'INSERT INTO llm_conversations (user_id, title) VALUES (NULL, ?)',
        [message.slice(0, 70)]
      );
      conversationId = created.insertId;
      req.session.publicConversationId = conversationId;
      await pool.execute('UPDATE llm_leads SET conversation_id = ? WHERE id = ?', [conversationId, req.session.publicLeadId]);
    }
    await pool.execute('INSERT INTO llm_messages (conversation_id, role, content) VALUES (?, ?, ?)', [conversationId, 'user', message]);
    const result = await answerFromKnowledgeBase(message);
    await pool.execute('INSERT INTO llm_messages (conversation_id, role, content) VALUES (?, ?, ?)', [conversationId, 'assistant', result.reply]);
    await pool.execute('UPDATE llm_conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [conversationId]);
    await pool.execute('UPDATE llm_leads SET last_message = ? WHERE id = ?', [message.slice(0, 1000), req.session.publicLeadId]);
    res.json({ success: true, conversationId, reply: result.reply, sources: result.sources, matchedChunks: result.matchedChunks });
  } catch (error) {
    res.status(502).json({ success: false, message: error.message });
  }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const [[leadCount]] = await pool.query('SELECT COUNT(*) AS total FROM llm_leads');
    const [[conversationCount]] = await pool.query('SELECT COUNT(*) AS total FROM llm_conversations');
    const [[messageCount]] = await pool.query('SELECT COUNT(*) AS total FROM llm_messages');
    const [[documentCount]] = await pool.query('SELECT COUNT(*) AS total FROM llm_documents');
    const [recentConversations] = await pool.query(
      'SELECT id, title, updated_at FROM llm_conversations ORDER BY updated_at DESC LIMIT 6'
    );
    const [recentLeads] = await pool.query(
      'SELECT id, full_name, phone, status, created_at FROM llm_leads ORDER BY created_at DESC LIMIT 6'
    );
    res.render('dashboard/index', {
      title: 'DNS AI Dashboard',
      currentUser: req.session.userName || 'Admin',
      stats: {
        leads: Number(leadCount.total),
        conversations: Number(conversationCount.total),
        messages: Number(messageCount.total),
        documents: Number(documentCount.total)
      },
      recentConversations,
      recentLeads
    });
  } catch (error) { next(error); }
});

router.get('/chat', requireAuth, async (req, res, next) => {
  try {
    const [conversations] = await pool.query(
      'SELECT id, title, updated_at FROM llm_conversations ORDER BY updated_at DESC LIMIT 30'
    );
    res.render('chat/index', {
      title: 'DNS AI Chatbot',
      conversations,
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
  const phone = String(req.body.phone || '').replace(/\D/g, '').slice(-10);
  const password = String(req.body.password || '');
  const twofactorApiKey = String(req.body.twofactor_api_key || '').trim();
  if (!fullName || !/^[6-9]\d{9}$/.test(phone)) return res.status(400).send('Enter a name and valid 10-digit Indian mobile number.');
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
      'SELECT id, title FROM llm_conversations WHERE id = ?',
      [conversationId]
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
    await connection.commit();

    const phoneMatch = message.match(/(?:\+?91[-\s]?)?([6-9]\d{9})/);
    if (phoneMatch) {
      const phone = phoneMatch[1];
      await pool.execute(
        `INSERT INTO llm_leads (full_name, phone, source, last_message, conversation_id)
         VALUES (?, ?, 'CHATBOT', ?, ?)
         ON DUPLICATE KEY UPDATE last_message = VALUES(last_message), conversation_id = VALUES(conversation_id), updated_at = CURRENT_TIMESTAMP`,
        ['Chat lead ' + phone.slice(-4), phone, message.slice(0, 1000), conversationId]
      );
    }

    const result = await answerFromKnowledgeBase(message);
    await pool.execute(
      'INSERT INTO llm_messages (conversation_id, role, content) VALUES (?, ?, ?)',
      [conversationId, 'assistant', result.reply]
    );
    await pool.execute('UPDATE llm_conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [conversationId]);
    res.json({
      success: true,
      conversationId,
      reply: result.reply,
      sources: result.sources,
      matchedChunks: result.matchedChunks
    });
  } catch (error) {
    if (connection) {
      try { await connection.rollback(); } catch {}
    }
    const status = error.message === 'Conversation not found.' ? 404 : 502;
    res.status(status).json({
      success: false,
      message: error.name === 'TimeoutError'
        ? 'AI request timed out. Try a shorter question.'
        : error.message.includes('fetch failed')
          ? 'Ollama is not reachable. Check that Ollama is running and both models are downloaded.'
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


// Lead management
router.get('/leads', requireAuth, async (req, res, next) => {
  try {
    const query = String(req.query.q || '').trim().slice(0, 100);
    const like = '%' + query + '%';
    const [leads] = await pool.query(
      "SELECT id, full_name, phone, email, source, status, created_at FROM llm_leads WHERE (? = '' OR full_name LIKE ? OR phone LIKE ? OR email LIKE ?) ORDER BY created_at DESC LIMIT 500",
      [query, like, like, like]
    );
    res.render('leads/index', { title: 'Leads · DNS LLM', leads, query });
  } catch (error) { next(error); }
});

router.post('/leads', requireAuth, async (req, res, next) => {
  const fullName = String(req.body.fullName || '').trim().slice(0, 150);
  const phone = String(req.body.phone || '').replace(/\D/g, '').slice(-10);
  const email = String(req.body.email || '').trim().slice(0, 190) || null;
  if (!fullName || !/^[6-9]\d{9}$/.test(phone)) return res.status(400).send('Enter a name and valid 10-digit Indian mobile number.');
  try {
    await pool.execute(
      `INSERT INTO llm_leads (full_name, phone, email, source) VALUES (?, ?, ?, 'MANUAL')
       ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), email = VALUES(email), updated_at = CURRENT_TIMESTAMP`,
      [fullName, phone, email]
    );
    res.redirect('/leads');
  } catch (error) { next(error); }
});

router.post('/leads/:id/status', requireAuth, async (req, res, next) => {
  const allowed = ['NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'LOST'];
  const status = String(req.body.status || '').toUpperCase();
  if (!allowed.includes(status)) return res.status(400).send('Invalid lead status.');
  try {
    await pool.execute('UPDATE llm_leads SET status = ? WHERE id = ?', [status, Number(req.params.id)]);
    res.redirect('/leads');
  } catch (error) { next(error); }
});

// PDF knowledge base and MongoDB Atlas Vector Search
const upload = multer({
  dest: path.resolve('uploads'),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (file.mimetype !== 'application/pdf' || path.extname(file.originalname).toLowerCase() !== '.pdf') {
      return callback(new Error('Only PDF files are allowed.'));
    }
    callback(null, true);
  }
});

router.get('/documents', requireAuth, async (req, res, next) => {
  try {
    const [documents] = await pool.query(
      'SELECT id, original_name, file_size, status, chunk_count, error_message, created_at FROM llm_documents ORDER BY created_at DESC LIMIT 200'
    );
    res.render('documents/index', {
      title: 'Knowledge Base · DNS LLM',
      documents,
      message: req.query.uploaded ? 'PDF uploaded and indexed successfully.' : null,
      error: req.query.error || null
    });
  } catch (error) { next(error); }
});

router.post('/documents', requireAuth, upload.single('pdf'), async (req, res) => {
  if (!req.file) return res.redirect('/documents?error=' + encodeURIComponent('Select a PDF file first.'));
  let documentId;
  try {
    const buffer = await readFile(req.file.path);
    const parsed = await pdfParse(buffer);
    if (!parsed.text?.trim()) throw new Error('No readable text found. Scanned PDFs need OCR before upload.');
    const chunks = splitIntoChunks(parsed.text);
    const [inserted] = await pool.execute(
      'INSERT INTO llm_documents (user_id, original_name, stored_name, file_size, status) VALUES (?, ?, ?, ?, ?)',
      [req.session.userId, path.basename(req.file.originalname).slice(0, 255), req.file.filename, req.file.size, 'PROCESSING']
    );
    documentId = inserted.insertId;
    const chunkCount = await saveDocumentChunks({
      documentId,
      originalName: path.basename(req.file.originalname),
      chunks
    });
    await pool.execute('UPDATE llm_documents SET status = ?, chunk_count = ? WHERE id = ?', ['READY', chunkCount, documentId]);
    res.redirect('/documents?uploaded=1');
  } catch (error) {
    if (documentId) {
      await pool.execute(
        'UPDATE llm_documents SET status = ?, error_message = ? WHERE id = ?',
        ['FAILED', String(error.message).slice(0, 500), documentId]
      ).catch(() => {});
    }
    res.redirect('/documents?error=' + encodeURIComponent(error.message));
  }
});

export default router;
