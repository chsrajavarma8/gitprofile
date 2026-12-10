// Account switcher in the headline, install tabs, and copy buttons.
const accounts = {
  personal: { user: 'ana-ruiz', repo: 'ana-ruiz/dotfiles', dir: '~/code/dotfiles', email: 'Ana Ruiz <ana@mail.example>' },
  work: { user: 'ana-acme', repo: 'acme/api', dir: '~/code/acme-api', email: 'Ana Ruiz <ana@acme.example>' },
  school: { user: 'ana-uni', repo: 'cs101/project-3', dir: '~/code/cs101', email: 'Ana Ruiz <a.ruiz@uni.example>' },
};
const $ = (id) => document.getElementById(id);

function pick(name) {
  const a = accounts[name];
  if (!a) return;
  document.body.dataset.account = name;
  document.querySelectorAll('[data-pick]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pick === name)));
  $('t-alias').textContent = name;
  $('t-user').textContent = a.user;
  $('t-user2').textContent = a.user;
  $('t-repo').textContent = a.repo;
  $('t-repo2').textContent = a.repo;
  $('t-dir').textContent = a.dir;
  $('t-email').textContent = a.email;
}
document.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => pick(b.dataset.pick)));

// Tabs (arrow keys move between them).
const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(tab) {
  tabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  });
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => selectTab(t));
  t.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    selectTab(next);
    next.focus();
  });
});
if (/Mac|Linux|X11/i.test(navigator.userAgent) && !/Windows/i.test(navigator.userAgent)) selectTab($('tab-nix'));

// Copy buttons.
document.querySelectorAll('.cp').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const text = btn.previousElementSibling.textContent;
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(btn.previousElementSibling);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      btn.textContent = 'Press Ctrl+C';
    }
    setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
  });
});