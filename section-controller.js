import { Plane, Vector3 } from 'https://unpkg.com/three@0.174.0/build/three.module.js';
import { sceneOf } from './zoom-interaction.js';

const viewer = document.querySelector('#modelViewer');
const shell = document.querySelector('#viewerShell');

function initializeSection(rail) {
  const button = rail.querySelector('button[aria-label^="Section"]');
  if (!button) return;
  button.dataset.tool = 'section';
  button.setAttribute('aria-label', 'Section');
  button.setAttribute('aria-pressed', 'false');
  button.disabled = true;
  button.removeAttribute('title');
  if (!button.querySelector('span')) button.insertAdjacentHTML('beforeend', '<span>Section</span>');
  const panel = document.createElement('section');
  panel.className = 'section-controls'; panel.hidden = true;
  panel.setAttribute('aria-label', 'Section controls');
  panel.innerHTML = '<strong>Section</strong><label>Axis <select aria-label="Section axis"><option value="z">Z (model)</option><option value="x">X (model)</option><option value="y">Y (model)</option></select></label><label>Position <input aria-label="Section position" type="range" min="0" max="100" step="1" value="50"></label><output></output><button type="button">Reset</button><small>Model axes · no caps</small>';
  const style = document.createElement('style');
  style.textContent = '.section-controls{position:absolute;right:16px;top:80px;z-index:12;background:#fffffff0;border-radius:12px;padding:12px;color:#30332f;font:13px system-ui;box-shadow:0 3px 18px #0002}.section-controls[hidden]{display:none}.section-controls label,.section-controls output,.section-controls small{display:block;margin:8px 0}.section-controls input{width:180px}.section-controls select,.section-controls button{padding:4px 8px}';
  shell.append(style, panel);
  const axis = panel.querySelector('select'), slider = panel.querySelector('input'), output = panel.querySelector('output');
  let active = false, installed = null, seenLoad = viewer.loaded, sourceChanged = false;
  let loadedSource = viewer.loaded ? viewer.src : null;
  const localPlane = new Plane(), worldPlane = new Plane();
  const bounds = () => window.__instancingCamera?.getBounds?.();
  const ready = () => !sourceChanged && viewer.loaded && bounds()?.source === 'metadata';
  function updatePlane() {
    const b = bounds(); if (!b) return;
    const index = { x: 0, y: 1, z: 2 }[axis.value];
    const coordinate = b.center[index] + b.size[index] * (Number(slider.value) / 100 - 0.5);
    localPlane.set(new Vector3(...[0, 1, 2].map(i => i === index ? 1 : 0)), -coordinate);
    output.textContent = `${axis.value.toUpperCase()} = ${coordinate.toFixed(3)} model units`;
    sceneOf(viewer)?.queueRender();
  }
  function disable() {
    active = false; button.setAttribute('aria-pressed', 'false'); panel.hidden = true;
    if (!installed) return;
    const { scene, renderer, before, after, beforeHook, afterHook, planes } = installed;
    if (scene.onBeforeRender === beforeHook) scene.onBeforeRender = before;
    if (scene.onAfterRender === afterHook) scene.onAfterRender = after;
    if (renderer.clippingPlanes === planes) renderer.clippingPlanes = installed.previousPlanes;
    installed = null; scene.queueRender();
  }
  function enable() {
    const scene = sceneOf(viewer);
    let renderer;
    for (let object = viewer; object; object = Object.getPrototypeOf(object)) {
      for (const key of Object.getOwnPropertySymbols(object)) if (key.description === 'renderer') renderer = viewer[key]?.threeRenderer;
    }
    if (!ready() || !scene?.isScene || !renderer || !Array.isArray(renderer.clippingPlanes) || renderer.clippingPlanes.length || scene.effectRenderer || document.querySelectorAll('model-viewer').length !== 1 || renderer.xr?.isPresenting) {
      panel.hidden = false; output.textContent = 'Section unavailable: unsupported renderer/bounds state'; return;
    }
    const before = scene.onBeforeRender, after = scene.onAfterRender, planes = [worldPlane];
    const state = { scene, renderer, before, after, planes, previousPlanes: renderer.clippingPlanes };
    // model-viewer has no public Section API. The pinned Three render callbacks
    // scope its supported global clipping to this scene's primary render only.
    state.beforeHook = function (...args) {
      before.apply(this, args); // Preserve the approved camera/clipping callback.
      if (args[0] !== renderer || args[2] !== scene.camera) return;
      scene.target.updateWorldMatrix(true, false);
      worldPlane.copy(localPlane).applyMatrix4(scene.target.matrixWorld);
      state.previousPlanes = renderer.clippingPlanes;
      renderer.clippingPlanes = planes;
    };
    state.afterHook = function (...args) {
      try { after.apply(this, args); }
      finally { if (renderer.clippingPlanes === planes) renderer.clippingPlanes = state.previousPlanes; }
    };
    installed = state; scene.onBeforeRender = state.beforeHook; scene.onAfterRender = state.afterHook;
    active = true; panel.hidden = false; button.setAttribute('aria-pressed', 'true'); updatePlane();
  }
  button.addEventListener('click', () => active ? disable() : enable());
  // V0 tools are exclusive: restore the uncut model before Measure can pick.
  // Measure already exits on other toolbar buttons through its rail handler.
  rail.addEventListener('click', event => {
    if (event.target.closest('[data-tool="measure"], [data-tool="comment"]')) disable();
  }, true);
  axis.addEventListener('change', updatePlane); slider.addEventListener('input', updatePlane);
  panel.querySelector('button').addEventListener('click', () => { axis.value = 'z'; slider.value = '50'; updatePlane(); });
  function modelChanged() {
    if (loadedSource !== null && loadedSource !== viewer.src) sourceChanged = true;
    loadedSource = viewer.src; seenLoad = true; disable(); button.disabled = !ready();
  }
  viewer.addEventListener('load', modelChanged);
  window.addEventListener('viewer-canonical-bounds', () => { button.disabled = !ready(); });
  new MutationObserver(() => {
    // The existing camera adapter validates metadata on page load. After a src
    // swap, require a fresh page rather than reusing its old canonical bounds.
    if (seenLoad) sourceChanged = true;
    disable(); button.disabled = true;
  }).observe(viewer, { attributes: true, attributeFilter: ['src'] });
  window.addEventListener('pagehide', disable);
  button.disabled = !ready();
}

if (viewer && shell) {
  const attach = () => { const rail = shell.querySelector('.viewer-tool-rail'); if (!rail) return false; initializeSection(rail); return true; };
  if (!attach()) { const observer = new MutationObserver(() => { if (attach()) observer.disconnect(); }); observer.observe(shell, { childList: true }); }
}
