// The public homepage guide sends only public-site questions and a short
// in-memory chat history; nothing is written to browser storage.
const chatbot = document.querySelector('[data-chatbot]');

// Leave every other page untouched when its partial did not load the widget.
if (chatbot) {
  // Cache the controls once so each event uses the same accessible elements.
  const toggle = chatbot.querySelector('[data-chatbot-toggle]');
  const close = chatbot.querySelector('[data-chatbot-close]');
  const panel = chatbot.querySelector('#chatbot-panel');
  const form = chatbot.querySelector('[data-chatbot-form]');
  const input = chatbot.querySelector('#chatbot-question');
  const submit = chatbot.querySelector('[data-chatbot-submit]');
  const messages = chatbot.querySelector('[data-chatbot-messages]');
  const status = chatbot.querySelector('[data-chatbot-status]');

  // Conversation context exists only until the visitor reloads or closes the page.
  const history = [];

  // Convert model output to text nodes so a response can never inject markup.
  const appendMessage = (role, text, supportPath = null) => {
    const item = document.createElement('li');
    item.className = `chatbot__message chatbot__message--${role === 'user' ? 'user' : 'assistant'}`;
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    item.append(paragraph);

    // Only fixed same-site links can appear, even if a model response is manipulated.
    const supportLinks = {
      '/contact?type=donor': 'Talk with SRCA about giving',
      '/get-involved': 'Explore ways to get involved',
    };
    if (supportLinks[supportPath]) {
      const link = document.createElement('a');
      link.href = supportPath;
      link.textContent = supportLinks[supportPath];
      item.append(link);
    }

    // Keep the newest turn visible without moving keyboard focus.
    messages.append(item);
    messages.scrollTop = messages.scrollHeight;
  };

  // The closed panel does not cover page content until a visitor asks for it.
  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) input.focus();
    else toggle.focus();
  };

  // Let the visitor close the panel by button or Escape and return focus safely.
  toggle.addEventListener('click', () => setOpen(panel.hidden));
  close.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) setOpen(false);
  });

  // Suggested questions fill the same labelled field, keeping one submit path.
  chatbot.querySelectorAll('[data-chatbot-prompt]').forEach((button) => {
    button.addEventListener('click', () => {
      input.value = button.dataset.chatbotPrompt;
      form.requestSubmit();
    });
  });

  // Submit a bounded question and the last three exchanges to the same-site route.
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || question.length > 600 || submit.disabled) return;

    appendMessage('user', question);
    input.value = '';
    input.disabled = true;
    submit.disabled = true;
    status.textContent = 'Thinking…';

    try {
      // Same-origin JSON keeps the API key on the server and avoids third-party scripts.
      const response = await fetch('/api/public-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, history: history.slice(-6) }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'The assistant could not answer just now.');

      // Add the fixed support link only when the visitor asks about giving or getting involved.
      appendMessage('assistant', payload.answer, payload.supportPath);
      history.push({ role: 'user', text: question }, { role: 'model', text: payload.answer });
      history.splice(0, Math.max(0, history.length - 6));
      status.textContent = '';
    } catch (error) {
      // Keep failures useful and local; do not log visitor text in the browser console.
      appendMessage('assistant', error.message || 'The assistant is unavailable right now. Please try again later.');
      status.textContent = '';
    } finally {
      // Restore the controls even when the provider is offline or rate-limited.
      input.disabled = false;
      submit.disabled = false;
      input.focus();
    }
  });
}
