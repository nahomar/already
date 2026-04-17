const input = document.getElementById('input');
const btn = document.getElementById('send');
const response = document.getElementById('response');

btn.addEventListener('click', async () => {
  const text = input.value.trim();
  if (!text) return;

  btn.disabled = true;
  response.classList.remove('visible');
  response.textContent = '';

  const isResearch = /^(research|find out|look up|what (is|are)|explain|compare)/i.test(text);
  const messageType = isResearch ? 'research' : 'voice_input';
  const payload = isResearch ? { type: 'research', question: text } : { type: 'voice_input', input: text };

  chrome.runtime.sendMessage(payload, result => {
    btn.disabled = false;
    if (!result?.ok) {
      response.textContent = `Error: ${result?.error ?? 'unknown'}`;
    } else {
      const data = result.data;
      response.textContent = data.response ?? JSON.stringify(data, null, 2);
    }
    response.classList.add('visible');
  });
});

input.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    btn.click();
  }
});
