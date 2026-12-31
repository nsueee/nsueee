const KEY = 'nsueee-theme';
const root = document.documentElement;
const themeBtn = document.getElementById('themeToggle');

function syncThemeLabel() {
  const current = root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const label = current === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  if (themeBtn) {
    themeBtn.setAttribute('aria-label', label);
    themeBtn.setAttribute('title', label);
  }
}
syncThemeLabel();

themeBtn?.addEventListener('click', () => {
  const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  root.setAttribute('data-theme', next);
  try { localStorage.setItem(KEY, next); } catch { /* ignore storage errors */ }
  syncThemeLabel();
});

// Seasonal exam banner visibility (Asia/Dhaka time) + dismiss
const examBanner = document.getElementById('examBanner');
const examBannerDismiss = document.getElementById('examBannerDismiss');
if (examBanner) {
  const start = examBanner.dataset.start || '';
  const end = examBanner.dataset.end || '';
  const tz = examBanner.dataset.tz || 'Asia/Dhaka';
  if (start && end) {
    try {
      const todayDhaka = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
      examBanner.hidden = !(todayDhaka >= start && todayDhaka <= end);
    } catch { /* keep build-time visibility */ }
  }
}
examBannerDismiss?.addEventListener('click', () => {
  if (examBanner) examBanner.hidden = true;
});

const menuBtn = document.getElementById('menuToggle');
const mobileMenu = document.getElementById('mobileMenu');
const headerEl = document.querySelector('.site-header');

function setMobileMenu(open: boolean) {
  if (!mobileMenu || !menuBtn) return;
  mobileMenu.hidden = !open;
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
}

menuBtn?.addEventListener('click', () => {
  if (!mobileMenu) return;
  setMobileMenu(mobileMenu.hidden);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && mobileMenu && !mobileMenu.hidden) {
    setMobileMenu(false);
    menuBtn?.focus();
  }
});

document.addEventListener('click', (e) => {
  if (!mobileMenu || mobileMenu.hidden) return;
  if (headerEl && !headerEl.contains(e.target as Node)) {
    setMobileMenu(false);
  }
});

window.addEventListener('resize', () => {
  if (window.innerWidth > 900 && mobileMenu && !mobileMenu.hidden) {
    setMobileMenu(false);
  }
});

// PWA Add to Home Screen install banner (dismissible, zero tracking)
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const PWA_DISMISS_KEY = 'nsueee_pwa_dismissed_v1';
const pwaBanner = document.getElementById('pwaInstallBanner');
const pwaInstallBtn = document.getElementById('pwaInstallBtn') as HTMLButtonElement | null;
const pwaDismissBtn = document.getElementById('pwaInstallDismiss') as HTMLButtonElement | null;
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;

function isPwaDismissed(): boolean {
  try {
    return localStorage.getItem(PWA_DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  if (!pwaBanner || isPwaDismissed()) return;
  deferredInstallPrompt = e as BeforeInstallPromptEvent;
  pwaBanner.hidden = false;
});

pwaInstallBtn?.addEventListener('click', () => {
  if (!deferredInstallPrompt) return;
  const promptEv = deferredInstallPrompt;
  deferredInstallPrompt = null;
  if (pwaBanner) pwaBanner.hidden = true;
  void (async () => {
    try {
      await promptEv.prompt();
      await promptEv.userChoice;
    } catch {
      // ignore
    }
  })();
});

pwaDismissBtn?.addEventListener('click', () => {
  if (pwaBanner) pwaBanner.hidden = true;
  try {
    localStorage.setItem(PWA_DISMISS_KEY, '1');
  } catch {
    // ignore
  }
});

window.addEventListener('appinstalled', () => {
  if (pwaBanner) pwaBanner.hidden = true;
  deferredInstallPrompt = null;
});
