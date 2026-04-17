const API_BASE = 'http://localhost:3001';
const pendingEl = document.getElementById('pending');
const handledEl = document.getElementById('handled');

async function render() {
  try {
    const [pendingRes, handledRes] = await Promise.all([
      fetch(`${API_BASE}/api/actions?zone=yellow&status=awaiting_review`),
      fetch(`${API_BASE}/api/actions?zone=green`),
    ]);
    const pending = (await pendingRes.json()).actions ?? [];
    const handled = (await handledRes.json()).actions ?? [];

    renderList(pendingEl, pending, true);
    renderList(handledEl, handled.slice(0, 10), false);
  } catch (err) {
    pendingEl.innerHTML = `<div class="empty">Server offline</div>`;
    handledEl.innerHTML = '';
  }
}

function renderList(container, actions, showActions) {
  if (actions.length === 0) {
    container.innerHTML = `<div class="empty">Nothing yet.</div>`;
    return;
  }
  container.innerHTML = actions.map(a => `
    <div class="action">
      <div class="icon">${a.icon ?? '◆'}</div>
      <div class="action-content">
        ${escape(a.title)}
        ${a.subtitle ? `<div class="action-subtitle">${escape(a.subtitle)}</div>` : ''}
      </div>
      ${showActions ? `
        <button class="btn btn-approve" data-approve="${a.id}">Approve</button>
        <button class="btn btn-dismiss" data-dismiss="${a.id}">Skip</button>
      ` : ''}
    </div>
  `).join('');

  container.querySelectorAll('[data-approve]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-approve');
      await fetch(`${API_BASE}/api/actions/${id}/approve`, { method: 'POST' });
      void render();
    });
  });
  container.querySelectorAll('[data-dismiss]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-dismiss');
      await fetch(`${API_BASE}/api/actions/${id}/dismiss`, { method: 'POST' });
      void render();
    });
  });
}

function escape(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

render();
setInterval(render, 15_000);
