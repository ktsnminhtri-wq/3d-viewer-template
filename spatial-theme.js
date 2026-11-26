// Appearance is always Day; a stored legacy Night preference is ignored.
document.documentElement.dataset.theme = 'day';
document.addEventListener('DOMContentLoaded', () => {
  const toggle = document.querySelector('[data-sidebar-toggle]');
  toggle?.addEventListener('click', () => {
    const open = document.body.classList.toggle('navigation-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      document.body.classList.remove('navigation-open');
      toggle?.setAttribute('aria-expanded', 'false');
    }
  });
});
