import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import helmet from 'helmet';
import { initializeDatabase } from './src/config/database.js';
import { sessionMiddleware } from './src/config/session.js';
import webRoutes from './src/routes/webRoutes.js';
import { notFoundHandler, errorHandler } from './src/middlewares/errorMiddleware.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = Number(process.env.PORT || 8100);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'src/views'));
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(sessionMiddleware);
app.use('/', webRoutes);
app.get('/health', (_req, res) => res.json({ ok: true, app: 'DNS LLM' }));
app.use(notFoundHandler);
app.use(errorHandler);

async function start() {
  await initializeDatabase();
  app.listen(PORT, '0.0.0.0', () => console.log(`DNS LLM running at http://localhost:${PORT}`));
}
start().catch((error) => {
  console.error('DNS LLM startup failed:', error.message);
  process.exit(1);
});
