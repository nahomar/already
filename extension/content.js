/**
 * Content script — runs on Gmail + Calendar to give ALREADY context
 * about what the user is looking at, and show inline action overlays.
 */

(function () {
  if (window.__alreadyContentLoaded) return;
  window.__alreadyContentLoaded = true;

  const host = location.hostname;

  if (host.includes('mail.google.com')) {
    wireGmail();
  } else if (host.includes('calendar.google.com')) {
    wireCalendar();
  }

  function wireGmail() {
    // Watch for when an email is opened
    const observer = new MutationObserver(() => {
      const subject = document.querySelector('h2[data-thread-perm-id]')?.textContent;
      const sender = document.querySelector('.gD')?.getAttribute('email');
      if (!subject || !sender) return;

      const key = `${sender}|${subject}`;
      if (window.__alreadyLastEmailKey === key) return;
      window.__alreadyLastEmailKey = key;

      // Send context to background
      chrome.runtime.sendMessage({
        type: 'ingest_signal',
        sourceType: 'browser',
        signalType: 'email.viewed',
        categoryId: 'work',
        payload: {
          from: sender,
          subject,
          url: location.href,
          context: 'gmail_view',
        },
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function wireCalendar() {
    document.addEventListener('click', e => {
      const eventCard = (e.target).closest?.('[role="button"][data-eventid]');
      if (!eventCard) return;
      const title = eventCard.textContent ?? '';
      chrome.runtime.sendMessage({
        type: 'ingest_signal',
        sourceType: 'browser',
        signalType: 'calendar.viewed',
        categoryId: 'work',
        payload: { title, context: 'calendar_view' },
      });
    });
  }
})();
