// Presentation only: preserve camera IDs/handlers and sketch input behavior.
const shell = document.querySelector('#viewerShell');
const controls = shell?.querySelector('.controls');
if (controls) {
  for (const [name, selector] of [
    ['View Mode', '.view-mode-toggle'],
    ['Lens', '.fov-control'],
    ['Actions', '#resetButton, #rotateButton, #fullscreenButton'],
  ]) {
    const group = document.createElement('div');
    group.className = 'camera-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', name);
    for (const element of controls.querySelectorAll(selector)) group.append(element);
    controls.append(group);
  }
}

const hint = shell?.querySelector('.hint');
const viewer = shell?.querySelector('#modelViewer');
if (hint && viewer) {
  let dismissed = false;
  let timer;
  const dismiss = () => {
    dismissed = true;
    hint.hidden = true;
    clearTimeout(timer);
  };
  const start = () => {
    if (!dismissed) timer = setTimeout(dismiss, 8000);
  };
  viewer.addEventListener('load', start, { once: true });
  if (viewer.loaded) start();
  shell.addEventListener('pointerdown', dismiss, { capture: true, once: true, passive: true });
  shell.addEventListener('wheel', dismiss, { capture: true, once: true, passive: true });
  shell.addEventListener('keydown', event => {
    if (['Escape', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) dismiss();
  });
}

export function initializeToolRail(rail) {
  // Native title tooltips duplicate the label and cannot be styled for touch.
  for (const button of rail.querySelectorAll('button')) button.removeAttribute('title');
  rail.addEventListener('pointerdown', event => {
    rail.dataset.touchInput = String(event.pointerType !== 'mouse');
  }, { capture: true, passive: true });
  rail.addEventListener('keydown', () => { rail.dataset.touchInput = 'false'; });
}
