import { getVectorCollection } from '../config/mongodb.js';

const ollamaUrl = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const embeddingModel = process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text';
const chatModel = process.env.OLLAMA_CHAT_MODEL || 'qwen2.5:0.5b';

async function createEmbedding(text) {
  const response = await fetch(ollamaUrl + '/api/embed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: embeddingModel, input: text }),
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) throw new Error('Ollama embedding error: ' + (await response.text()).slice(0, 300));
  const data = await response.json();
  const embedding = data.embeddings?.[0];
  if (!Array.isArray(embedding) || !embedding.length) throw new Error('Embedding model returned no vector.');
  return embedding;
}

export async function saveDocumentChunks({ documentId, originalName, chunks }) {
  const collection = getVectorCollection();
  const documents = [];
  for (let index = 0; index < chunks.length; index += 1) {
    const content = chunks[index].trim();
    if (!content) continue;
    const embedding = await createEmbedding(content);
    documents.push({
      documentId: String(documentId),
      originalName,
      chunkIndex: index,
      content,
      embedding,
      createdAt: new Date()
    });
  }
  if (documents.length) await collection.insertMany(documents);
  return documents.length;
}

export async function removeDocumentChunks(documentId) {
  await getVectorCollection().deleteMany({ documentId: String(documentId) });
}

export async function answerFromKnowledgeBase(question) {
  const embedding = await createEmbedding(question);
  const collection = getVectorCollection();
  const matches = await collection.aggregate([
    {
      $vectorSearch: {
        index: process.env.MONGODB_VECTOR_INDEX || 'vector_index',
        path: 'embedding',
        queryVector: embedding,
        numCandidates: 100,
        limit: Number(process.env.RAG_TOP_K || 5)
      }
    },
    {
      $project: {
        _id: 0,
        content: 1,
        originalName: 1,
        documentId: 1,
        chunkIndex: 1,
        score: { $meta: 'vectorSearchScore' }
      }
    }
  ]).toArray();

  const context = matches.map((item, index) =>
    '[Source ' + (index + 1) + ': ' + item.originalName + ', chunk ' + item.chunkIndex + ']\n' + item.content
  ).join('\n\n');

  const prompt = context
    ? 'Answer the user using only the supplied document context. If the answer is not present, clearly say that the uploaded documents do not contain the answer. Do not invent facts. Cite source filenames in a short Sources section.\n\nDOCUMENT CONTEXT:\n' + context + '\n\nQUESTION:\n' + question
    : 'The knowledge base has no matching document chunks. Tell the user that no relevant uploaded PDF information was found and do not pretend that a document was consulted.\n\nQUESTION:\n' + question;

  const response = await fetch(ollamaUrl + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: chatModel,
      stream: false,
      messages: [{ role: 'user', content: prompt }]
    }),
    signal: AbortSignal.timeout(180000)
  });
  if (!response.ok) throw new Error('Ollama chat error: ' + (await response.text()).slice(0, 300));
  const data = await response.json();
  return {
    reply: data.message?.content?.trim() || 'I could not generate a response.',
    sources: [...new Set(matches.map((item) => item.originalName))],
    matchedChunks: matches.length
  };
}

export function splitIntoChunks(text, maxLength = 1100, overlap = 150) {
  const normalized = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const chunks = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + maxLength, normalized.length);
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf(' ', end);
      if (boundary > start + Math.floor(maxLength * 0.6)) end = boundary;
    }
    chunks.push(normalized.slice(start, end));
    if (end >= normalized.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}
