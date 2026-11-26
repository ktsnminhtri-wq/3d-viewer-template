import * as THREE from "https://unpkg.com/three@0.174.0/build/three.module.js";
import { initializeToolRail } from "./viewer-shell.js";
import {
  REFERENCE_TYPES,
  createModelSurfaceId,
  createSpatialReferenceStore,
  createStrokeRecord,
  isStrokeReferenceVisible,
  resolveStrokePoint,
} from "./sketch-spatial-model.js";
import { getViewerQualityState } from "./viewer-quality.js";

const GUIDE_WALL_SNAP_SIN = Math.sin(8 * Math.PI / 180);
const GUIDE_AXIS_SNAP_COS = Math.cos(5 * Math.PI / 180);
const GUIDE_EDGE_ON_SIN = Math.sin(10 * Math.PI / 180);

// Pure model-space geometry, kept independent of the viewer for verification.
function extrudedGuideFrame(start, end, view, size, floor = false) {
  const sub = (a, b) => ({ x: a.x-b.x, y: a.y-b.y, z: a.z-b.z });
  const dot = (a, b) => a.x*b.x+a.y*b.y+a.z*b.z;
  const cross = (a, b) => ({ x: a.y*b.z-a.z*b.y, y: a.z*b.x-a.x*b.z, z: a.x*b.y-a.y*b.x });
  const unit = a => { const n = Math.hypot(a.x,a.y,a.z); return n > 1e-10 ? { x:a.x/n, y:a.y/n, z:a.z/n } : null; };
  const line = sub(end, start);
  if (floor) line.y = 0;
  const length = Math.hypot(line.x,line.y,line.z);
  let xAxis = unit(line), direction = unit(view);
  if (!xAxis || !direction || !Number.isFinite(length)) return null;
  if (floor) {
    if (Math.max(Math.abs(xAxis.x), Math.abs(xAxis.z)) >= GUIDE_AXIS_SNAP_COS) {
      xAxis = Math.abs(xAxis.x) >= Math.abs(xAxis.z) ? { x: Math.sign(xAxis.x), y: 0, z: 0 } : { x: 0, y: 0, z: Math.sign(xAxis.z) };
    }
    const normal = unit(cross(xAxis, { x: 0, y: 1, z: 0 }));
    return { origin: { x:(start.x+end.x)/2, y:start.y+size/2, z:(start.z+end.z)/2 }, normal, xAxis, yAxis: { x: 0, y: 1, z: 0 }, width: Math.max(length*1.2,size*0.25), height:size };
  }
  let normal = unit(cross(xAxis, direction));
  if (!normal) return null;
  if (Math.abs(normal.y) < GUIDE_WALL_SNAP_SIN) {
    normal = unit({ x: normal.x, y: 0, z: normal.z });
    const horizontal = unit({ x: line.x, y: 0, z: line.z });
    if (horizontal && Math.max(Math.abs(horizontal.x), Math.abs(horizontal.z)) >= GUIDE_AXIS_SNAP_COS) {
      const alongX = Math.abs(horizontal.x) >= Math.abs(horizontal.z);
      xAxis = alongX ? { x: Math.sign(horizontal.x), y: 0, z: 0 } : { x: 0, y: 0, z: Math.sign(horizontal.z) };
      normal = alongX ? { x: 0, y: 0, z: Math.sign(normal.z) || 1 } : { x: Math.sign(normal.x) || 1, y: 0, z: 0 };
    } else {
      xAxis = unit(sub(xAxis, { x: normal.x*dot(xAxis,normal), y: 0, z: normal.z*dot(xAxis,normal) }));
    }
    if (cross(normal, xAxis).y < 0) normal = { x:-normal.x, y:0, z:-normal.z };
  }
  const yAxis = unit(cross(normal, xAxis));
  if (!yAxis) return null;
  return { origin: { x:(start.x+end.x)/2, y:(start.y+end.y)/2, z:(start.z+end.z)/2 }, normal, xAxis, yAxis, width: Math.max(length*1.2,size*0.25), height:size };
}

const STROKE_VISIBILITY_MODES = Object.freeze({
  NORMAL: "normal",
  XRAY: "xray",
});

const OCCLUSION_PROFILES = Object.freeze({
  high: Object.freeze({
    sampleStride: 1, movingMaxTests: 32, settledMaxTests: 96, throttleMs: 100, settleMs: 180,
  }),
  balanced: Object.freeze({
    sampleStride: 2, movingMaxTests: 12, settledMaxTests: 48, throttleMs: 180, settleMs: 320,
  }),
  mobile: Object.freeze({
    sampleStride: 4, movingMaxTests: 0, settledMaxTests: 24, throttleMs: 320, settleMs: 500,
  }),
});

const modelViewer = document.querySelector("#modelViewer");
const viewerShell = document.querySelector("#viewerShell");

