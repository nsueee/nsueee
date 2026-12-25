const KEY = 'nsueee-theme';
const root = document.documentElement;
const themeBtn = document.getElementById('themeToggle');
const themeLabel = document.getElementById('themeLabel');

function syncThemeLabel() {
  const current = root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  if (themeLabel) themeLabel.textContent = current === 'dark' ? 'Light' : 'Dark';
}
syncThemeLabel();

themeBtn?.addEventListener('click', () => {
  const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  root.setAttribute('data-theme', next);
  try { localStorage.setItem(KEY, next); } catch { /* ignore storage errors */ }
  syncThemeLabel();
});

const menuBtn = document.getElementById('menuToggle');
const mobileMenu = document.getElementById('mobileMenu');
menuBtn?.addEventListener('click', () => {
  if (!mobileMenu) return;
  const open = !mobileMenu.hidden;
  mobileMenu.hidden = open;
  menuBtn.setAttribute('aria-expanded', String(!open));
});
