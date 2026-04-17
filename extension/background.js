/**
 * ALREADY browser extension — background service worker.
 *
 * Handles:
 *   - Cross-page signal streaming from the server (SSE or polling)
 *   - Notification display when YELLOW actions need review
 *   - Side-panel open on keyboard shortcut
 *   - Quick-command popup
 */

const API_BASE = 'http://localhost:3001';
const USER_ID = 'demo-user';

// ── Storage helpers ──────────────────────────────────────────

async function getState() {
  const { alreadyState } = await chrome.storage.local.get('alreadyState');
  return alreadyState ?? { pendingCount: 0, lastSignalAt: null };
}

async function setState(patch) {
  const current = await getState();
  await chrome.storage.local.set({ alreadyState: { ...current, ...patch } });
}

// ── Action polling (replace with SSE when server supports it for web) ────

const POLL_INTERVAL_MINUTES = 1;

chrome.alarms.create('already-poll', { periodInMinutes: POLL_INTERVAL_MINUTES });
chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name !== 'already-poll') return;
  await pollForActions();
});

async function pollForActions() {
  try {
    const res = await fetch(`${API_BASE}/api/actions?zone=yellow&status=awaiting_review`);
    if (!res.ok) return;
    const { actions = [] } = await res.json();

    const prev = await getState();
    const newActions = actions.filter(a => !(prev.seenIds ?? []).includes(a.id));

    if (newActions.length > 0) {
      await setState({
        pendingCount: actions.length,
        lastSignalAt: new Date().toISOString(),
        seenIds: actions.map(a => a.id),
      });

      await chrome.action.setBadgeText({ text: String(actions.length) });
      await chrome.action.setBadgeBackgroundColor({ color: '#FF9F0A' });

      for (const action of newActions.slice(0, 3)) {
        chrome.notifications.create(`already-${action.id}`, {
          type: 'basic',
          iconUrl: 'icons/icon-128.png',
          title: 'ALREADY',
          message: `${action.icon ?? '◆'} ${action.title}`,
          contextMessage: action.subtitle,
          buttons: [{ title: 'Approve' }, { title: 'Dismiss' }],
        });
      }
    }
  } catch (err) {
    console.warn('[ALREADY] Poll failed:', err);
  }
}

// ── Notification button clicks ──────────────────────────────

chrome.notifications.onButtonClicked.addListener(async (id, buttonIndex) => {
  if (!id.startsWith('already-')) return;
  const actionId = id.substring('already-'.length);
  const endpoint = buttonIndex === 0 ? 'approve' : 'dismiss';

  try {
    await fetch(`${API_BASE}/api/actions/${actionId}/${endpoint}`, { method: 'POST' });
    chrome.notifications.clear(id);
  } catch (err) {
    console.error('[ALREADY] Button action failed:', err);
  }
});

// ── Keyboard shortcuts ──────────────────────────────────────

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'open-sidepanel' && tab?.id !== undefined) {
    await chrome.sidePanel.open({ tabId: tab.id });
  } else if (command === 'quick-command') {
    await chrome.action.openPopup().catch(() => {});
  }
});

// ── Messages from content scripts and popup ─────────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'ingest_signal') {
    fetch(`${API_BASE}/api/signals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: USER_ID,
        sourceType: msg.sourceType ?? 'browser',
        signalType: msg.signalType ?? 'browser.context',
        categoryId: msg.categoryId ?? 'work',
        payload: msg.payload,
      }),
    })
      .then(r => r.json())
      .then(data => sendResponse({ ok: true, data }))
      .catch(err => sendResponse({ ok: false, error: err?.message }));
    return true;
  }

  if (msg?.type === 'voice_input') {
    fetch(`${API_BASE}/api/voice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: USER_ID, input: msg.input, history: msg.history ?? [] }),
    })
      .then(r => r.json())
      .then(data => sendResponse({ ok: true, data }))
      .catch(err => sendResponse({ ok: false, error: err?.message }));
    return true;
  }

  if (msg?.type === 'research') {
    fetch(`${API_BASE}/api/research`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: USER_ID, question: msg.question, speakable: false }),
    })
      .then(r => r.json())
      .then(data => sendResponse({ ok: true, data }))
      .catch(err => sendResponse({ ok: false, error: err?.message }));
    return true;
  }
});

// Initial poll on install/startup
chrome.runtime.onInstalled.addListener(() => {
  void pollForActions();
});
chrome.runtime.onStartup.addListener(() => {
  void pollForActions();
});
