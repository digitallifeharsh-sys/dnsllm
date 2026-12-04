const form = document.querySelector('#chat-form');
const input = document.querySelector('#message-input');
const messages = document.querySelector('#messages');
const sendButton = document.querySelector('#send-button');
const statusText = document.querySelector('#status');

function addMessage(role, content) {
  document.querySelector('#welcome')?.remove();
  const article = document.createElement('article');
  article.className = role === 'user'
    ? 'ml-auto max-w-[90%] rounded-2xl bg-indigo-600 px-5 py-4 text-white'
    : 'mr-auto max-w-[90%] rounded-2xl border border-slate-800 bg-slate-900 px-5 py-4 text-slate-200';
  const label = document.createElement('p');
  label.className = 'mb-2 text-xs font-semibold uppercase tracking-wide opacity-60';
  label.textContent = role === 'user' ? 'You' : 'DNS AI';
  const body = document.createElement('p');
  body.className = 'whitespace-pre-wrap break-words text-sm leading-7';
  body.textContent = content;
  article.append(label, body);
  messages.append(article);
  messages.scrollTop = messages.scrollHeight;
  return body;
}

async function sendMessage(text) {
  const message = text.trim();
  if (!message || sendButton.disabled) return;
  addMessage('user', message);
  input.value = '';
  sendButton.disabled = true;
  statusText.textContent = 'Searching knowledge base and generating answer...';
  const pending = addMessage('assistant', 'Working...');
  try {
    const response = await fetch('/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, conversationId: window.DNS_LLM.conversationId })
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message || 'Request failed');
    window.DNS_LLM.conversationId = data.conversationId;
    pending.textContent = data.reply + (data.sources?.length ? '\n\nSources: ' + data.sources.join(', ') : '');
    statusText.textContent = data.matchedChunks ? 'Answered using ' + data.matchedChunks + ' document chunks' : 'Answered without a matching PDF source';
    if (window.location.pathname === '/chat' && data.conversationId) history.replaceState({}, '', '/chat/' + data.conversationId);
  } catch (error) {
    pending.textContent = error.message;
    statusText.textContent = 'Could not complete request';
  } finally {
    sendButton.disabled = false;
    input.focus();
    messages.scrollTop = messages.scrollHeight;
  }
}
form?.addEventListener('submit', (event) => { event.preventDefault(); sendMessage(input.value); });
document.querySelectorAll('.prompt-card').forEach((button) => button.addEventListener('click', () => { input.value = button.dataset.prompt || ''; input.focus(); }));
document.querySelector('#new-chat')?.addEventListener('click', () => { window.DNS_LLM.conversationId = null; window.location.href = '/chat'; });
input?.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); } });
