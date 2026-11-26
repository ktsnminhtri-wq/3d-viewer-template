// UI preference only. Runs before styles to avoid a first-paint theme flash.
(() => {
  const key = 'tri-labs-ui-theme';
  const media = matchMedia('(prefers-color-scheme: dark)');
  let preference;
  try { preference = localStorage.getItem(key); } catch {}
  const apply = theme => {
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll('[data-theme-choice]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === theme)));
  };
  apply(['day', 'night'].includes(preference) ? preference : media.matches ? 'night' : 'day');
  media.addEventListener('change', () => { if (!preference) apply(media.matches ? 'night' : 'day'); });
  addEventListener('storage', event => {
    if (event.key === key) { preference = event.newValue; apply(preference || (media.matches ? 'night' : 'day')); }
  });
  document.addEventListener('DOMContentLoaded', () => {
    for (const mount of document.querySelectorAll('[data-theme-switch]')) {
      mount.setAttribute('role', 'group'); mount.setAttribute('aria-label', 'Appearance');
      for (const theme of ['day', 'night']) {
        const button = document.createElement('button'); button.type = 'button';
        button.dataset.themeChoice = theme; button.textContent = theme === 'day' ? 'Day' : 'Night';
        button.addEventListener('click', () => {
          preference = theme; try { localStorage.setItem(key, theme); } catch {}
          apply(theme);
        });
        mount.append(button);
      }
    }
    apply(document.documentElement.dataset.theme);
    const toggle = document.querySelector('[data-sidebar-toggle]');
    toggle?.addEventListener('click', () => {
      const open = document.body.classList.toggle('navigation-open');
      toggle.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') { document.body.classList.remove('navigation-open'); toggle?.setAttribute('aria-expanded', 'false'); }
    });
  });
})();
