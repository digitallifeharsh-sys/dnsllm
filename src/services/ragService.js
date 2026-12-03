import { pool } from '../config/database.js';
import embeddingService from './embeddingService.js';

function splitIntoChunks(text, size = 1100, overlap = 160) {
  const clean = text.replace(/\\s+/g, ' ').trim();
  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    if (end < clean.length) {
      const boundary = clean.lastIndexOf(' ', end);
      if (boundary > start + Math.floor(size * 0.65)) end = boundary;
    }
    const part = clean.slice(start, end).trim();
    if (part.length > 80) chunks.push(part);
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}
function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; normA += a[i] ** 2; normB += b[i] ** 2; }
  return normA && normB ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
}
const ragService = {
  async indexDocument(documentId, filePath) {
    const pdfParse = (await import('pdf-parse')).default;
    const fs = await import('node:fs/promises');
    const parsed = await pdfParse(await fs.readFile(filePath));
    const chunks = splitIntoChunks(parsed.text || '');
    if (!chunks.length) throw new Error('No readable text found. Scanned PDFs require OCR.');
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      for (let i = 0; i < chunks.length; i++) {
        const vector = await embeddingService.embed(chunks[i]);
        if (!vector.length) throw new Error('Embedding model returned an empty vector.');
        await connection.execute(
          'INSERT INTO llm_document_chunks (document_id, chunk_index, content, embedding_json) VALUES (?, ?, ?, ?)',
          [documentId, i, chunks[i], JSON.stringify(vector)]
        );
      }
      await connection.execute("UPDATE llm_documents SET status='READY', chunk_count=?, error_message=NULL WHERE id=?", [chunks.length, documentId]);
      await connection.commit();
      return chunks.length;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
  },
  async markFailed(documentId, error) {
    await pool.execute("UPDATE llm_documents SET status='FAILED', error_message=? WHERE id=?", [String(error.message || error).slice(0, 490), documentId]);
  },
  async buildContext(question, userId, limit = 5) {
    const [[available]] = await pool.query("SELECT COUNT(*) AS total FROM llm_documents WHERE user_id=? AND status='READY'", [userId]);
    if (!Number(available.total)) return '';
    const queryVector = await embeddingService.embed(question);
    const [rows] = await pool.query(
      "SELECT c.content,c.embedding_json,d.original_name FROM llm_document_chunks c INNER JOIN llm_documents d ON d.id=c.document_id WHERE d.user_id=? AND d.status='READY'",
      [userId]
    );
    const ranked = rows.map(row => {
      let vector = [];
      try { vector = JSON.parse(row.embedding_json); } catch {}
      return { content: row.content, source: row.original_name, score: cosineSimilarity(queryVector, vector) };
    }).filter(row => row.score > 0.12).sort((a,b) => b.score-a.score).slice(0,limit);
    return ranked.map((row,i) => `[Source ${i+1}: ${row.source}]\\n${row.content}`).join('\\n\\n');
  }
};
export default ragService;
