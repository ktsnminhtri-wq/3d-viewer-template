import { sceneOf, projectAnchor } from './zoom-interaction.js';

const viewer = document.querySelector('#modelViewer');
const shell = document.querySelector('#viewerShell');

function initializeMeasure(rail) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.tool = 'measure';
  button.setAttribute('aria-label', 'Measure');
  button.setAttribute('aria-pressed', 'false');
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 15 12-12 6 6L9 21Z M7 11l3 3 M11 7l3 3 M15 3l3 3"/></svg><span>Measure</span>';
  rail.append(button);
  const panel = document.createElement('section');
  panel.className = 'measure-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Measure controls');
  panel.innerHTML = '<output aria-live="polite">Click point A on the model</output><button type="button">Clear</button><small>Dashed line follows cursor · click a surface · drag to orbit · Esc to exit</small>';
  const style = document.createElement('style');
  style.textContent = `.measure-panel{position:absolute;left:82px;top:50%;z-index:12;padding:12px;border-radius:12px;background:#fffffff0;color:#30332f;box-shadow:0 3px 18px #0002;font:13px system-ui}.measure-panel[hidden]{display:none}.measure-panel output,.measure-panel small{display:block;margin:4px}.measure-panel button{margin:6px 4px;padding:5px 12px}.measure-drawing{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:8}.measure-drawing text{font:bold 14px system-ui;fill:#172c35;stroke:white;stroke-width:4px;paint-order:stroke}.measure-drawing line{stroke:#196d8b;stroke-width:2}.measure-drawing line.preview{stroke-dasharray:5 4;opacity:.75}.measure-drawing circle{fill:#196d8b;stroke:white;stroke-width:2}.viewer-shell.measure-active model-viewer{cursor:crosshair}`;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('measure-drawing');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<line/><circle r="4"/><circle r="4"/><text text-anchor="middle"/>';
  shell.append(style, svg, panel);
  const [line, dotA, dotB, label] = svg.children;
  const output = panel.querySelector('output');
  let active = false, points = [], down = null, frame = 0, forwardingDrag = false, pointer = null, distanceText = '';

  function draw() {
    frame = 0;
    svg.style.display = points.length ? '' : 'none';
    const rect = shell.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    const projected = points.map(point => projectAnchor(viewer, point));
    if (projected.some(point => !point)) { svg.style.display = 'none'; return; }
    for (const [i, dot] of [dotA, dotB].entries()) {
      dot.style.display = projected[i] ? '' : 'none';
      if (projected[i]) { dot.setAttribute('cx', projected[i].x - rect.left); dot.setAttribute('cy', projected[i].y - rect.top); }
    }
    const preview = active && points.length === 1 && pointer && !down;
    line.style.display = points.length === 2 || preview ? '' : 'none';
    label.style.display = points.length === 2 ? '' : 'none';
    line.classList.toggle('preview', Boolean(preview));
    if (points.length !== 2 && !preview) return;
    label.textContent = distanceText;
    const a = { x: projected[0].x - rect.left, y: projected[0].y - rect.top };
    const b = points.length === 2 ? { x: projected[1].x - rect.left, y: projected[1].y - rect.top } : { x: pointer.x - rect.left, y: pointer.y - rect.top };
    for (const [key, value] of Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })) line.setAttribute(key, value);
    label.setAttribute('x', (a.x + b.x) / 2); label.setAttribute('y', (a.y + b.y) / 2 - 10);
  }
  const redraw = () => { if (!frame) frame = requestAnimationFrame(draw); };
  function clear() { points = []; down = null; pointer = null; distanceText = ''; output.textContent = 'Click point A on the model'; redraw(); }
  function setActive(value) {
    if (!value && points.length === 1) clear();
    active = value; down = null; pointer = null; shell.classList.toggle('measure-active', active); button.setAttribute('aria-pressed', String(active)); panel.hidden = !active; redraw();
  }
  button.addEventListener('click', () => {
    // Close Guide through its own handler so pending guide picking is cancelled.
    if (!active && !document.querySelector('#planeControls')?.hidden) {
      rail.querySelector('[data-tool="plane"]')?.click();
      if (!document.querySelector('#planeControls')?.hidden) return;
    }
    if (!active) {
      const pen = rail.querySelector('[data-tool="pen"][aria-pressed="true"]');
      pen?.click();
      if (pen?.getAttribute('aria-pressed') === 'true') return;
    }
    setActive(!active);
  });
  panel.querySelector('button').addEventListener('click', clear);
  rail.addEventListener('click', event => { if (event.target.closest('button') !== button) setActive(false); });
  window.addEventListener('keydown', event => { if (event.key === 'Escape' && active) { setActive(false); } });
  window.addEventListener('pointerdown', event => {
    if (forwardingDrag || !active || event.pointerType !== 'mouse' || event.button !== 0 || !event.composedPath().includes(viewer)) return;
    // A selection click must not also enter model-viewer's native tap/recenter.
    // Defer its pointerdown until it is known to be a camera drag instead.
    down = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, target: event.composedPath()[0], event };
    pointer = null; redraw();
    event.stopImmediatePropagation();
    event.preventDefault();
  }, true);
  window.addEventListener('pointermove', event => {
    if (active && !down && event.pointerType === 'mouse' && event.composedPath().includes(viewer)) {
      pointer = { x: event.clientX, y: event.clientY };
      if (points.length === 1) redraw();
    }
    if (down?.id !== event.pointerId || down.moved || Math.hypot(event.clientX - down.x, event.clientY - down.y) <= 5) return;
    down.moved = true;
    const original = down.event;
    forwardingDrag = true;
    try {
      // Hand the original start position to the existing controls. Subsequent
      // real pointermove/up events run normally; no camera state is written.
      down.target.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, composed: true, cancelable: true,
        pointerId: original.pointerId, pointerType: original.pointerType, isPrimary: original.isPrimary,
        button: original.button, buttons: original.buttons,
        clientX: original.clientX, clientY: original.clientY,
        ctrlKey: original.ctrlKey, shiftKey: original.shiftKey, altKey: original.altKey, metaKey: original.metaKey,
      }));
    } finally { forwardingDrag = false; }
  }, true);
  window.addEventListener('pointercancel', () => { down = null; }, true);
  window.addEventListener('pointerup', event => {
    const start = down; down = null;
    if (!active || !start || start.id !== event.pointerId || start.moved || !event.composedPath().includes(viewer) || !viewer.loaded) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    const hit = viewer.positionAndNormalFromPoint(event.clientX, event.clientY);
    if (!hit?.position || ![hit.position.x, hit.position.y, hit.position.z].every(Number.isFinite)) return;
    if (points.length === 2) clear();
    points.push({ x: hit.position.x, y: hit.position.y, z: hit.position.z });
    if (points.length === 1) output.textContent = 'Click point B on the model';
    else {
      const scene = sceneOf(viewer);
      if (scene?.target && scene?.camera) {
        scene.target.updateWorldMatrix(true, false);
        const world = points.map(point => scene.camera.position.clone().set(point.x, point.y, point.z).applyMatrix4(scene.target.matrixWorld));
        distanceText = `${world[0].distanceTo(world[1]).toFixed(3)} model units`;
        output.textContent = distanceText;
      }
      pointer = null;
    }
    redraw();
  }, true);
  viewer.addEventListener('dblclick', event => { if (active) { event.stopImmediatePropagation(); event.preventDefault(); } }, true);
  viewer.addEventListener('camera-change', redraw);
  // The camera matrix can settle after camera-change during wheel damping.
  // Reproject only when the displayed endpoint has actually moved; this does
  // not request a model render or perform a surface raycast.
  const projectionTimer = setInterval(() => {
    if (document.hidden || !points.length) return;
    const rect = shell.getBoundingClientRect();
    const needsUpdate = points.some((point, index) => {
      const projected = projectAnchor(viewer, point);
      if (!projected) return false;
      const dot = index === 0 ? dotA : dotB;
      const x = Number(dot.getAttribute('cx')), y = Number(dot.getAttribute('cy'));
      return !Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x - (projected.x - rect.left), y - (projected.y - rect.top)) > 0.5;
    });
    if (needsUpdate) draw();
  }, 200);
  window.addEventListener('pagehide', () => clearInterval(projectionTimer), { once: true });
  viewer.addEventListener('pointerleave', () => { if (pointer) { pointer = null; redraw(); } });
  viewer.addEventListener('load', clear);
  new MutationObserver(clear).observe(viewer, { attributes: true, attributeFilter: ['src'] });
  new ResizeObserver(redraw).observe(shell);
  draw();
}

if (viewer && shell) {
  const attach = () => {
    const rail = shell.querySelector('.viewer-tool-rail');
    if (!rail) return false;
    initializeMeasure(rail); return true;
  };
  if (!attach()) {
    const observer = new MutationObserver(() => { if (attach()) observer.disconnect(); });
    observer.observe(shell, { childList: true });
  }
}
