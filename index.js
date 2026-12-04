import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import helmet from 'helmet';
import session from 'express-session';
import { initializeDatabase } from './src/config/database.js';
import { connectMongoDB } from './src/config/mongodb.js';
import authRoutes from './src/routes/authRoutes.js';
import dashboardRoutes from './src/routes/dashboardRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 8100);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'src/views'));
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.urlencoded({ extended: true }));
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  name: 'dnsllm.sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000
  }
}));

app.use('/', authRoutes);
app.use('/', dashboardRoutes);
app.get('/health', (_req, res) => res.json({ ok: true, app: 'DNS LLM' }));
app.use((req, res) => res.status(404).render('errors/404', { title: 'Page not found' }));
app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).send('Internal server error.');
});

async function start() {
  await initializeDatabase();
  await connectMongoDB();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DNS LLM running at http://localhost:${PORT}`);
  });
}

start().catch((error) => {
  console.error('DNS LLM startup failed:', error.message);
  process.exit(1);
});