if (modelViewer && viewerShell) {
  const requestedModelSource = new URLSearchParams(window.location.search).get("model")
    || modelViewer.dataset.defaultModel
    || "./model.glb";
  const primaryModelSource = modelViewer.dataset.modelIdentity
    || new URL(requestedModelSource, document.baseURI).href;
  const primaryModelSurfaceId = createModelSurfaceId(primaryModelSource);
  const canvas = document.createElement("canvas");
  canvas.className = "sketch-overlay";
  canvas.setAttribute("aria-hidden", "true");
  viewerShell.append(canvas);

  const penDebugEnabled = new URLSearchParams(location.search).get("penDebug") === "1";
  const debugPanel = penDebugEnabled ? document.createElement("aside") : null;
  if (debugPanel) {
  debugPanel.className = "sketch-debug";
  debugPanel.setAttribute("aria-label", "Spatial sketch controls");
  debugPanel.innerHTML = `
    <div class="sketch-debug__title">
      <strong>Pen hit test</strong>
      <span class="sketch-debug__badge">Sprint 07</span>
    </div>
    <dl>
      <dt>pointer</dt><dd data-sketch-debug="pointerType">none</dd>
      <dt>pen active</dt><dd data-sketch-debug="penActive">no</dd>
      <dt>hit</dt><dd data-sketch-debug="hit">no</dd>
      <dt>XYZ</dt><dd data-sketch-debug="xyz">—</dd>
      <dt>pressure</dt><dd data-sketch-debug="pressure">0.000</dd>
      <dt>stroke points</dt><dd data-sketch-debug="pointCount">0</dd>
      <dt>quality</dt><dd data-sketch-debug="qualityProfile">auto</dd>
      <dt>overlay DPR</dt><dd data-sketch-debug="overlayDpr">—</dd>
    </dl>
    <div class="sketch-debug__actions">
      <button type="button" data-sketch-action="undo" disabled>Undo</button>
      <button type="button" data-sketch-action="clear" disabled>Clear</button>
    </div>
    <div class="sketch-support" aria-label="Drawing support">
      <div class="sketch-support__toggle" role="group" aria-label="Drawing support">
        <button type="button" data-sketch-support="surface" aria-pressed="true">Model</button>
        <button type="button" data-sketch-support="plane" aria-pressed="false">Guide</button>
      </div>
      <button type="button" data-sketch-action="new-guide">New Guide</button>
    </div>
    <div class="sketch-guide-menu" data-guide-menu hidden>
      <button type="button" data-guide-source="face">From Face</button>
      <button type="button" data-guide-source="draw">Draw</button>
      <button type="button" data-guide-source="horizontal">Horizontal</button>
      <button type="button" data-guide-source="wall-x">Wall X</button>
      <button type="button" data-guide-source="wall-z">Wall Z</button>
      <button type="button" data-guide-source="screen">Screen</button>
    </div>
    <p class="sketch-guide-instruction" data-guide-instruction hidden>Tap a surface</p>
    <p class="sketch-constraint-hint" data-constraint-hint hidden></p>
    <label class="sketch-offset" data-guide-offset hidden>
      <span>Offset</span>
      <input type="range" min="-1" max="1" step="0.01" value="0" />
      <output>0.000</output>
    </label>
  `;
  viewerShell.append(debugPanel);
  }

  let penEnabled = true; // Preserve the existing stylus drawing default.
  const toolRail = document.createElement("nav");
  toolRail.className = "viewer-tool-rail";
  toolRail.setAttribute("aria-label", "Công cụ mô hình");
  toolRail.innerHTML = `
    <button type="button" data-tool="pen" aria-label="Pen" aria-pressed="true" title="Pen — bật/tắt vẽ bằng bút stylus"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 16-1 4 4-1L19 8l-3-3Z M14 7l3 3"/></svg><span>Pen</span></button>
    <button type="button" data-tool="plane" aria-label="Plane — Guide" aria-pressed="false" aria-expanded="false" aria-controls="planeControls"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 14 9-8 9 4-9 8Z"/></svg><span>Plane</span></button>
    <button type="button" disabled aria-label="Section — chưa khả dụng" title="Section — chưa khả dụng"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v14H5Z M2 12h20"/></svg><span>Section</span></button>
  `;
  viewerShell.append(toolRail);
  initializeToolRail(toolRail);
  const planeToolButton = toolRail.querySelector('[data-tool="plane"]');
  const planeControls = document.createElement('section');
  planeControls.id = 'planeControls';
  planeControls.className = 'viewer-plane-controls';
  planeControls.setAttribute('aria-label', 'Plane / Guide');
  planeControls.hidden = true;
  planeControls.innerHTML = `
    <strong>Plane / Guide</strong>
    <div class="plane-control-row" role="group" aria-label="Drawing support">
      <button type="button" data-sketch-support="surface" aria-pressed="true">Model</button>
      <button type="button" data-sketch-support="plane" aria-pressed="false">Guide</button>
    </div>
    <label class="plane-guide-picker">Guide <select aria-label="Active Guide" data-guide-picker><option value="">No Guide</option></select></label>
    <button type="button" data-sketch-action="new-guide">New Guide</button>
    <div class="plane-control-row" data-guide-menu hidden>
      <button type="button" data-guide-source="face">From Face</button>
      <button type="button" data-guide-source="draw">Draw</button>
      <button type="button" data-guide-source="horizontal">Horizontal</button>
      <button type="button" data-guide-source="wall-x">Wall X</button>
      <button type="button" data-guide-source="wall-z">Wall Z</button>
      <button type="button" data-guide-source="screen">Screen</button>
    </div>
    <p data-guide-instruction hidden></p>
    <label class="plane-guide-offset" data-guide-offset hidden>Offset
      <input type="range" min="-1" max="1" step="0.01" value="0" aria-label="Guide offset" /><output>0.000</output>
    </label>
    <div class="plane-control-row">
      <button type="button" data-sketch-action="undo" disabled>Undo</button>
      <button type="button" data-sketch-action="clear" disabled>Clear</button>
    </div>
    <small>Vẽ bằng stylus · Kéo để xoay</small>
  `;
  planeControls.dataset.guideState = 'idle';
  viewerShell.append(planeControls);
  function closePlaneControls() {
    if (activePenId !== null || guideSelectionPenId !== null) return;
    planeControls.hidden = true;
    planeToolButton.setAttribute('aria-pressed', 'false');
    planeToolButton.setAttribute('aria-expanded', 'false');
    setActiveDrawingSupport(activeDrawingSupport.type, activeDrawingSupport.id);
  }
  planeToolButton.addEventListener('click', () => {
    if (activePenId !== null || guideSelectionPenId !== null) return;
    if (!planeControls.hidden) { closePlaneControls(); return; }
    planeControls.hidden = false;
    planeToolButton.setAttribute('aria-pressed', 'true');
    planeToolButton.setAttribute('aria-expanded', 'true');
    guideSupportButton.click();
  });
  planeControls.addEventListener('keydown', event => {
    if (event.key === 'Escape') { closePlaneControls(); planeToolButton.focus(); }
  });
  const penToolButton = toolRail.querySelector("[data-tool=pen]");
  penToolButton.addEventListener("click", () => {
    if (activePenId !== null || guideSelectionPenId !== null) return;
    closePlaneControls();
    penEnabled = !penEnabled;
    penToolButton.setAttribute("aria-pressed", String(penEnabled));
  });

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
    premultipliedAlpha: true,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvas.dataset.renderer = "three-webgl";
  canvas.dataset.cameraSync = "pending";

  const scene = new THREE.Scene();
  const turntableRoot = new THREE.Group();
  const targetRoot = new THREE.Group();
  turntableRoot.add(targetRoot);
  scene.add(turntableRoot);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.001, 1000);
  const strokeMaterial = new THREE.LineBasicMaterial({
    color: 0x1e6cb4,
    depthTest: true,
    depthWrite: false,
    opacity: 0.95,
    transparent: true,
  });

  const debug = Object.fromEntries(
    [...(debugPanel?.querySelectorAll("[data-sketch-debug]") || [])]
      .map((element) => [element.dataset.sketchDebug, element]),
  );
  const undoButton = planeControls.querySelector('[data-sketch-action="undo"]');
  const clearButton = planeControls.querySelector('[data-sketch-action="clear"]');
  const newGuideButton = planeControls.querySelector('[data-sketch-action="new-guide"]');
  const modelSupportButton = planeControls.querySelector('[data-sketch-support="surface"]');
  const guideSupportButton = planeControls.querySelector('[data-sketch-support="plane"]');
  const guideInstruction = planeControls.querySelector("[data-guide-instruction]");
  const guideMenu = planeControls.querySelector("[data-guide-menu]");
  const fromFaceButton = planeControls.querySelector('[data-guide-source="face"]');
  const drawGuideButton = planeControls.querySelector('[data-guide-source="draw"]');
  const offsetControl = planeControls.querySelector("[data-guide-offset]");
  const offsetSlider = offsetControl?.querySelector('input[type="range"]');
  const offsetOutput = offsetControl?.querySelector("output");
  const guidePicker = planeControls.querySelector('[data-guide-picker]');
  // Debug controls delegate to the same production controls and state.
  debugPanel?.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    for (const key of ['sketchAction', 'sketchSupport', 'guideSource']) {
      if (!button.dataset[key]) continue;
      const counterpart = [...planeControls.querySelectorAll('button')].find(candidate => candidate.dataset[key] === button.dataset[key]);
      counterpart?.click();
    }
  });
  debugPanel?.querySelector('[data-guide-offset] input')?.addEventListener('input', event => {
    offsetSlider.value = event.target.value;
    offsetSlider.dispatchEvent(new Event('input'));
  });
  function syncGuideControls() {
    if (!debugPanel) return;
    for (const selector of ['[data-sketch-action="undo"]', '[data-sketch-action="clear"]', '[data-sketch-support="surface"]', '[data-sketch-support="plane"]', '[data-guide-menu]', '[data-guide-instruction]', '[data-guide-offset]', '[data-guide-offset] input', '[data-guide-offset] output']) {
      const source = planeControls.querySelector(selector), destination = debugPanel.querySelector(selector);
      destination.hidden = source.hidden;
      if ('disabled' in source) destination.disabled = source.disabled;
      if (source.hasAttribute('aria-pressed')) destination.setAttribute('aria-pressed', source.getAttribute('aria-pressed'));
      if (source.matches('input')) for (const key of ['min', 'max', 'step', 'value']) destination[key] = source[key];
      if (source.matches('output')) destination.value = source.value;
      if (source.matches('[data-guide-instruction]')) destination.textContent = source.textContent;
    }
  }
  guidePicker.addEventListener('change', () => {
    const plane = references.getTracePlane(guidePicker.value);
    if (!plane) return;
    activeTracePlaneId = plane.id;
    if (!plane.visible) references.updateTracePlane(plane.id, { visible: true });
    configureOffsetSlider();
    setActiveDrawingSupport(REFERENCE_TYPES.PLANE, plane.id);
    requestRender();
  });

  const strokes = [];
  const strokeRenderStates = new Map();
  const guideVisuals = new Map();
  const guideSources = new Map();
  const guideLabels = new Map();
  const guideAnchors = new Map();
  function getGuideAnchorV(id) { return guideAnchors.get(id)?.v ?? null; }
  const referenceStore = createSpatialReferenceStore({
    onReferenceChange: handleReferenceChange,
    primarySurfaceId: primaryModelSurfaceId,
    primarySurfaceSource: primaryModelSource,
  });
  // The spatial store validates legacy source types; keep new UI metadata at
  // this boundary while retaining a single store for geometry and references.
  const withGuideSource = plane => plane && ({ ...plane, sourceType: guideSources.get(plane.id) || plane.sourceType });
  const references = {
    ...referenceStore,
    createTracePlane(options) {
      const source = options.sourceType;
      const plane = referenceStore.createTracePlane({ ...options, sourceType: ["face", "draw", "view"].includes(source) ? source : "draw" });
      if (!["face", "draw", "view"].includes(source)) guideSources.set(plane.id, source);
      return withGuideSource(plane);
    },
    getTracePlane: id => withGuideSource(referenceStore.getTracePlane(id)),
    listTracePlanes: () => referenceStore.listTracePlanes().map(withGuideSource),
    updateTracePlane: (id, changes) => withGuideSource(referenceStore.updateTracePlane(id, changes)),
  };
  const guideGeometry = new THREE.PlaneGeometry(1, 1);
  const guideMaterial = new THREE.ShaderMaterial({
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    transparent: true,
    uniforms: {
      guideColor: { value: new THREE.Color(0x8fc9e8) },
      guideOpacity: { value: 0.14 },
    },
    vertexShader: `
      varying vec2 guideUv;
      void main() {
        guideUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 guideColor;
      uniform float guideOpacity;
      varying vec2 guideUv;
      void main() {
        float edgeDistance = min(
          min(guideUv.x, 1.0 - guideUv.x),
          min(guideUv.y, 1.0 - guideUv.y)
        );
        float edgeFade = smoothstep(0.0, 0.16, edgeDistance);
        gl_FragColor = vec4(guideColor, guideOpacity * edgeFade);
      }
    `,
  });
  const guideDraftMaterial = new THREE.LineDashedMaterial({
    color: 0xb9e2ff,
    dashSize: 0.03,
    depthTest: false,
    depthWrite: false,
    gapSize: 0.018,
    opacity: 0.9,
    transparent: true,
  });
  const guideDraftGeometry = new THREE.BufferGeometry();
  const guideDraftRenderState = {
    capacity: 128,
    positions: new Float32Array(128 * 3),
    distances: new Float32Array(128),
  };
  guideDraftRenderState.positionAttribute = new THREE.BufferAttribute(
    guideDraftRenderState.positions,
    3,
  );
  guideDraftRenderState.distanceAttribute = new THREE.BufferAttribute(
    guideDraftRenderState.distances,
    1,
  );
  guideDraftRenderState.positionAttribute.setUsage(THREE.DynamicDrawUsage);
  guideDraftRenderState.distanceAttribute.setUsage(THREE.DynamicDrawUsage);
  guideDraftGeometry.setAttribute("position", guideDraftRenderState.positionAttribute);
  guideDraftGeometry.setAttribute("lineDistance", guideDraftRenderState.distanceAttribute);
  guideDraftGeometry.setDrawRange(0, 0);
  const guideDraftLine = new THREE.Line(guideDraftGeometry, guideDraftMaterial);
  guideDraftLine.frustumCulled = false;
  guideDraftLine.renderOrder = 3;
  guideDraftLine.visible = false;
  targetRoot.add(guideDraftLine);
  const raycaster = new THREE.Raycaster();
  const rayInModelSpace = new THREE.Ray();
  const intersectionPlane = new THREE.Plane();
  const inverseTargetMatrix = new THREE.Matrix4();
  const activeDrawingSupport = {
    type: REFERENCE_TYPES.SURFACE,
    id: primaryModelSurfaceId,
  };
  let activeStroke = null;
  let activePenId = null;
  let guideSelectionPenId = null;
  let guideSelectionPending = false;
  let pendingGuideSourceType = null;
  let guideDraft = null;
  let activeTracePlaneId = null;
  let lastStrokePointCount = 0;
  let resumeAutoRotate = false;
  let modelDiagonal = 1;
  let surfaceOffset = 0.00002;
  let renderRequested = false;
  let overlayWasRendered = false;
  let sketchRenderingEnabled = true;
  let strokeVisibilityMode = STROKE_VISIBILITY_MODES.NORMAL;
  let occlusionDirty = false;
  let occlusionTimer = null;
  let occlusionSettleTimer = null;
  let lastOcclusionUpdateAt = 0;
  let lastProjectionError = null;
  let maximumProjectionError = 0;
  const renderMetrics = {
    frames: 0,
    totalMs: 0,
    maximumMs: 0,
    calls: 0,
  };
  const occlusionMetrics = {
    updates: 0,
    totalMs: 0,
    maximumMs: 0,
    lastMs: 0,
    totalTests: 0,
    lastTests: 0,
    lastVisiblePoints: 0,
    lastHiddenPoints: 0,
    skippedPlaneStrokes: 0,
    profile: "balanced",
    sampleStride: 2,
    throttleMs: 110,
    phase: "settled",
    testBudget: 0,
    heavyModel: false,
    hiddenDuringMotion: false,
  };
  const occlusionPoint = new THREE.Vector3();
  const occlusionWorldPoint = new THREE.Vector3();
  const occlusionCameraPoint = new THREE.Vector3();
  const occlusionHitPoint = new THREE.Vector3();
  const tracePlaneOffsets = new Map();
  const constraintHint = debugPanel?.querySelector("[data-constraint-hint]");
  const suppressedTouchIds = new Set();
  const touchTapCandidates = new Map();
  const penRawHistory = [];
  const directionConstraint = {
    touchId: null,
    timer: null,
    active: false,
    axis: null,
    baseline: null,
    startX: 0,
    startY: 0,
  };
  let lastGuideTap = null;
  let transientMessageTimer = null;

  function pointValue(vector) {
    return {
      x: Number(vector.x),
      y: Number(vector.y),
      z: Number(vector.z),
    };
  }

  function setActiveDrawingSupport(type, id) {
    if (!references.hasReference(type, id)) return false;
    clearGuideDraft();
    activeDrawingSupport.type = type;
    activeDrawingSupport.id = id;
    guideSelectionPending = false;
    pendingGuideSourceType = null;
    if (guideMenu) guideMenu.hidden = true;
    planeControls.dataset.guideState = type === REFERENCE_TYPES.PLANE ? "ready" : "idle";
    delete planeControls.dataset.guideSourceActive;
    updateDrawingSupportUI();
    return true;
  }

  function showGuideMessage(message, { transient = false } = {}) {
    if (transientMessageTimer) {
      clearTimeout(transientMessageTimer);
      transientMessageTimer = null;
    }
    if (guideInstruction) guideInstruction.textContent = message;
    if (guideInstruction) guideInstruction.hidden = false;
    syncGuideControls();
    if (!transient) return;
    transientMessageTimer = setTimeout(() => {
      if (!guideSelectionPending && guideInstruction) guideInstruction.hidden = true;
      syncGuideControls();
      transientMessageTimer = null;
    }, 1400);
  }

  function updateDrawingSupportUI() {
    const guideActive = activeDrawingSupport.type === REFERENCE_TYPES.PLANE;
    modelSupportButton?.setAttribute("aria-pressed", String(!guideActive));
    guideSupportButton?.setAttribute("aria-pressed", String(guideActive));
    if (guideInstruction) guideInstruction.hidden = !guideSelectionPending;
    if (offsetControl) offsetControl.hidden = !guideActive;
    const planes = references.listTracePlanes();
    guidePicker.replaceChildren(...(planes.length ? planes.map((plane, index) => {
      const option = document.createElement('option');
      option.value = plane.id;
      const labels = { extrude: "Draw", face: "Face", horizontal: "Horizontal", "wall-x": "Wall X", "wall-z": "Wall Z", screen: "Screen", draw: "Draw", view: "Screen" };
      option.textContent = `Guide ${index + 1} \u00b7 ${labels[guideLabels.get(plane.id) || plane.sourceType] || plane.sourceType}`;
      return option;
    }) : [new Option('No Guide', '')]));
    guidePicker.disabled = !planes.length;
    guidePicker.value = activeTracePlaneId || '';
    syncGuideControls();
    if (!guideActive) return;
    const state = tracePlaneOffsets.get(activeDrawingSupport.id);
    if (!state) return;
    if (offsetSlider) offsetSlider.value = String(state.offset);
    if (offsetOutput) offsetOutput.value = state.offset.toFixed(3);
    syncGuideControls();
  }

  function toggleGuideCreationMenu() {
    clearGuideDraft();
    guideSelectionPending = false;
    pendingGuideSourceType = null;
    planeControls.dataset.guideState = activeDrawingSupport.type === REFERENCE_TYPES.PLANE ? "ready" : "idle";
    delete planeControls.dataset.guideSourceActive;
    if (guideInstruction) guideInstruction.hidden = true;
    const opening = guideMenu?.hidden ?? true;
    if (guideMenu) guideMenu.hidden = !opening;
    if (offsetControl) offsetControl.hidden = opening
      || activeDrawingSupport.type !== REFERENCE_TYPES.PLANE;
    syncGuideControls();
  }

  function beginGuideSelection(sourceType) {
    if (!["face", "draw", "screen", "horizontal", "wall-x", "wall-z"].includes(sourceType)) return;
    clearGuideDraft();
    guideSelectionPending = true;
    pendingGuideSourceType = sourceType;
    planeControls.dataset.guideSourceActive = sourceType;
    planeControls.dataset.guideState = ["draw", "screen"].includes(sourceType) ? "drawing" : "picking";
    if (guideMenu) guideMenu.hidden = true;
    showGuideMessage(["draw", "screen"].includes(sourceType)
      ? "Start on model · Draw one line"
      : "Tap a surface · From Face");
    if (offsetControl) offsetControl.hidden = true;
    syncGuideControls();
  }

  function guideSize() {
    return Math.max(modelDiagonal * 0.45, 0.01);
  }

  function configureOffsetSlider() {
    if (!offsetSlider) return;
    const limit = Math.max(modelDiagonal * 0.15, 0.01);
    offsetSlider.min = String(-limit);
    offsetSlider.max = String(limit);
    offsetSlider.step = String(Math.max(modelDiagonal / 1000, 0.001));
    syncGuideControls();
  }

  function stablePlaneAxes(normalValue) {
    const normal = new THREE.Vector3(
      normalValue.x,
      normalValue.y,
      normalValue.z,
    ).normalize();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const verticalInPlane = worldUp.clone().addScaledVector(
      normal,
      -worldUp.dot(normal),
    );

    if (verticalInPlane.lengthSq() > 1e-8) {
      const yAxis = verticalInPlane.normalize();
      const xAxis = new THREE.Vector3().crossVectors(yAxis, normal).normalize();
      return { xAxis: pointValue(xAxis), yAxis: pointValue(yAxis) };
    }

    syncCamera();
    inverseTargetMatrix.copy(targetRoot.matrixWorld).invert();
    const cameraRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
      .transformDirection(inverseTargetMatrix);
    cameraRight.addScaledVector(normal, -cameraRight.dot(normal));
    if (cameraRight.lengthSq() <= 1e-8) {
      cameraRight.set(1, 0, 0).addScaledVector(normal, -normal.x);
    }
    if (cameraRight.lengthSq() <= 1e-8) {
      cameraRight.set(0, 0, 1).addScaledVector(normal, -normal.z);
    }

    const xAxis = cameraRight.normalize();
    const yAxis = new THREE.Vector3().crossVectors(normal, xAxis).normalize();
    return { xAxis: pointValue(xAxis), yAxis: pointValue(yAxis) };
  }

  function viewPlaneFrame() {
    if (!syncCamera()) return null;
    inverseTargetMatrix.copy(targetRoot.matrixWorld).invert();

    const cameraForward = camera.getWorldDirection(new THREE.Vector3())
      .transformDirection(inverseTargetMatrix);
    const normal = cameraForward.negate().normalize();
    const cameraRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
      .transformDirection(inverseTargetMatrix);
    const cameraUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
      .transformDirection(inverseTargetMatrix);

    cameraRight.addScaledVector(normal, -cameraRight.dot(normal));
    if (cameraRight.lengthSq() <= 1e-8) return null;
    const xAxis = cameraRight.normalize();
    const yAxis = new THREE.Vector3().crossVectors(normal, xAxis).normalize();
    if (yAxis.dot(cameraUp) < 0) {
      xAxis.negate();
      yAxis.crossVectors(normal, xAxis).normalize();
    }

    return {
      normal: pointValue(normal),
      xAxis: pointValue(xAxis),
      yAxis: pointValue(yAxis),
    };
  }

  function clearGuideDraft() {
    guideDraft = null;
    guideDraftLine.visible = false;
    guideDraftGeometry.setDrawRange(0, 0);
    canvas.dataset.guideDraftPoints = "0";
    canvas.dataset.guideDraftVisible = "false";
  }

  function ensureGuideDraftCapacity(pointCount) {
    if (pointCount <= guideDraftRenderState.capacity) return;
    let capacity = guideDraftRenderState.capacity;
    while (capacity < pointCount) capacity *= 2;
    const positions = new Float32Array(capacity * 3);
    const distances = new Float32Array(capacity);
    positions.set(guideDraftRenderState.positions);
    distances.set(guideDraftRenderState.distances);
    guideDraftRenderState.capacity = capacity;
    guideDraftRenderState.positions = positions;
    guideDraftRenderState.distances = distances;
    guideDraftRenderState.positionAttribute = new THREE.BufferAttribute(positions, 3);
    guideDraftRenderState.distanceAttribute = new THREE.BufferAttribute(distances, 1);
    guideDraftRenderState.positionAttribute.setUsage(THREE.DynamicDrawUsage);
    guideDraftRenderState.distanceAttribute.setUsage(THREE.DynamicDrawUsage);
    guideDraftGeometry.setAttribute("position", guideDraftRenderState.positionAttribute);
    guideDraftGeometry.setAttribute("lineDistance", guideDraftRenderState.distanceAttribute);
  }

  function updateGuideDraftVisual() {
    const pointCount = guideDraft?.points.length ?? 0;
    if (!pointCount) {
      guideDraftLine.visible = false;
      guideDraftGeometry.setDrawRange(0, 0);
      return;
    }

    ensureGuideDraftCapacity(pointCount);
    const index = pointCount - 1;
    const point = guideDraft.points[index];
    const positionIndex = index * 3;
    guideDraftRenderState.positions[positionIndex] = point.x;
    guideDraftRenderState.positions[positionIndex + 1] = point.y;
    guideDraftRenderState.positions[positionIndex + 2] = point.z;
    guideDraftRenderState.distances[index] = index === 0
      ? 0
      : guideDraftRenderState.distances[index - 1]
        + point.distanceTo(guideDraft.points[index - 1]);
    guideDraftRenderState.positionAttribute.needsUpdate = true;
    guideDraftRenderState.distanceAttribute.needsUpdate = true;
    guideDraftGeometry.setDrawRange(0, pointCount);
    guideDraftLine.visible = pointCount > 1;
    canvas.dataset.guideDraftPoints = String(pointCount);
    canvas.dataset.guideDraftVisible = String(guideDraftLine.visible);
    requestRender();
  }

  function appendGuideDraftSample(sample) {
    if (!guideDraft) return false;
    const hit = intersectPlaneFrame(sample, guideDraft.frame);
    if (!hit) return false;
    const lastPoint = guideDraft.points.at(-1);
    const minimumSpacing = Math.max(modelDiagonal * 0.00015, 0.00001);
    if (lastPoint && hit.position.distanceToSquared(lastPoint) < minimumSpacing ** 2) {
      return false;
    }
    guideDraft.points.push(hit.position);
    guideDraft.endClientX = sample.clientX;
    guideDraft.endClientY = sample.clientY;
    updateGuideDraftVisual();
    return true;
  }

  function beginDrawGuideDraft(event) {
    const anchorHit = hitTest(event);
    if (!anchorHit) {
      showGuideMessage("Start on model");
      return false;
    }
    const frame = viewPlaneFrame();
    if (!frame) {
      showGuideMessage("Camera unavailable");
      return false;
    }

    const anchor = new THREE.Vector3(
      anchorHit.position.x,
      anchorHit.position.y,
      anchorHit.position.z,
    );
    guideDraft = {
      pointerId: event.pointerId,
      floor: pendingGuideSourceType === "draw" && Math.abs(new THREE.Vector3(anchorHit.normal.x, anchorHit.normal.y, anchorHit.normal.z).normalize().y) >= Math.cos(Math.PI / 6),
      frame: { ...frame, origin: pointValue(anchor) },
      points: [anchor],
      startClientX: event.clientX,
      startClientY: event.clientY,
      endClientX: event.clientX,
      endClientY: event.clientY,
    };
    guideSelectionPenId = event.pointerId;
    guideDraftMaterial.dashSize = Math.max(modelDiagonal * 0.012, 0.002);
    guideDraftMaterial.gapSize = Math.max(modelDiagonal * 0.007, 0.001);
    showGuideMessage("Draw one guide line");
    updateGuideDraftVisual();
    return true;
  }

  function createGuideFromDrawGesture(draft) {
    if (!draft || draft.points.length < 2) return false;
    const start = draft.points[0];
    let end = draft.points.at(-1);
    if (draft.floor) {
      const floorHit = intersectPlaneFrame({ clientX: draft.endClientX, clientY: draft.endClientY }, {
        origin: pointValue(start), normal: { x: 0, y: 1, z: 0 },
        xAxis: { x: 1, y: 0, z: 0 }, yAxis: { x: 0, y: 0, z: 1 },
      });
      if (!floorHit) return false;
      end = floorHit.position;
    }
    const screenLength = Math.hypot(
      draft.endClientX - draft.startClientX,
      draft.endClientY - draft.startClientY,
    );
    const size = guideSize();
    const line = end.clone().sub(start);
    if (screenLength < 14 || line.length() < Math.max(modelDiagonal * 0.002, 0.0001)) return false;
    let frame;
    const screen = pendingGuideSourceType === "screen";
    if (screen) {
      const normal = new THREE.Vector3(draft.frame.normal.x, draft.frame.normal.y, draft.frame.normal.z).normalize();
      const xAxis = line.clone().addScaledVector(normal, -line.dot(normal)).normalize();
      frame = { origin: pointValue(start), normal: pointValue(normal), xAxis: pointValue(xAxis), yAxis: pointValue(new THREE.Vector3().crossVectors(normal, xAxis).normalize()), width: size, height: size };
    } else {
      if (!syncCamera()) return false;
      inverseTargetMatrix.copy(targetRoot.matrixWorld).invert();
      const view = camera.getWorldDirection(new THREE.Vector3()).transformDirection(inverseTargetMatrix);
      frame = extrudedGuideFrame(start, end, view, size, draft.floor);
      if (!frame) return false;
    }
    const origin = frame.origin;
    const plane = references.createTracePlane({ ...frame, visible: true, locked: false, sourceType: screen ? "draw" : "extrude" });
    if (screen) guideLabels.set(plane.id, "screen");
    guideAnchors.set(plane.id, { v: draft.floor ? 0 : 0.5 });
    tracePlaneOffsets.set(plane.id, { baseOrigin: origin, offset: 0 });
    activeTracePlaneId = plane.id;
    configureOffsetSlider();
    setActiveDrawingSupport(REFERENCE_TYPES.PLANE, plane.id);
    if (!screen) { planeControls.dataset.guideState = "edge-on"; showGuideMessage("Xoay camera để vẽ lên Guide"); }
    requestRender();
    return true;
  }

  function finishDrawGuideDraft(event) {
    if (!guideDraft || event.pointerId !== guideDraft.pointerId) return false;
    if (event.type === "pointerup") appendGuideDraftSample(event);
    const completedDraft = guideDraft;
    guideDraftLine.visible = false;
    guideDraftGeometry.setDrawRange(0, 0);
    guideDraft = null;
    if (!createGuideFromDrawGesture(completedDraft)) {
      showGuideMessage("Draw a longer line");
      return false;
    }
    return true;
  }

  function ensureGuideVisual(plane) {
    let mesh = guideVisuals.get(plane.id);
    if (!mesh) {
      mesh = new THREE.Mesh(guideGeometry, guideMaterial);
      mesh.renderOrder = 1;
      mesh.frustumCulled = false;
      guideVisuals.set(plane.id, mesh);
      targetRoot.add(mesh);
    }
    return mesh;
  }

  function updateGuideVisual(plane) {
    const mesh = ensureGuideVisual(plane);
    const normal = new THREE.Vector3(plane.normal.x, plane.normal.y, plane.normal.z);
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(plane.xAxis.x, plane.xAxis.y, plane.xAxis.z),
      new THREE.Vector3(plane.yAxis.x, plane.yAxis.y, plane.yAxis.z),
      normal,
    );
    mesh.position.set(
      plane.origin.x + normal.x * surfaceOffset,
      plane.origin.y + normal.y * surfaceOffset,
      plane.origin.z + normal.z * surfaceOffset,
    );
    mesh.quaternion.setFromRotationMatrix(basis);
    mesh.scale.set(plane.width, plane.height, 1);
    mesh.visible = plane.visible;
    mesh.updateMatrix();
  }

  function handleReferenceChange(referenceType, referenceId) {
    if (referenceType === REFERENCE_TYPES.PLANE) {
      const plane = references.getTracePlane(referenceId);
      if (plane) updateGuideVisual(plane);
    }
    refreshStrokesForReference(referenceType, referenceId);
  }

  function createFaceGuideFromHit(hit, source = "face") {
    const origin = pointValue(hit.position);
    let faceNormal = source === "horizontal" ? { x: 0, y: 1, z: 0 } : source === "wall-x" ? { x: 1, y: 0, z: 0 } : source === "wall-z" ? { x: 0, y: 0, z: 1 } : pointValue(hit.normal);
    const n = new THREE.Vector3(faceNormal.x, faceNormal.y, faceNormal.z).normalize();
    const axes = ["x", "y", "z"];
    const axis = axes.reduce((best, key) => Math.abs(n[key]) > Math.abs(n[best]) ? key : best, "x");
    if (Math.abs(n[axis]) >= GUIDE_AXIS_SNAP_COS) { faceNormal = { x: 0, y: 0, z: 0 }; faceNormal[axis] = Math.sign(n[axis]); }
    const frame = { normal: faceNormal, ...stablePlaneAxes(faceNormal) };
    const size = guideSize();
    const plane = references.createTracePlane({
      origin,
      normal: frame.normal,
      xAxis: frame.xAxis,
      yAxis: frame.yAxis,
      width: size,
      height: size,
      visible: true,
      locked: false,
      sourceType: source,
    });
    guideAnchors.set(plane.id, { v: null });
    tracePlaneOffsets.set(plane.id, { baseOrigin: origin, offset: 0 });
    activeTracePlaneId = plane.id;
    configureOffsetSlider();
    setActiveDrawingSupport(REFERENCE_TYPES.PLANE, plane.id);
    requestRender();
    return true;
  }

  function setActiveGuideOffset(value) {
    if (activeDrawingSupport.type !== REFERENCE_TYPES.PLANE) return;
    const plane = references.getTracePlane(activeDrawingSupport.id);
    const state = tracePlaneOffsets.get(activeDrawingSupport.id);
    if (!plane || !state) return;

    const offset = Number(value);
    if (!Number.isFinite(offset)) return;
    state.offset = offset;
    references.updateTracePlane(plane.id, {
      origin: {
        x: state.baseOrigin.x + plane.normal.x * offset,
        y: state.baseOrigin.y + plane.normal.y * offset,
        z: state.baseOrigin.z + plane.normal.z * offset,
      },
    });
    if (offsetOutput) offsetOutput.value = offset.toFixed(3);
    syncGuideControls();
  }

  function updateActionState() {
    const hasStrokes = strokes.length > 0;
    if (undoButton) undoButton.disabled = !hasStrokes;
    if (clearButton) clearButton.disabled = !hasStrokes;
    syncGuideControls();
  }

  function updatePointCount() {
    if (debug.pointCount) debug.pointCount.textContent = String(
      activeStroke?.points.length ?? lastStrokePointCount,
    );
  }

  function updateSurfaceOffset() {
    const dimensions = modelViewer.getDimensions?.();
    if (!dimensions) return;
    // Instanced raw dimensions can be inflated. Reuse the deployed adapter's
    // validated scale for existing Guide sizing/thresholds and overlay offset.
    const bounds = window.__instancingCamera?.getBounds?.();
    const diagonal = bounds?.source === 'metadata' && Number.isFinite(bounds.diagonal) && bounds.diagonal > 0
      ? bounds.diagonal
      : Math.hypot(dimensions.x, dimensions.y, dimensions.z);
    if (!Number.isFinite(diagonal) || diagonal <= 0) return;

    modelDiagonal = diagonal;
    // 0.002% of the model diagonal avoids coincident surfaces without
    // visibly lifting the stroke away from the architecture.
    surfaceOffset = diagonal * 0.00002;
    configureOffsetSlider();
    for (const plane of references.listTracePlanes()) updateGuideVisual(plane);
    for (const stroke of strokes) rebuildStrokeGeometry(stroke);
    if (activeStroke) rebuildStrokeGeometry(activeStroke);
  }

  function createRenderableStroke(referenceType, referenceId) {
    const stroke = createStrokeRecord({
      referenceType,
      referenceId,
      references,
    });
    const capacity = 128;
    const positions = new Float32Array(capacity * 3);
    const resolvedPositions = new Float32Array(capacity * 3);
    const geometry = new THREE.BufferGeometry();
    const attribute = new THREE.BufferAttribute(positions, 3);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", attribute);
    geometry.setDrawRange(0, 0);

    const line = new THREE.Line(geometry, strokeMaterial);
    line.renderOrder = 2;
    line.frustumCulled = false;
    targetRoot.add(line);
    strokeRenderStates.set(stroke.id, {
      capacity,
      positions,
      resolvedPositions,
      visibility: new Uint8Array(capacity).fill(1),
      attribute,
      geometry,
      line,
    });
    return stroke;
  }

  function createSurfaceStroke() {
    return createRenderableStroke(
      REFERENCE_TYPES.SURFACE,
      primaryModelSurfaceId,
    );
  }

  function createActiveStroke() {
    return createRenderableStroke(
      activeDrawingSupport.type,
      activeDrawingSupport.id,
    );
  }

  function getStrokeRenderState(stroke) {
    const renderState = strokeRenderStates.get(stroke.id);
    if (!renderState) throw new Error(`Missing render state for stroke: ${stroke.id}`);
    return renderState;
  }

  function ensureStrokeCapacity(stroke, pointCount) {
    const renderState = getStrokeRenderState(stroke);
    if (pointCount <= renderState.capacity) return;
    let capacity = renderState.capacity;
    while (capacity < pointCount) capacity *= 2;

    const positions = new Float32Array(capacity * 3);
    positions.set(renderState.positions);
    const resolvedPositions = new Float32Array(capacity * 3);
    resolvedPositions.set(renderState.resolvedPositions);
    const visibility = new Uint8Array(capacity);
    visibility.set(renderState.visibility);
    const attribute = new THREE.BufferAttribute(positions, 3);
    attribute.setUsage(THREE.DynamicDrawUsage);
    renderState.capacity = capacity;
    renderState.positions = positions;
    renderState.resolvedPositions = resolvedPositions;
    renderState.visibility = visibility;
    renderState.attribute = attribute;
    renderState.geometry.setAttribute("position", attribute);
  }

  function writeStrokePoint(stroke, index) {
    const point = stroke.points[index];
    const position = resolveStrokePoint(stroke, point, references, {
      surfaceOffset,
      planeOffset: surfaceOffset * 2,
    });
    const renderState = getStrokeRenderState(stroke);
    const target = index * 3;
    renderState.resolvedPositions[target] = position.x;
    renderState.resolvedPositions[target + 1] = position.y;
    renderState.resolvedPositions[target + 2] = position.z;
    renderState.positions[target] = position.x;
    renderState.positions[target + 1] = position.y;
    renderState.positions[target + 2] = position.z;
    renderState.visibility[index] = 1;
  }

  function updateStrokeDrawRange(stroke) {
    const renderState = getStrokeRenderState(stroke);
    renderState.geometry.setDrawRange(0, stroke.points.length);
    renderState.attribute.needsUpdate = true;
    renderState.line.visible = isStrokeReferenceVisible(stroke, references);
  }

  function appendStrokePoint(stroke, point) {
    stroke.points.push(point);
    ensureStrokeCapacity(stroke, stroke.points.length);
    writeStrokePoint(stroke, stroke.points.length - 1);
    updateStrokeDrawRange(stroke);
  }

  function rebuildStrokeGeometry(stroke) {
    ensureStrokeCapacity(stroke, stroke.points.length);
    for (let index = 0; index < stroke.points.length; index += 1) {
      writeStrokePoint(stroke, index);
    }
    updateStrokeDrawRange(stroke);
    markOcclusionDirty({ immediate: true });
  }

  function refreshStrokesForReference(referenceType, referenceId) {
    for (const stroke of strokes) {
      if (
        stroke.referenceType === referenceType
        && stroke.referenceId === referenceId
      ) {
        rebuildStrokeGeometry(stroke);
      }
    }
    if (
      activeStroke?.referenceType === referenceType
      && activeStroke.referenceId === referenceId
    ) {
      rebuildStrokeGeometry(activeStroke);
    }
    requestRender();
  }

  function disposeStroke(stroke) {
    const renderState = strokeRenderStates.get(stroke.id);
    if (!renderState) return;
    targetRoot.remove(renderState.line);
    renderState.geometry.dispose();
    strokeRenderStates.delete(stroke.id);
  }

  function syncCamera() {
    if (!modelViewer.loaded) return false;
    const orbit = modelViewer.getCameraOrbit?.();
    const target = modelViewer.getCameraTarget?.();
    const fieldOfView = Number(modelViewer.getFieldOfView?.());
    if (!orbit || !target || !Number.isFinite(fieldOfView)) return false;

    const rect = viewerShell.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    camera.aspect = rect.width / rect.height;
    camera.fov = fieldOfView;
    camera.near = Math.max(orbit.radius / 10000, 0.000001);
    camera.far = Math.max(orbit.radius * 100, orbit.radius + modelDiagonal * 4, 1);
    camera.position.setFromSphericalCoords(orbit.radius, orbit.phi, orbit.theta);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    // model-viewer translates by the negative camera target, then rotates
    // around the scene origin. This nested hierarchy mirrors that transform.
    turntableRoot.rotation.set(0, Number(modelViewer.turntableRotation) || 0, 0);
    targetRoot.position.set(-target.x, -target.y, -target.z);
    turntableRoot.updateMatrixWorld(true);
    return true;
  }

  function occlusionPolicy() {
    const quality = getViewerQualityState();
    const profile = OCCLUSION_PROFILES[quality.selectedProfile]
      || OCCLUSION_PROFILES.balanced;
    const model = quality.model;
    const heavyModel = Boolean(model) && (
      model.renderedTriangles >= 1_500_000
      || model.drawCalls >= 4_000
      || model.primitives >= 4_000
    );
    if (!heavyModel) return { ...profile, heavyModel, hideDuringMotion: false };
    const settledMaxTests = quality.selectedProfile === "high"
      ? 24
      : quality.selectedProfile === "mobile"
        ? 8
        : 12;
    return {
      ...profile,
      movingMaxTests: 0,
      settledMaxTests,
      heavyModel,
      hideDuringMotion: true,
    };
  }

  function setRenderedPointVisibility(renderState, index, visible) {
    const next = visible ? 1 : 0;
    if (renderState.visibility[index] === next) return false;
    renderState.visibility[index] = next;
    const target = index * 3;
    if (visible) {
      renderState.positions[target] = renderState.resolvedPositions[target];
      renderState.positions[target + 1] = renderState.resolvedPositions[target + 1];
      renderState.positions[target + 2] = renderState.resolvedPositions[target + 2];
    } else {
      // A non-finite vertex breaks THREE.Line at this point, allowing visible
      // runs on either side of an occluded run without creating new objects.
      renderState.positions[target] = Number.NaN;
      renderState.positions[target + 1] = Number.NaN;
      renderState.positions[target + 2] = Number.NaN;
    }
    return true;
  }

  function restoreStrokeVisibility(stroke) {
    const renderState = getStrokeRenderState(stroke);
    let changed = false;
    for (let index = 0; index < stroke.points.length; index += 1) {
      changed = setRenderedPointVisibility(renderState, index, true) || changed;
    }
    if (changed) renderState.attribute.needsUpdate = true;
    renderState.line.visible = isStrokeReferenceVisible(stroke, references);
  }

  function pointIsVisibleFromCamera(renderState, index, rect, tolerance) {
    const source = index * 3;
    occlusionPoint.set(
      renderState.resolvedPositions[source],
      renderState.resolvedPositions[source + 1],
      renderState.resolvedPositions[source + 2],
    );
    occlusionWorldPoint.copy(occlusionPoint);
    targetRoot.localToWorld(occlusionWorldPoint);
    const strokeDistance = camera.position.distanceTo(occlusionWorldPoint);
    occlusionCameraPoint.copy(occlusionWorldPoint).project(camera);
    if (
      !Number.isFinite(occlusionCameraPoint.x)
      || !Number.isFinite(occlusionCameraPoint.y)
      || !Number.isFinite(occlusionCameraPoint.z)
      || occlusionCameraPoint.z < -1
      || occlusionCameraPoint.z > 1
      || Math.abs(occlusionCameraPoint.x) > 1.02
      || Math.abs(occlusionCameraPoint.y) > 1.02
    ) {
      return false;
    }

    const clientX = rect.left + (occlusionCameraPoint.x + 1) * rect.width / 2;
    const clientY = rect.top + (1 - occlusionCameraPoint.y) * rect.height / 2;
    const hit = hitTest({ clientX, clientY });
    if (!hit?.position) return true;

    occlusionHitPoint.set(hit.position.x, hit.position.y, hit.position.z);
    targetRoot.localToWorld(occlusionHitPoint);
    const hitDistance = camera.position.distanceTo(occlusionHitPoint);
    return hitDistance + tolerance >= strokeDistance;
  }

  function updateSurfaceStrokeOcclusion(stroke, stride, rect, tolerance, wholeStroke = false) {
    const renderState = getStrokeRenderState(stroke);
    const pointCount = stroke.points.length;
    if (!pointCount) return { tests: 0, visiblePoints: 0, hiddenPoints: 0 };

    const sampleIndices = [];
    const sampleVisibility = [];
    if (wholeStroke) {
      sampleIndices.push(Math.floor((pointCount - 1) / 2));
    } else {
      for (let index = 0; index < pointCount; index += stride) sampleIndices.push(index);
      if (sampleIndices.at(-1) !== pointCount - 1) sampleIndices.push(pointCount - 1);
    }
    for (const index of sampleIndices) {
      sampleVisibility.push(pointIsVisibleFromCamera(renderState, index, rect, tolerance));
    }

    const visibility = new Uint8Array(pointCount);
    if (wholeStroke || sampleIndices.length === 1) {
      visibility.fill(sampleVisibility[0] ? 1 : 0);
    } else {
      for (let sample = 0; sample < sampleIndices.length - 1; sample += 1) {
        const start = sampleIndices[sample];
        const end = sampleIndices[sample + 1];
        const startVisible = sampleVisibility[sample];
        const endVisible = sampleVisibility[sample + 1];
        const split = (start + end) / 2;
        for (let index = start; index <= end; index += 1) {
          visibility[index] = (index <= split ? startVisible : endVisible) ? 1 : 0;
        }
      }
    }

    let changed = false;
    let visiblePoints = 0;
    for (let index = 0; index < pointCount; index += 1) {
      const visible = visibility[index] === 1;
      if (visible) visiblePoints += 1;
      changed = setRenderedPointVisibility(renderState, index, visible) || changed;
    }
    if (changed) renderState.attribute.needsUpdate = true;
    renderState.line.visible = visiblePoints > 1;
    return {
      tests: sampleIndices.length,
      visiblePoints,
      hiddenPoints: pointCount - visiblePoints,
    };
  }

  function recomputeStrokeOcclusion({ force = false, settled = false } = {}) {
    if (!sketchRenderingEnabled || (!force && !occlusionDirty)) return false;
    occlusionDirty = false;
    if (!syncCamera()) return false;

    const startedAt = performance.now();
    const profile = occlusionPolicy();
    const surfaceStrokes = strokes.filter((stroke) => (
      stroke.referenceType === REFERENCE_TYPES.SURFACE && stroke.points.length > 0
    ));
    const totalPoints = surfaceStrokes.reduce((sum, stroke) => sum + stroke.points.length, 0);
    const testBudget = settled ? profile.settledMaxTests : profile.movingMaxTests;
    const wholeStroke = testBudget < surfaceStrokes.length * 2;
    const stride = Math.max(
      profile.sampleStride,
      Math.ceil(totalPoints / Math.max(1, testBudget)),
    );
    const rect = viewerShell.getBoundingClientRect();
    const tolerance = Math.max(surfaceOffset * 4, modelDiagonal * 0.00001);
    let tests = 0;
    let visiblePoints = 0;
    let hiddenPoints = 0;
    let skippedPlaneStrokes = 0;

    for (const stroke of strokes) {
      if (stroke.referenceType !== REFERENCE_TYPES.SURFACE) {
        // Trace-plane strokes and guide geometry intentionally retain their
        // existing reference-plane visibility semantics.
        restoreStrokeVisibility(stroke);
        skippedPlaneStrokes += 1;
        continue;
      }
      if (strokeVisibilityMode === STROKE_VISIBILITY_MODES.XRAY) {
        restoreStrokeVisibility(stroke);
        visiblePoints += stroke.points.length;
        continue;
      }
      const result = updateSurfaceStrokeOcclusion(
        stroke,
        stride,
        rect,
        tolerance,
        wholeStroke,
      );
      tests += result.tests;
      visiblePoints += result.visiblePoints;
      hiddenPoints += result.hiddenPoints;
    }

    const elapsed = performance.now() - startedAt;
    lastOcclusionUpdateAt = performance.now();
    occlusionMetrics.updates += 1;
    occlusionMetrics.totalMs += elapsed;
    occlusionMetrics.maximumMs = Math.max(occlusionMetrics.maximumMs, elapsed);
    occlusionMetrics.lastMs = elapsed;
    occlusionMetrics.totalTests += tests;
    occlusionMetrics.lastTests = tests;
    occlusionMetrics.lastVisiblePoints = visiblePoints;
    occlusionMetrics.lastHiddenPoints = hiddenPoints;
    occlusionMetrics.skippedPlaneStrokes = skippedPlaneStrokes;
    occlusionMetrics.profile = getViewerQualityState().selectedProfile;
    occlusionMetrics.sampleStride = stride;
    occlusionMetrics.throttleMs = profile.throttleMs;
    occlusionMetrics.phase = settled ? "settled" : "moving";
    occlusionMetrics.testBudget = testBudget;
    occlusionMetrics.heavyModel = profile.heavyModel;
    occlusionMetrics.hiddenDuringMotion = profile.hideDuringMotion;
    canvas.dataset.strokeVisibilityMode = strokeVisibilityMode;
    canvas.dataset.occlusionTests = String(tests);
    canvas.dataset.occlusionMs = elapsed.toFixed(2);
    requestRender();
    return true;
  }

  function clearOcclusionTimers() {
    if (occlusionTimer !== null) clearTimeout(occlusionTimer);
    if (occlusionSettleTimer !== null) clearTimeout(occlusionSettleTimer);
    occlusionTimer = null;
    occlusionSettleTimer = null;
  }

  function markOcclusionDirty({ immediate = false } = {}) {
    if (!sketchRenderingEnabled || strokeVisibilityMode !== STROKE_VISIBILITY_MODES.NORMAL) {
      return;
    }
    const hasSurfaceStroke = strokes.some((stroke) => (
      stroke.referenceType === REFERENCE_TYPES.SURFACE && stroke.points.length > 0
    ));
    if (!hasSurfaceStroke) {
      occlusionDirty = false;
      return;
    }
    occlusionDirty = true;
    const profile = occlusionPolicy();
    if (!immediate && profile.hideDuringMotion) {
      for (const stroke of strokes) {
        if (stroke.referenceType === REFERENCE_TYPES.SURFACE) {
          getStrokeRenderState(stroke).line.visible = false;
        }
      }
      requestRender();
    }
    if ((immediate || profile.movingMaxTests > 0) && occlusionTimer === null) {
      const elapsed = performance.now() - lastOcclusionUpdateAt;
      const delay = immediate ? 0 : Math.max(0, profile.throttleMs - elapsed);
      occlusionTimer = setTimeout(() => {
        occlusionTimer = null;
        recomputeStrokeOcclusion({ settled: immediate });
      }, delay);
    }
    if (!immediate) {
      if (occlusionSettleTimer !== null) clearTimeout(occlusionSettleTimer);
      occlusionSettleTimer = setTimeout(() => {
        occlusionSettleTimer = null;
        occlusionDirty = true;
        recomputeStrokeOcclusion({ settled: true });
      }, profile.settleMs);
    }
  }

  function setStrokeVisibilityMode(mode) {
    if (!Object.values(STROKE_VISIBILITY_MODES).includes(mode)) return false;
    strokeVisibilityMode = mode;
    clearOcclusionTimers();
    if (mode === STROKE_VISIBILITY_MODES.XRAY) {
      for (const stroke of strokes) restoreStrokeVisibility(stroke);
      requestRender();
    } else {
      markOcclusionDirty({ immediate: true });
    }
    return true;
  }

  function setSketchRenderingEnabled(enabled) {
    sketchRenderingEnabled = Boolean(enabled);
    canvas.hidden = !sketchRenderingEnabled;
    clearOcclusionTimers();
    if (!sketchRenderingEnabled) {
      renderer.clear();
      overlayWasRendered = false;
      return;
    }
    markOcclusionDirty({ immediate: true });
    requestRender();
  }

  function resetPerformanceMetrics() {
    Object.assign(renderMetrics, { frames: 0, totalMs: 0, maximumMs: 0, calls: 0 });
    Object.assign(occlusionMetrics, {
      updates: 0,
      totalMs: 0,
      maximumMs: 0,
      lastMs: 0,
      totalTests: 0,
      lastTests: 0,
      lastVisiblePoints: 0,
      lastHiddenPoints: 0,
      skippedPlaneStrokes: 0,
    });
  }

  function hasVisibleOverlayContent() {
    if (!sketchRenderingEnabled) return false;
    if (activeStroke || strokeRenderStates.size || guideDraftLine.visible) return true;
    for (const mesh of guideVisuals.values()) {
      if (mesh.visible) return true;
    }
    return false;
  }

  function renderScene() {
    renderRequested = false;
    const hasContent = hasVisibleOverlayContent();
    if (!hasContent) {
      if (overlayWasRendered) renderer.clear();
      overlayWasRendered = false;
      return;
    }
    if (syncCamera()) {
      const startedAt = performance.now();
      renderer.render(scene, camera);
      const elapsed = performance.now() - startedAt;
      renderMetrics.frames += 1;
      renderMetrics.totalMs += elapsed;
      renderMetrics.maximumMs = Math.max(renderMetrics.maximumMs, elapsed);
      renderMetrics.calls += renderer.info.render.calls;
      overlayWasRendered = true;
    }
    if (
      modelViewer.hasAttribute("auto-rotate")
      && (strokes.length > 0 || activeStroke)
    ) {
      requestRender();
    }
  }

  function requestRender() {
    if (renderRequested) return;
    renderRequested = true;
    requestAnimationFrame(renderScene);
  }

  function resizeRenderer() {
    const rect = viewerShell.getBoundingClientRect();
    const quality = getViewerQualityState();
    const dprCap = quality.profile?.overlayDprCap ?? 2;
    const overlayDpr = Math.min(window.devicePixelRatio || 1, dprCap);
    renderer.setPixelRatio(overlayDpr);
    renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height), false);
    if (debug.qualityProfile) {
      if (debug.qualityProfile) debug.qualityProfile.textContent = `${quality.mode} → ${quality.selectedProfile}`;
      if (debug.overlayDpr) debug.overlayDpr.textContent = overlayDpr.toFixed(2);
    }
    requestRender();
  }

  function projectedClientPosition(point) {
    if (!syncCamera()) return null;
    const rect = viewerShell.getBoundingClientRect();
    const projected = new THREE.Vector3(point.x, point.y, point.z);
    targetRoot.localToWorld(projected);
    projected.project(camera);
    return {
      x: rect.left + (projected.x + 1) * rect.width / 2,
      y: rect.top + (1 - projected.y) * rect.height / 2,
    };
  }

  function trackProjectionError(position, sample) {
    const projected = projectedClientPosition(position);
    if (!projected) return;
    lastProjectionError = Math.hypot(
      projected.x - sample.clientX,
      projected.y - sample.clientY,
    );
    maximumProjectionError = Math.max(maximumProjectionError, lastProjectionError);
  }

  function validateCameraSync() {
    const rect = viewerShell.getBoundingClientRect();
    const samples = [
      [0.5, 0.5],
      [0.4, 0.5],
      [0.6, 0.5],
      [0.5, 0.4],
      [0.5, 0.6],
      [0.3, 0.5],
      [0.7, 0.5],
    ];

    for (const [xRatio, yRatio] of samples) {
      const clientX = rect.left + rect.width * xRatio;
      const clientY = rect.top + rect.height * yRatio;
      const hit = hitTest({ clientX, clientY });
      if (!hit) continue;
      const projected = projectedClientPosition(pointValue(hit.position));
      if (!projected) break;
      const error = Math.hypot(projected.x - clientX, projected.y - clientY);
      canvas.dataset.cameraSync = error <= 1.5 ? "pass" : "fail";
      canvas.dataset.cameraSyncError = error.toFixed(3);
      if (error > 1.5) {
        console.warn(`Sketch camera synchronization error: ${error.toFixed(2)}px`);
      }
      return;
    }

    canvas.dataset.cameraSync = "no-hit";
  }

  function hitTest(sample) {
    try {
      return modelViewer.positionAndNormalFromPoint(sample.clientX, sample.clientY);
    } catch {
      return null;
    }
  }

  function intersectPlaneFrame(sample, plane, guard = false) {
    if (!plane || !syncCamera()) return null;
    const rect = viewerShell.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((sample.clientX - rect.left) / rect.width) * 2 - 1,
      -((sample.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    inverseTargetMatrix.copy(targetRoot.matrixWorld).invert();
    rayInModelSpace.copy(raycaster.ray).applyMatrix4(inverseTargetMatrix);

    const normal = new THREE.Vector3(plane.normal.x, plane.normal.y, plane.normal.z);
    const origin = new THREE.Vector3(plane.origin.x, plane.origin.y, plane.origin.z);
    if (guard) {
      if (Math.abs(rayInModelSpace.direction.dot(normal.normalize())) < GUIDE_EDGE_ON_SIN) {
        planeControls.dataset.guideState = "edge-on";
        showGuideMessage("Xoay camera để vẽ lên Guide");
        return null;
      }
      if (planeControls.dataset.guideState === "edge-on") {
        planeControls.dataset.guideState = "ready";
        guideInstruction.hidden = true;
        syncGuideControls();
      }
    }
    intersectionPlane.setFromNormalAndCoplanarPoint(normal, origin);
    const position = rayInModelSpace.intersectPlane(
      intersectionPlane,
      new THREE.Vector3(),
    );
    if (!position) return null;

    const delta = position.clone().sub(origin);
    const xAxis = new THREE.Vector3(plane.xAxis.x, plane.xAxis.y, plane.xAxis.z);
    const yAxis = new THREE.Vector3(plane.yAxis.x, plane.yAxis.y, plane.yAxis.z);
    const u = delta.dot(xAxis);
    const v = delta.dot(yAxis);
    return { position, normal, u, v };
  }

  function intersectTracePlane(sample, planeId) {
    const plane = references.getTracePlane(planeId);
    if (!plane || !plane.visible) return null;
    return intersectPlaneFrame(sample, plane, true);
  }

  function guidePreviewContains(hit, plane) {
    return Boolean(
      hit
      && plane
      && Math.abs(hit.u) <= plane.width / 2
      && Math.abs(hit.v) <= plane.height / 2
    );
  }

  function alignCameraToGuide(focusPoint) {
    if (
      activeDrawingSupport.type !== REFERENCE_TYPES.PLANE
      || !activeDrawingSupport.id
      || !syncCamera()
    ) return false;
    const plane = references.getTracePlane(activeDrawingSupport.id);
    const orbit = modelViewer.getCameraOrbit?.();
    if (!plane || !orbit) return false;

    const direction = new THREE.Vector3(
      plane.normal.x,
      plane.normal.y,
      plane.normal.z,
    ).applyAxisAngle(new THREE.Vector3(0, 1, 0), turntableRoot.rotation.y).normalize();
    const currentCameraDirection = camera.position.clone().normalize();
    if (direction.dot(currentCameraDirection) < 0) direction.negate();

    const currentViewMode = window.__viewerViewMode?.getState?.().viewMode;
    if (currentViewMode && currentViewMode !== "perspective") {
      showGuideMessage("Use Perspective for this Guide", { transient: true });
      return false;
    }

    const spherical = new THREE.Spherical().setFromVector3(
      direction.multiplyScalar(orbit.radius),
    );
    const focus = focusPoint || plane.origin;
    if (modelViewer.hasAttribute("auto-rotate")) {
      document.querySelector("#rotateButton")?.click();
    }
    modelViewer.cameraTarget = `${focus.x}m ${focus.y}m ${focus.z}m`;
    modelViewer.cameraOrbit = `${spherical.theta}rad ${spherical.phi}rad ${orbit.radius}m`;
    showGuideMessage("View aligned", { transient: true });
    requestRender();
    return true;
  }

  function registerGuideTap(candidate) {
    if (activeDrawingSupport.type !== REFERENCE_TYPES.PLANE) return;
    const plane = references.getTracePlane(activeDrawingSupport.id);
    const hit = intersectTracePlane(candidate, activeDrawingSupport.id);
    if (!guidePreviewContains(hit, plane)) {
      lastGuideTap = null;
      return;
    }

    const now = performance.now();
    if (
      lastGuideTap
      && now - lastGuideTap.time <= 360
      && Math.hypot(
        candidate.clientX - lastGuideTap.clientX,
        candidate.clientY - lastGuideTap.clientY,
      ) <= 36
    ) {
      lastGuideTap = null;
      alignCameraToGuide(pointValue(hit.position));
      return;
    }
    lastGuideTap = {
      time: now,
      clientX: candidate.clientX,
      clientY: candidate.clientY,
    };
  }

  function clearConstraintTimer() {
    if (directionConstraint.timer) clearTimeout(directionConstraint.timer);
    directionConstraint.timer = null;
  }

  function constraintAxisFromHistory() {
    if (penRawHistory.length < 2 || !activeStroke) return null;
    const latest = penRawHistory.at(-1);
    const earlier = penRawHistory[Math.max(0, penRawHistory.length - 7)];
    const threshold = Math.cos(35 * Math.PI / 180);

    if (activeStroke.referenceType === REFERENCE_TYPES.PLANE) {
      const du = latest.u - earlier.u;
      const dv = latest.v - earlier.v;
      const length = Math.hypot(du, dv);
      if (length <= Math.max(modelDiagonal * 0.0002, 0.00001)) return null;
      const xScore = Math.abs(du) / length;
      const yScore = Math.abs(dv) / length;
      const score = Math.max(xScore, yScore);
      if (score < threshold) return null;
      return xScore >= yScore ? "guide-x" : "guide-y";
    }

    const delta = new THREE.Vector3(
      latest.position.x - earlier.position.x,
      latest.position.y - earlier.position.y,
      latest.position.z - earlier.position.z,
    );
    const length = delta.length();
    if (length <= Math.max(modelDiagonal * 0.0002, 0.00001)) return null;
    const scores = [
      ["world-y", Math.abs(delta.y) / length],
      ["world-x", Math.abs(delta.x) / length],
      ["world-z", Math.abs(delta.z) / length],
    ].sort((a, b) => b[1] - a[1]);
    return scores[0][1] >= threshold ? scores[0][0] : null;
  }

  function constraintLabel(axis) {
    if (axis === "guide-x") return "Along guide";
    if (axis === "guide-y") return "Across guide";
    if (axis === "world-y") return "Vertical";
    if (axis === "world-x" || axis === "world-z") return "Horizontal";
    return "Hold · move near a direction";
  }

  function updateConstraintHint() {
    if (constraintHint) constraintHint.hidden = !directionConstraint.active;
    if (directionConstraint.active) {
      if (constraintHint) constraintHint.textContent = constraintLabel(directionConstraint.axis);
    }
  }

  function activateDirectionConstraint() {
    directionConstraint.timer = null;
    if (
      directionConstraint.touchId === null
      || !activeStroke
      || activePenId === null
      || !activeStroke.points.length
    ) return;
    directionConstraint.active = true;
    directionConstraint.axis = constraintAxisFromHistory();
    directionConstraint.baseline = structuredClone(activeStroke.points.at(-1));
    updateConstraintHint();
  }

  function beginDirectionConstraint(event) {
    if (directionConstraint.touchId !== null) return;
    directionConstraint.touchId = event.pointerId;
    directionConstraint.startX = event.clientX;
    directionConstraint.startY = event.clientY;
    clearConstraintTimer();
    directionConstraint.timer = setTimeout(activateDirectionConstraint, 180);
  }

  function releaseDirectionConstraint({ keepTouch = false } = {}) {
    clearConstraintTimer();
    directionConstraint.active = false;
    directionConstraint.axis = null;
    directionConstraint.baseline = null;
    if (!keepTouch) directionConstraint.touchId = null;
    updateConstraintHint();
  }

  function applyDirectionConstraint(point) {
    if (!directionConstraint.active || !directionConstraint.baseline) return point;
    if (!directionConstraint.axis) {
      directionConstraint.axis = constraintAxisFromHistory();
      updateConstraintHint();
      if (!directionConstraint.axis) return point;
    }

    const baseline = directionConstraint.baseline;
    if (directionConstraint.axis === "guide-x") {
      return { ...point, v: baseline.v };
    }
    if (directionConstraint.axis === "guide-y") {
      return { ...point, u: baseline.u };
    }

    const axis = directionConstraint.axis === "world-y"
      ? new THREE.Vector3(0, 1, 0)
      : directionConstraint.axis === "world-x"
        ? new THREE.Vector3(1, 0, 0)
        : new THREE.Vector3(0, 0, 1);
    const basePosition = new THREE.Vector3(
      baseline.position.x,
      baseline.position.y,
      baseline.position.z,
    );
    const rawPosition = new THREE.Vector3(
      point.position.x,
      point.position.y,
      point.position.z,
    );
    const position = basePosition.add(
      axis.multiplyScalar(rawPosition.sub(basePosition).dot(axis)),
    );
    return { ...point, position: pointValue(position) };
  }

  function addLocalTestStroke() {
    const enabled = location.hostname === "localhost"
      && new URLSearchParams(location.search).has("sketch-test");
    if (!enabled) return;

    const rect = viewerShell.getBoundingClientRect();
    const stroke = createSurfaceStroke();
    for (let index = 0; index <= 36; index += 1) {
      const progress = index / 36;
      const clientX = rect.left + rect.width * (0.36 + progress * 0.28);
      const clientY = rect.top + rect.height * (
        0.55 + Math.sin(progress * Math.PI * 2) * 0.035
      );
      const hit = hitTest({ clientX, clientY });
      if (!hit) continue;
      appendStrokePoint(stroke, {
        position: pointValue(hit.position),
        normal: pointValue(hit.normal),
        pressure: 0.5,
        tiltX: 0,
        tiltY: 0,
        timestamp: performance.now(),
      });
    }

    if (stroke.points.length >= 2) {
      strokes.push(stroke);
      lastStrokePointCount = stroke.points.length;
      canvas.dataset.localTestPoints = String(stroke.points.length);
      updatePointCount();
      updateActionState();
    } else {
      disposeStroke(stroke);
      canvas.dataset.localTestPoints = "0";
    }
    markOcclusionDirty({ immediate: true });
    requestRender();
  }

  function addBenchmarkSurfaceStrokes(requestedCount = 1) {
    if (!(["localhost", "127.0.0.1"].includes(location.hostname))) return 0;
    const count = Math.max(0, Math.min(24, Math.floor(Number(requestedCount) || 0)));
    const rect = viewerShell.getBoundingClientRect();
    let created = 0;
    for (let strokeIndex = 0; strokeIndex < count; strokeIndex += 1) {
      const stroke = createSurfaceStroke();
      const row = strokeIndex % 8;
      const band = Math.floor(strokeIndex / 8);
      const rowOffsets = [0, 0.05, -0.05, 0.1, -0.1, 0.15, -0.15, 0.2];
      const yBase = 0.5 + rowOffsets[row];
      for (let index = 0; index <= 28; index += 1) {
        const progress = index / 28;
        const sample = {
          clientX: rect.left + rect.width * (0.32 + progress * 0.36),
          clientY: rect.top + rect.height * (
            yBase + Math.sin(progress * Math.PI * 2 + band) * 0.012
          ),
        };
        const hit = hitTest(sample);
        if (!hit) continue;
        appendStrokePoint(stroke, {
          position: pointValue(hit.position),
          normal: pointValue(hit.normal),
          pressure: 0.5,
          tiltX: 0,
          tiltY: 0,
          timestamp: performance.now(),
        });
      }
      if (stroke.points.length >= 2) {
        strokes.push(stroke);
        created += 1;
      } else {
        disposeStroke(stroke);
      }
    }
    lastStrokePointCount = strokes.at(-1)?.points.length ?? 0;
    updatePointCount();
    updateActionState();
    markOcclusionDirty({ immediate: true });
    requestRender();
    return created;
  }

  function addLocalGuideTest() {
    const params = new URLSearchParams(location.search);
    const enabled = location.hostname === "localhost" && params.has("guide-test");
    if (!enabled) return;
    const sourceType = ["draw", "view"].includes(params.get("guide-test"))
      ? "draw"
      : "face";

    const rect = viewerShell.getBoundingClientRect();
    const candidates = [
      [0.5, 0.5],
      [0.45, 0.5],
      [0.55, 0.5],
      [0.5, 0.45],
      [0.5, 0.55],
    ];
    let guideHit = null;
    for (const [xRatio, yRatio] of candidates) {
      guideHit = hitTest({
        clientX: rect.left + rect.width * xRatio,
        clientY: rect.top + rect.height * yRatio,
      });
      if (guideHit) break;
    }
    if (!guideHit) {
      canvas.dataset.localGuideTestPoints = "no-hit";
      return;
    }

    let guideCreated = false;
    if (sourceType === "draw") {
      const frame = viewPlaneFrame();
      const anchor = new THREE.Vector3(
        guideHit.position.x,
        guideHit.position.y,
        guideHit.position.z,
      );
      const endSample = {
        clientX: rect.left + rect.width * 0.68,
        clientY: rect.top + rect.height * 0.44,
      };
      const endHit = frame && intersectPlaneFrame(endSample, {
        ...frame,
        origin: pointValue(anchor),
      });
      if (frame && endHit) {
        guideCreated = createGuideFromDrawGesture({
          frame: { ...frame, origin: pointValue(anchor) },
          points: [anchor, endHit.position],
          startClientX: rect.left + rect.width * 0.5,
          startClientY: rect.top + rect.height * 0.5,
          endClientX: endSample.clientX,
          endClientY: endSample.clientY,
        });
      }
    } else {
      guideCreated = createFaceGuideFromHit(guideHit);
    }
    if (!guideCreated) {
      canvas.dataset.localGuideTestPoints = "frame-error";
      return;
    }
    const stroke = createActiveStroke();
    let outsidePreviewPoints = 0;
    for (let index = 0; index <= 24; index += 1) {
      const progress = index / 24;
      const sample = {
        clientX: rect.left + rect.width * (0.18 + progress * 0.64),
        clientY: rect.top + rect.height * (
          0.5 + Math.sin(progress * Math.PI * 2) * 0.045
        ),
      };
      const hit = intersectTracePlane(sample, activeTracePlaneId);
      if (!hit) continue;
      const plane = references.getTracePlane(activeTracePlaneId);
      if (
        Math.abs(hit.u) > plane.width / 2
        || Math.abs(hit.v) > plane.height / 2
      ) {
        outsidePreviewPoints += 1;
      }
      appendStrokePoint(stroke, {
        u: hit.u,
        v: hit.v,
        pressure: 0.5,
        tiltX: 0,
        tiltY: 0,
        timestamp: performance.now(),
      });
    }

    if (stroke.points.length >= 2) {
      strokes.push(stroke);
      lastStrokePointCount = stroke.points.length;
      canvas.dataset.localGuideTestPoints = String(stroke.points.length);
      canvas.dataset.localGuideTestReference = stroke.referenceId;
      canvas.dataset.localGuideTestSource = sourceType;
      canvas.dataset.localGuideOutsidePoints = String(outsidePreviewPoints);
      const plane = references.getTracePlane(stroke.referenceId);
      canvas.dataset.localGuideSourceMetadata = plane?.sourceType || "missing";
      updatePointCount();
      updateActionState();
    } else {
      disposeStroke(stroke);
      canvas.dataset.localGuideTestPoints = "0";
    }
    requestRender();
  }

  function addLocalSprint07Checks() {
    const params = new URLSearchParams(location.search);
    if (location.hostname !== "localhost" || !params.has("sprint07-test")) return;

    const plane = activeTracePlaneId
      ? references.getTracePlane(activeTracePlaneId)
      : null;
    if (plane) {
      directionConstraint.active = true;
      directionConstraint.axis = "guide-x";
      directionConstraint.baseline = { u: 2, v: 3 };
      const guideX = applyDirectionConstraint({ u: 9, v: 11 });
      directionConstraint.axis = "guide-y";
      const guideY = applyDirectionConstraint({ u: 9, v: 11 });
      canvas.dataset.localGuideConstraint = (
        guideX.u === 9
        && guideX.v === 3
        && guideY.u === 2
        && guideY.v === 11
      ) ? "pass" : "fail";
      releaseDirectionConstraint();
    }

    directionConstraint.active = true;
    directionConstraint.axis = "world-y";
    directionConstraint.baseline = {
      position: { x: 1, y: 2, z: 3 },
    };
    const constrainedModelPoint = applyDirectionConstraint({
      position: { x: 7, y: 8, z: 9 },
      normal: { x: 0, y: 0, z: 1 },
    });
    canvas.dataset.localModelConstraint = (
      constrainedModelPoint.position.x === 1
      && constrainedModelPoint.position.y === 8
      && constrainedModelPoint.position.z === 3
    ) ? "pass" : "fail";
    releaseDirectionConstraint();

    if (plane && params.get("sprint07-test") === "align") {
      canvas.dataset.localGuideAlign = alignCameraToGuide(plane.origin)
        ? "requested"
        : "fail";
    }
  }

  function inspectPenSample(sample, { store = false } = {}) {
    const referenceType = store && activeStroke
      ? activeStroke.referenceType
      : activeDrawingSupport.type;
    const referenceId = store && activeStroke
      ? activeStroke.referenceId
      : activeDrawingSupport.id;
    const hit = referenceType === REFERENCE_TYPES.PLANE
      ? intersectTracePlane(sample, referenceId)
      : hitTest(sample);
    const pressure = Number(sample.pressure) || 0;

    if (debug.pointerType) debug.pointerType.textContent = "pen";
    if (debug.hit) debug.hit.textContent = hit ? "yes" : "no";
    if (debug.pressure) debug.pressure.textContent = pressure.toFixed(3);
    if (debug.xyz) debug.xyz.textContent = hit
      ? `${hit.position.x.toFixed(3)}, ${hit.position.y.toFixed(3)}, ${hit.position.z.toFixed(3)}`
      : "—";

    if (!store || !hit || !activeStroke) return;

    const inputData = {
      pressure,
      tiltX: Number(sample.tiltX) || 0,
      tiltY: Number(sample.tiltY) || 0,
      timestamp: Number(sample.timeStamp),
    };
    const rawPoint = referenceType === REFERENCE_TYPES.PLANE
      ? { u: hit.u, v: hit.v, ...inputData }
      : {
          position: pointValue(hit.position),
          normal: pointValue(hit.normal),
          ...inputData,
        };
    penRawHistory.push(structuredClone(rawPoint));
    if (penRawHistory.length > 12) penRawHistory.shift();
    const point = applyDirectionConstraint(rawPoint);
    appendStrokePoint(activeStroke, point);
    trackProjectionError(pointValue(hit.position), sample);
    updatePointCount();
  }

  function samplesFrom(event) {
    if (event.type !== "pointermove" || typeof event.getCoalescedEvents !== "function") {
      return [event];
    }
    const samples = event.getCoalescedEvents();
    return samples.length ? samples : [event];
  }

  function selectGuideSurface(event) {
    const hit = hitTest(event);
    const pressure = Number(event.pressure) || 0;
    if (debug.pointerType) debug.pointerType.textContent = "pen";
    if (debug.hit) debug.hit.textContent = hit ? "yes" : "no";
    if (debug.pressure) debug.pressure.textContent = pressure.toFixed(3);
    if (debug.xyz) debug.xyz.textContent = hit
      ? `${hit.position.x.toFixed(3)}, ${hit.position.y.toFixed(3)}, ${hit.position.z.toFixed(3)}`
      : "—";
    if (hit) createFaceGuideFromHit(hit, pendingGuideSourceType);
  }

  function onTouchPointerDown(event) {
    const penOwnsGesture = activePenId !== null || guideDraft !== null;
    if (penOwnsGesture) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressedTouchIds.add(event.pointerId);
      try {
        modelViewer.setPointerCapture(event.pointerId);
      } catch {
        // Suppression still works through capture-phase listeners.
      }
      if (activePenId !== null) beginDirectionConstraint(event);
      return;
    }

    if (activeDrawingSupport.type !== REFERENCE_TYPES.PLANE) return;
    const now = performance.now();
    const suppressNavigation = Boolean(
      lastGuideTap
      && now - lastGuideTap.time <= 360
      && Math.hypot(
        event.clientX - lastGuideTap.clientX,
        event.clientY - lastGuideTap.clientY,
      ) <= 36
    );
    touchTapCandidates.set(event.pointerId, {
      clientX: event.clientX,
      clientY: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      startTime: now,
      moved: false,
      suppressNavigation,
    });
    if (suppressNavigation) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function onTouchPointerMove(event) {
    if (suppressedTouchIds.has(event.pointerId)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (
        event.pointerId === directionConstraint.touchId
        && !directionConstraint.active
        && Math.hypot(
          event.clientX - directionConstraint.startX,
          event.clientY - directionConstraint.startY,
        ) > 12
      ) {
        clearConstraintTimer();
      }
      return;
    }
    const candidate = touchTapCandidates.get(event.pointerId);
    if (!candidate) return;
    candidate.clientX = event.clientX;
    candidate.clientY = event.clientY;
    if (Math.hypot(event.clientX - candidate.startX, event.clientY - candidate.startY) > 12) {
      candidate.moved = true;
    }
    if (candidate.suppressNavigation) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function onTouchPointerEnd(event) {
    if (suppressedTouchIds.has(event.pointerId)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressedTouchIds.delete(event.pointerId);
      if (event.pointerId === directionConstraint.touchId) {
        releaseDirectionConstraint();
      }
      return;
    }

    const candidate = touchTapCandidates.get(event.pointerId);
    touchTapCandidates.delete(event.pointerId);
    if (!candidate) return;
    candidate.clientX = event.clientX;
    candidate.clientY = event.clientY;
    const isTap = event.type === "pointerup"
      && !candidate.moved
      && performance.now() - candidate.startTime <= 300;
    if (candidate.suppressNavigation) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    if (isTap) registerGuideTap(candidate);
  }

  function beginPenStroke(event) {
    if (activePenId !== null) return;
    penRawHistory.length = 0;
    releaseDirectionConstraint();
    activePenId = event.pointerId;
    activeStroke = createActiveStroke();
    if (debug.penActive) debug.penActive.textContent = "yes";
    lastStrokePointCount = 0;
    updatePointCount();

    resumeAutoRotate = modelViewer.hasAttribute("auto-rotate");
    modelViewer.removeAttribute("auto-rotate");
    try {
      modelViewer.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is helpful but not required on every browser.
    }

    inspectPenSample(event, { store: true });
    requestRender();
  }

  function finishPenStroke(event) {
    if (event.pointerId !== activePenId) return;
    if (event.type === "pointerup") inspectPenSample(event, { store: true });

    if (activeStroke?.points.length) {
      strokes.push(activeStroke);
      lastStrokePointCount = activeStroke.points.length;
    } else {
      if (activeStroke) disposeStroke(activeStroke);
      lastStrokePointCount = 0;
    }

    activeStroke = null;
    activePenId = null;
    penRawHistory.length = 0;
    releaseDirectionConstraint({
      keepTouch: directionConstraint.touchId !== null,
    });
    if (resumeAutoRotate) modelViewer.setAttribute("auto-rotate", "");
    resumeAutoRotate = false;
    if (debug.penActive) debug.penActive.textContent = "no";
    updatePointCount();
    updateActionState();
    markOcclusionDirty({ immediate: true });
    requestRender();
  }

  function onPointerDown(event) {
    if (debug.pointerType) debug.pointerType.textContent = event.pointerType || "unknown";
    if (guideSelectionPending && activePenId === null && guideSelectionPenId === null
      && ['mouse', 'touch', 'pen'].includes(event.pointerType) && event.button === 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
      guideSelectionPenId = event.pointerId;
      try {
        modelViewer.setPointerCapture(event.pointerId);
      } catch {
        // The selection still works when pointer capture is unavailable.
      }
      if (["draw", "screen"].includes(pendingGuideSourceType)) {
        beginDrawGuideDraft(event);
      } else {
        selectGuideSurface(event);
      }
      return;
    }
    if (guideSelectionPenId !== null) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (event.pointerType === "touch") {
      onTouchPointerDown(event);
      return;
    }
    if (event.pointerType !== "pen" || !penEnabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    beginPenStroke(event);
  }

  function onPointerMove(event) {
    if (debug.pointerType) debug.pointerType.textContent = event.pointerType || "unknown";
    if (event.pointerId === guideSelectionPenId) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (guideDraft) {
        for (const sample of samplesFrom(event)) appendGuideDraftSample(sample);
      }
      return;
    }
    if (event.pointerType === "touch") {
      onTouchPointerMove(event);
      return;
    }
    if (event.pointerType !== "pen" || !penEnabled) return;
    const isDrawing = event.pointerId === activePenId;
    if (isDrawing) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    for (const sample of samplesFrom(event)) {
      inspectPenSample(sample, { store: isDrawing });
    }
    if (isDrawing) requestRender();
  }

  function onPointerEnd(event) {
    if (event.pointerId === guideSelectionPenId) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (guideDraft) {
        if (event.type === "pointercancel") {
          clearGuideDraft();
          showGuideMessage("Start on model · Draw one line");
        } else {
          finishDrawGuideDraft(event);
        }
      }
      guideSelectionPenId = null;
      return;
    }
    if (event.pointerType === "touch") {
      onTouchPointerEnd(event);
      return;
    }
    if (event.pointerType !== "pen" || event.pointerId !== activePenId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finishPenStroke(event);
  }

  undoButton?.addEventListener("click", () => {
    const stroke = strokes.pop();
    if (stroke) disposeStroke(stroke);
    if (!strokes.some((candidate) => candidate.referenceType === REFERENCE_TYPES.SURFACE)) {
      clearOcclusionTimers();
      occlusionDirty = false;
    }
    lastStrokePointCount = strokes.at(-1)?.points.length ?? 0;
    updatePointCount();
    updateActionState();
    requestRender();
  });

  clearButton?.addEventListener("click", () => {
    for (const stroke of strokes) disposeStroke(stroke);
    strokes.length = 0;
    clearOcclusionTimers();
    occlusionDirty = false;
    if (activeStroke) disposeStroke(activeStroke);
    activeStroke = null;
    activePenId = null;
    penRawHistory.length = 0;
    clearGuideDraft();
    releaseDirectionConstraint({
      keepTouch: directionConstraint.touchId !== null,
    });
    if (resumeAutoRotate) modelViewer.setAttribute("auto-rotate", "");
    resumeAutoRotate = false;
    lastStrokePointCount = 0;
    if (debug.penActive) debug.penActive.textContent = "no";
    if (debug.hit) debug.hit.textContent = "no";
    if (debug.xyz) debug.xyz.textContent = "—";
    updatePointCount();
    updateActionState();
    requestRender();
  });

  modelSupportButton?.addEventListener("click", () => {
    setActiveDrawingSupport(
      REFERENCE_TYPES.SURFACE,
      primaryModelSurfaceId,
    );
  });

  guideSupportButton?.addEventListener("click", () => {
    if (!activeTracePlaneId) {
      toggleGuideCreationMenu();
      return;
    }
    const plane = references.getTracePlane(activeTracePlaneId);
    if (plane && !plane.visible) {
      references.updateTracePlane(activeTracePlaneId, { visible: true });
    }
    setActiveDrawingSupport(REFERENCE_TYPES.PLANE, activeTracePlaneId);
  });

  newGuideButton?.addEventListener("click", toggleGuideCreationMenu);
  planeControls.querySelectorAll("[data-guide-source]").forEach(button => button.addEventListener("click", () => beginGuideSelection(button.dataset.guideSource)));
  offsetSlider?.addEventListener("input", () => {
    setActiveGuideOffset(offsetSlider.value);
  });

  modelViewer.addEventListener("pointerdown", onPointerDown, { capture: true });
  modelViewer.addEventListener("pointermove", onPointerMove, { capture: true });
  modelViewer.addEventListener("pointerup", onPointerEnd, { capture: true });
  modelViewer.addEventListener("pointercancel", onPointerEnd, { capture: true });
  modelViewer.addEventListener("lostpointercapture", onPointerEnd, { capture: true });
  function refreshGuideEdgeOn() {
    if (guideSelectionPending || activeDrawingSupport.type !== REFERENCE_TYPES.PLANE || !syncCamera()) return;
    const plane = references.getTracePlane(activeDrawingSupport.id);
    if (!plane || !plane.visible) return;
    const origin = new THREE.Vector3(plane.origin.x, plane.origin.y, plane.origin.z)
      .applyMatrix4(targetRoot.matrixWorld).project(camera);
    if (!Number.isFinite(origin.x) || !Number.isFinite(origin.y)) return;
    raycaster.setFromCamera(new THREE.Vector2(origin.x, origin.y), camera);
    inverseTargetMatrix.copy(targetRoot.matrixWorld).invert();
    rayInModelSpace.copy(raycaster.ray).applyMatrix4(inverseTargetMatrix);
    const normal = new THREE.Vector3(plane.normal.x, plane.normal.y, plane.normal.z).normalize();
    const edgeOn = Math.abs(rayInModelSpace.direction.dot(normal)) < GUIDE_EDGE_ON_SIN;
    if (edgeOn && planeControls.dataset.guideState !== "edge-on") {
      planeControls.dataset.guideState = "edge-on";
      showGuideMessage("Xoay camera \u0111\u1ec3 v\u1ebd l\u00ean Guide");
    } else if (!edgeOn && planeControls.dataset.guideState === "edge-on") {
      planeControls.dataset.guideState = "ready";
      guideInstruction.hidden = true;
      syncGuideControls();
    }
  }

  modelViewer.addEventListener("camera-change", () => {
    refreshGuideEdgeOn();
    if (hasVisibleOverlayContent()) {
      markOcclusionDirty();
      requestRender();
    }
  });
  modelViewer.addEventListener("load", () => {
    updateSurfaceOffset();
    resizeRenderer();
    requestAnimationFrame(() => {
      validateCameraSync();
      addLocalTestStroke();
      addLocalGuideTest();
      addLocalSprint07Checks();
    });
  });
  window.addEventListener('viewer-canonical-bounds', updateSurfaceOffset);

  const resizeObserver = new ResizeObserver(resizeRenderer);
  resizeObserver.observe(viewerShell);
  window.addEventListener("resize", resizeRenderer);
  window.addEventListener("viewer-quality-change", () => {
    resizeRenderer();
    markOcclusionDirty({ immediate: true });
  });
  window.addEventListener("viewer-view-mode-change", () => {
    markOcclusionDirty();
  });
  document.addEventListener("fullscreenchange", resizeRenderer);
  updateDrawingSupportUI();
  resizeRenderer();

  const spatialInspection = Object.freeze({
    getStrokes: () => structuredClone(strokes),
    getTracePlanes: () => structuredClone(references.listTracePlanes()),
    getGuideAnchorV,
    getActiveDrawingSupport: () => structuredClone(activeDrawingSupport),
    getGuideCreationState: () => ({
      mode: pendingGuideSourceType,
      pending: guideSelectionPending,
      draftPointCount: guideDraft?.points.length ?? 0,
    }),
    getConstraintState: () => ({
      active: directionConstraint.active,
      axis: directionConstraint.axis,
      touchId: directionConstraint.touchId,
    }),
    getRendererState: () => ({
      lastProjectionError,
      maximumProjectionError,
      modelDiagonal,
      surfaceOffset,
      strokeCount: strokes.length,
      renderObjectCount: strokeRenderStates.size,
      primarySurfaceReferenceId: primaryModelSurfaceId,
      renderingEnabled: sketchRenderingEnabled,
      visibilityMode: strokeVisibilityMode,
      sharesModelDepthBuffer: false,
      material: {
        depthTest: strokeMaterial.depthTest,
        depthWrite: strokeMaterial.depthWrite,
        transparent: strokeMaterial.transparent,
        opacity: strokeMaterial.opacity,
        polygonOffset: strokeMaterial.polygonOffset,
      },
      renderMetrics: {
        ...renderMetrics,
        averageMs: renderMetrics.frames ? renderMetrics.totalMs / renderMetrics.frames : 0,
        averageCalls: renderMetrics.frames ? renderMetrics.calls / renderMetrics.frames : 0,
        memory: { ...renderer.info.memory },
      },
      occlusion: {
        ...occlusionMetrics,
        dirty: occlusionDirty,
        averageMs: occlusionMetrics.updates
          ? occlusionMetrics.totalMs / occlusionMetrics.updates
          : 0,
      },
      quality: getViewerQualityState(),
    }),
    setRenderingEnabled: setSketchRenderingEnabled,
    setVisibilityMode: setStrokeVisibilityMode,
    forceOcclusionUpdate: () => {
      clearOcclusionTimers();
      occlusionDirty = true;
      return recomputeStrokeOcclusion({ force: true, settled: true });
    },
    resetPerformanceMetrics,
    addBenchmarkStrokes: addBenchmarkSurfaceStrokes,
    clearStrokes: () => clearButton?.click(),
  });

  // Keep the previous inspection name for compatibility with Sprint 01B tests.
  Object.defineProperty(window, "__sketchSprint01B", {
    configurable: true,
    value: spatialInspection,
  });
  Object.defineProperty(window, "__sketchSpatialModel", {
    configurable: true,
    value: spatialInspection,
  });
}
