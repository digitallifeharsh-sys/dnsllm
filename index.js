import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import session from 'express-session';
import { pool, initializeDatabase } from './src/config/database.js';

const app = express();
const PORT = Number(process.env.PORT || 8100);
const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const CHAT_MODEL = process.env.OLLAMA_CHAT_MODEL || 'qwen2.5:0.5b';

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  name: 'dnsllm.sid',
  secret: process.env.SESSION_SECRET || 'change-this-development-secret-now',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 }
}));

app.get('/health', (_req, res) => res.json({ ok: true, app: 'DNS LLM', ollama: OLLAMA_URL, model: CHAT_MODEL }));

app.get('/', (_req, res) => res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DNS LLM</title><style>body{font:16px system-ui;background:#0b1220;color:#e8eefc;max-width:850px;margin:40px auto;padding:20px}main{background:#141f33;padding:24px;border-radius:16px}textarea{width:100%;min-height:110px;background:#0b1220;color:white;border:1px solid #35445f;border-radius:8px;padding:12px}button{background:#5b8cff;color:white;border:0;padding:12px 20px;border-radius:8px;cursor:pointer;margin-top:10px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#0b1220;padding:16px;border-radius:8px;min-height:120px}</style></head><body><main><h1>DNS LLM Assistant</h1><p>Local AI powered by Ollama · Model: ${CHAT_MODEL}</p><textarea id="prompt" placeholder="Apna sawal likho..."></textarea><button id="send">Send message</button><h3>Response</h3><pre id="answer">Ready.</pre></main><script>document.getElementById('send').onclick=async()=>{const p=document.getElementById('prompt').value;const a=document.getElementById('answer');if(!p.trim())return;a.textContent='Thinking...';try{const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:p})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Request failed');a.textContent=d.reply}catch(e){a.textContent=e.message}};</script></body></html>`));

app.post('/api/chat', async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message || message.length > 12000) return res.status(400).json({ error: 'Message is required (max 12000 characters).' });
  try {
    const response = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: CHAT_MODEL, stream: false, messages: [{ role: 'user', content: message }] }),
      signal: AbortSignal.timeout(180000)
    });
    if (!response.ok) {
      const detail = await response.text();
      return res.status(502).json({ error: `Ollama returned ${response.status}: ${detail.slice(0, 400)}` });
    }
    const data = await response.json();
    res.json({ reply: data.message?.content || 'No response from model.' });
  } catch (error) {
    res.status(502).json({ error: `Cannot reach Ollama at ${OLLAMA_URL}. Check that Ollama is running and the model is downloaded. Details: ${error.message}` });
  }
});

async function start() {
  if (process.env.DB_HOST) await initializeDatabase();
  app.listen(PORT, '0.0.0.0', () => console.log(`DNS LLM running on http://localhost:${PORT}`));
}
start().catch((error) => { console.error('Startup failed:', error); process.exit(1); });
