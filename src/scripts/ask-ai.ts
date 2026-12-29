interface HistoryTurn {
  role: 'user' | 'model';
  text: string;
}

const ALLOWED_LINK_HOSTS = [
  'nsueee.com',
  'northsouth.edu',
  'northsouth.instructure.com',
  'ieeensusb.org',
  'nsusc.acm.org',
  'dash.nsuacmsc.org',
  'facebook.com',
  'docs.google.com',
  'forms.gle'
];

const URL_RE = /https:\/\/[^\s<>")']+/g;
const MAX_LOCAL_HISTORY = 4;
const MAX_CHARS = 500;
const SHOW_COUNT_AT = 380;

function isAllowedLink(rawUrl: string): string | null {
  let cleaned = rawUrl.replace(/[.,;:!?]+$/, '');
  while (cleaned.endsWith(')') && (cleaned.match(/\(/g) || []).length < (cleaned.match(/\)/g) || []).length) {
    cleaned = cleaned.slice(0, -1);
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const ok = ALLOWED_LINK_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
    return ok ? parsed.toString() : null;
  } catch {
    return null;
  }
}

// Safely populates a bubble using DOM text nodes and allowlisted HTTPS links only.
function renderSafePlainText(target: HTMLElement, text: string): void {
  target.textContent = '';
  let lastIndex = 0;
  for (const match of text.matchAll(URL_RE)) {
    const start = match.index ?? 0;
    const raw = match[0];
    if (start > lastIndex) {
      target.appendChild(document.createTextNode(text.slice(lastIndex, start)));
    }
    const safeUrl = isAllowedLink(raw);
    if (safeUrl) {
      const a = document.createElement('a');
      a.href = safeUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = safeUrl;
      target.appendChild(a);
    } else {
      target.appendChild(document.createTextNode(raw));
    }
    lastIndex = start + raw.length;
  }
  if (lastIndex < text.length) {
    target.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function initTipoli(): void {
  // Belt-and-suspenders guard: never initialize on /admin or /admin/*
  if (/^\/admin(\/|$)/.test(window.location.pathname)) {
    const existing = document.getElementById('askAiRoot');
    if (existing) existing.remove();
    return;
  }

  const root = document.getElementById('askAiRoot');
  const launcher = document.getElementById('askAiLauncher') as HTMLButtonElement | null;
  const panel = document.getElementById('askAiPanel');
  const closeBtn = document.getElementById('askAiClose') as HTMLButtonElement | null;
  const clearBtn = document.getElementById('askAiClear') as HTMLButtonElement | null;
  const messages = document.getElementById('askAiMessages');
  const starters = document.getElementById('askAiStarters');
  const form = document.getElementById('askAiForm') as HTMLFormElement | null;
  const input = document.getElementById('askAiInput') as HTMLTextAreaElement | null;
  const sendBtn = document.getElementById('askAiSend') as HTMLButtonElement | null;
  const charCount = document.getElementById('askAiCharCount');

  if (!root || !launcher || !panel || !messages || !form || !input || !sendBtn) return;

  const apiUrl = root.dataset.apiUrl?.trim() || '';
  const defaultStarters = starters ? Array.from(starters.querySelectorAll('button')).map((b) => b.dataset.askaiStarter || '') : [];
  let history: HistoryTurn[] = [];
  let busy = false;

  function syncComposerState(): void {
    if (!input || !sendBtn) return;
    const len = input.value.length;
    const hasText = input.value.trim().length > 0;
    sendBtn.disabled = busy || !hasText;

    if (charCount) {
      charCount.hidden = len < SHOW_COUNT_AT;
      charCount.textContent = `${len}/${MAX_CHARS}`;
    }

    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 112)}px`;
  }

  function setOpen(open: boolean): void {
    if (!root || !panel || !launcher) return;
    panel.hidden = !open;
    root.classList.toggle('is-open', open);
    launcher.setAttribute('aria-expanded', String(open));
    launcher.setAttribute('aria-label', open ? 'Close TIPOLI' : 'Open TIPOLI');
    if (open) {
      requestAnimationFrame(() => input?.focus());
    } else {
      launcher.focus();
    }
  }

  function scrollToBottom(): void {
    if (!messages) return;
    messages.scrollTop = messages.scrollHeight;
  }

  function appendMessage(role: 'user' | 'bot' | 'error' | 'note', text: string): HTMLElement {
    const row = document.createElement('div');
    row.className = `askai-row ${role === 'user' ? 'askai-row--user' : 'askai-row--bot'}`;

    const bubble = document.createElement('div');
    bubble.className =
      role === 'user'
        ? 'askai-bubble askai-bubble--user'
        : role === 'error'
          ? 'askai-bubble askai-bubble--bot askai-bubble--error'
          : role === 'note'
            ? 'askai-bubble askai-bubble--bot askai-bubble--note'
            : 'askai-bubble askai-bubble--bot';
    renderSafePlainText(bubble, text);
    row.appendChild(bubble);

    messages!.appendChild(row);
    scrollToBottom();
    return bubble;
  }

  function appendTyping(): HTMLElement {
    const row = document.createElement('div');
    row.className = 'askai-row askai-row--bot';
    const bubble = document.createElement('div');
    bubble.className = 'askai-bubble askai-bubble--bot askai-typing';
    bubble.setAttribute('aria-label', 'TIPOLI is typing');
    for (let i = 0; i < 3; i++) {
      const dot = document.createElement('span');
      dot.className = 'askai-dot';
      bubble.appendChild(dot);
    }
    row.appendChild(bubble);
    messages!.appendChild(row);
    scrollToBottom();
    return row;
  }

  function buildWelcomeAndStarters(): void {
    if (!messages) return;
    messages.textContent = '';

    const welcome = document.createElement('div');
    welcome.className = 'askai-welcome';
    const p = document.createElement('p');
    p.className = 'askai-welcome-text';
    p.textContent = "Hi, I'm TIPOLI. Ask about NSU BS-EEE courses, policies, labs, or notices.";
    welcome.appendChild(p);
    messages.appendChild(welcome);

    const starterWrap = document.createElement('div');
    starterWrap.id = 'askAiStarters';
    starterWrap.className = 'askai-starters';
    starterWrap.setAttribute('aria-label', 'Quick questions');

    for (const q of defaultStarters) {
      if (!q) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'askai-starter';
      btn.dataset.askaiStarter = q;
      btn.textContent = q;
      btn.addEventListener('click', () => {
        void sendQuestion(q);
      });
      starterWrap.appendChild(btn);
    }
    messages.appendChild(starterWrap);
  }

  function setBusy(state: boolean): void {
    busy = state;
    if (input) input.disabled = state;
    syncComposerState();
  }

  async function sendQuestion(rawQuestion: string): Promise<void> {
    const question = rawQuestion.trim();
    if (!question || busy) return;
    if (question.length > MAX_CHARS) {
      appendMessage('error', `Please keep your question under ${MAX_CHARS} characters.`);
      return;
    }

    const activeStarters = document.getElementById('askAiStarters');
    if (activeStarters) activeStarters.hidden = true;

    appendMessage('user', question);
    if (input) {
      input.value = '';
      syncComposerState();
    }

    if (!apiUrl) {
      appendMessage('error', 'TIPOLI is not connected yet. Please browse Course Map, Notices, and Infos.');
      return;
    }

    setBusy(true);
    const typingRow = appendTyping();

    try {
      const resp = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: question,
          history: history.slice(-MAX_LOCAL_HISTORY)
        })
      });

      typingRow.remove();

      let data: { reply?: unknown; error?: unknown; privacyWarning?: unknown } = {};
      try {
        data = (await resp.json()) as { reply?: unknown; error?: unknown; privacyWarning?: unknown };
      } catch {
        data = {};
      }

      if (!resp.ok) {
        const friendly =
          typeof data.error === 'string' && data.error.trim()
            ? data.error.trim()
            : resp.status === 429
              ? 'TIPOLI is busy right now. Please wait a few seconds and try again.'
              : 'TIPOLI could not reply right now. Please try again shortly.';
        appendMessage('error', friendly);
        return;
      }

      const replyText = typeof data.reply === 'string' ? data.reply.trim() : '';
      if (!replyText) {
        appendMessage('error', 'No reply received. Please try again.');
        return;
      }

      appendMessage('bot', replyText);
      if (data.privacyWarning === true) {
        appendMessage('note', "Reminder: Don't share student IDs, phone numbers, emails, or passwords.");
      }

      history.push({ role: 'user', text: question });
      history.push({ role: 'model', text: replyText });
      if (history.length > MAX_LOCAL_HISTORY) {
        history = history.slice(-MAX_LOCAL_HISTORY);
      }
    } catch {
      typingRow.remove();
      appendMessage('error', 'TIPOLI is temporarily unreachable. Please try again in a moment.');
    } finally {
      setBusy(false);
      input?.focus();
    }
  }

  launcher.addEventListener('click', () => {
    setOpen(panel.hidden);
  });

  closeBtn?.addEventListener('click', () => {
    setOpen(false);
  });

  clearBtn?.addEventListener('click', () => {
    history = [];
    buildWelcomeAndStarters();
    input.focus();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void sendQuestion(input.value);
  });

  input.addEventListener('input', syncComposerState);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(input.value);
    }
  });

  document.querySelectorAll<HTMLButtonElement>('[data-askai-starter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.askaiStarter || '';
      void sendQuestion(q);
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) {
      setOpen(false);
    }
  });

  syncComposerState();
}

initTipoli();
