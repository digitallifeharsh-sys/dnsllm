const leadForm = document.querySelector('#lead-form');
const leadGate = document.querySelector('#lead-gate');
const chatPanel = document.querySelector('#chat-panel');
const leadError = document.querySelector('#lead-error');
const chatForm = document.querySelector('#public-chat-form');
const messageInput = document.querySelector('#public-message');
const messageList = document.querySelector('#public-messages');
const sendButton = document.querySelector('#public-send');
const statusText = document.querySelector('#public-status');

leadForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  leadError.textContent = '';
  const formData = new FormData(leadForm);
  const payload = Object.fromEntries(formData.entries());
  try {
    const response = await fetch('/api/public/leads', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message || 'Could not save details.');
    leadGate.classList.add('hidden');
    chatPanel.classList.remove('hidden');
    messageInput.focus();
  } catch (error) {
    leadError.textContent = error.message;
  }
});

function appendMessage(role, content) {
  const bubble = document.createElement('div');
  bubble.className = role === 'user'
    ? 'ml-auto max-w-[88%] rounded-2xl bg-indigo-600 p-4 text-sm leading-6 text-white'
    : 'mr-auto max-w-[88%] rounded-2xl border border-slate-800 bg-slate-900 p-4 text-sm leading-6 text-slate-200';
  bubble.textContent = content;
  messageList.append(bubble);
  messageList.scrollTop = messageList.scrollHeight;
  return bubble;
}

chatForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = messageInput.value.trim();
  if (!message || sendButton.disabled) return;
  appendMessage('user', message);
  messageInput.value = '';
  sendButton.disabled = true;
  statusText.textContent = 'Searching documents and preparing an answer...';
  const pending = appendMessage('assistant', 'Please wait...');
  try {
    const response = await fetch('/api/public/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message })
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message || 'Chat request failed.');
    pending.textContent = data.reply + (data.sources?.length ? '\n\nSources: ' + data.sources.join(', ') : '');
    statusText.textContent = data.matchedChunks ? 'Answered from ' + data.matchedChunks + ' document chunks' : 'No matching PDF source found';
  } catch (error) {
    pending.textContent = error.message;
    statusText.textContent = 'Could not complete request';
  } finally {
    sendButton.disabled = false;
    messageInput.focus();
    messageList.scrollTop = messageList.scrollHeight;
  }
});
