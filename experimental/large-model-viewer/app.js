import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const canvas = document.querySelector("#canvas");
const loadingPanel = document.querySelector("#loadingPanel");
const loadingTitle = document.querySelector("#loadingTitle");
const loadingDetail = document.querySelector("#loadingDetail");
const errorPanel = document.querySelector("#errorPanel");
const errorMessage = document.querySelector("#errorMessage");
const qualitySelect = document.querySelector("#qualitySelect");
const resetButton = document.querySelector("#resetButton");
const baselineLink = document.querySelector("#baselineLink");
const partitionedLink = document.querySelector("#partitionedLink");
const instancedLink = document.querySelector("#instancedLink");
const noEdgesLink = document.querySelector("#noEdgesLink");
const reducedEdgesLink = document.querySelector("#reducedEdgesLink");
const consolidatedLink = document.querySelector("#consolidatedLink");
const productionLink = document.querySelector("#productionLink");
const partitionButtons = [...document.querySelectorAll("[data-partition]")];
const hitReadout = document.querySelector("#hitReadout");

const metrics = Object.fromEntries([
  "Variant",
  "Profile",
  "Visible",
  "Calls",
  "Triangles",
  "Geometries",
  "Textures",
  "Load",
  "FirstFrame",
  "Fps",
  "Bounds",
].map((name) => [name, document.querySelector(`#metric${name}`)]));

const params = new URLSearchParams(location.search);
const variants = new Set(["baseline", "instanced", "full-edges", "no-edges", "reduced-edges", "consolidated", "production"]);
const variant = variants.has(params.get("variant")) ? params.get("variant") : "instanced";
const auditEnabled = params.get("audit") === "1";
const requestedQuality = ["auto", "high", "balanced", "mobile"].includes(params.get("quality"))
  ? params.get("quality")
  : "auto";
const labels = ["A", "B", "C", "D", "E"];
const visiblePartitions = new Set(labels);
const startedAt = performance.now();
let loadCompletedAt = null;
let firstFrameAt = null;
let lastHit = null;
let allBounds = new THREE.Box3();
let resetCameraState = null;
let renderableObjects = [];
let activeRaycastObjects = [];
let originalInstancedObjects = [];
let partitionCloneObjects = [];
let regularPartitionObjects = [];
let instancedObjectCount = 0;
let visibleInstanceCount = 0;
let materialCount = 0;
let animationHandle = 0;
let settleFrames = 0;
let interacting = false;
let frameWindowStart = performance.now();
let frameWindowCount = 0;
let auditOverlayEnabled = true;
const cloneSources = new WeakMap();
const auditCounters = {
  frames: 0,
  overlayUpdates: 0,
  raycasts: 0,
  raycastMs: 0,
  frameSamples: [],
};

const profileDefinitions = {
  high: { pixelRatio: 2, antialias: true },
  balanced: { pixelRatio: 1.5, antialias: true },
  mobile: { pixelRatio: 1, antialias: false },
};

function autoProfile() {
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
    || matchMedia("(pointer: coarse)").matches;
  return mobile || devicePixelRatio >= 2.5 ? "mobile" : "balanced";
}

let activeProfile = requestedQuality === "auto" ? autoProfile() : requestedQuality;
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: profileDefinitions[activeProfile].antialias,
  powerPreference: "high-performance",
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.25;
renderer.shadowMap.enabled = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe7e7e5);
scene.add(new THREE.HemisphereLight(0xffffff, 0x6e7472, 2.1));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
keyLight.position.set(1, 2.5, 1.4);
scene.add(keyLight);

const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10000);
camera.up.set(0, 1, 0);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.78;
controls.panSpeed = 0.78;
controls.screenSpacePanning = true;
controls.zoomToCursor = true;
controls.touches.ONE = THREE.TOUCH.ROTATE;
controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const temporaryMatrix = new THREE.Matrix4();
const worldMatrix = new THREE.Matrix4();
const temporaryBox = new THREE.Box3();
const temporaryVector = new THREE.Vector3();
const partitionBounds = new Map(labels.map((label) => [label, new THREE.Box3()]));
const partitionItemCounts = new Map(labels.map((label) => [label, 0]));

function formatNumber(value) {
  return Number(value || 0).toLocaleString("en-US");
}

function applyQuality() {
  activeProfile = qualitySelect.value === "auto" ? autoProfile() : qualitySelect.value;
  const profile = profileDefinitions[activeProfile];
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, profile.pixelRatio));
  resize();
  metrics.Profile.textContent = `${qualitySelect.value} → ${activeProfile}`;
}

function resize() {
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  invalidate(2);
}

function updateMetrics() {
  if (auditEnabled && !auditOverlayEnabled) return;
  if (auditEnabled) auditCounters.overlayUpdates += 1;
  const info = renderer.info;
  metrics.Variant.textContent = variant;
  metrics.Calls.textContent = formatNumber(info.render.calls);
  metrics.Triangles.textContent = formatNumber(info.render.triangles);
  metrics.Geometries.textContent = formatNumber(info.memory.geometries);
  metrics.Textures.textContent = formatNumber(info.memory.textures);
  metrics.Load.textContent = loadCompletedAt === null ? "—" : `${Math.round(loadCompletedAt - startedAt)} ms`;
  metrics.FirstFrame.textContent = firstFrameAt === null ? "—" : `${Math.round(firstFrameAt - startedAt)} ms`;
  metrics.Visible.textContent = variant === "baseline"
    ? `${formatNumber(renderableObjects.length)} render objects`
    : `${visiblePartitions.size}/5 blocks · ${formatNumber(visibleInstanceCount)} instances`;
}

function renderImmediately() {
  const auditStart = auditEnabled ? performance.now() : 0;
  controls.update();
  const renderStart = auditEnabled ? performance.now() : 0;
  renderer.render(scene, camera);
  const overlayStart = auditEnabled ? performance.now() : 0;
  if (firstFrameAt === null && loadCompletedAt !== null) firstFrameAt = performance.now();
  updateMetrics();
  if (auditEnabled) recordAuditFrame(auditStart, renderStart, overlayStart);
}

function renderFrame(timestamp) {
  const auditStart = auditEnabled ? performance.now() : 0;
  animationHandle = 0;
  const controlsChanged = controls.update();
  const renderStart = auditEnabled ? performance.now() : 0;
  renderer.render(scene, camera);
  const overlayStart = auditEnabled ? performance.now() : 0;
  if (firstFrameAt === null && loadCompletedAt !== null) firstFrameAt = performance.now();
  updateMetrics();
  if (auditEnabled) recordAuditFrame(auditStart, renderStart, overlayStart);

  frameWindowCount += 1;
  const elapsed = timestamp - frameWindowStart;
  if (elapsed >= 750) {
    metrics.Fps.textContent = `${Math.round(frameWindowCount * 1000 / elapsed)} (interaction only)`;
    frameWindowStart = timestamp;
    frameWindowCount = 0;
  }

  if (settleFrames > 0) settleFrames -= 1;
  if (interacting || controlsChanged || settleFrames > 0) {
    animationHandle = requestAnimationFrame(renderFrame);
  }
}

function recordAuditFrame(frameStart, renderStart, overlayStart) {
  const end = performance.now();
  auditCounters.frames += 1;
  auditCounters.frameSamples.push({
    at: end,
    controlsMs: renderStart - frameStart,
    renderMs: overlayStart - renderStart,
    overlayMs: end - overlayStart,
    totalMs: end - frameStart,
  });
  if (auditCounters.frameSamples.length > 1200) auditCounters.frameSamples.shift();
}

function invalidate(frames = 1) {
  settleFrames = Math.max(settleFrames, frames);
  if (!animationHandle) animationHandle = requestAnimationFrame(renderFrame);
}

function fitCamera(bounds, save = false) {
  if (bounds.isEmpty()) return;
  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  const radius = Math.max(sphere.radius, 0.001);
  const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov * 0.5)) * 1.08;
  const direction = new THREE.Vector3(1, 0.72, 1).normalize();
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(direction, distance);
  camera.near = Math.max(radius / 10000, 0.0001);
  camera.far = Math.max(distance + radius * 20, radius * 100, 10);
  controls.minDistance = radius * 0.01;
  controls.maxDistance = radius * 30;
  camera.updateProjectionMatrix();
  controls.update();
  if (save) {
    controls.saveState();
    resetCameraState = {
      position: camera.position.clone(),
      target: controls.target.clone(),
      near: camera.near,
      far: camera.far,
    };
  }
  invalidate(3);
}

function geometryWorldBox(object, target = new THREE.Box3()) {
  object.geometry.computeBoundingBox();
  if (!object.geometry.boundingBox) return target.makeEmpty();
  return target.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld);
}

function reliableSceneBounds(root, target = new THREE.Box3()) {
  target.makeEmpty();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    // Camera framing and offline validation intentionally use rendered surface
    // geometry. SketchUp polyline guides may sit kilometres from the building.
    if (!object.isMesh || !object.geometry) return;
    object.geometry.computeBoundingBox();
    const geometryBounds = object.geometry.boundingBox;
    if (!geometryBounds) return;
    if (!object.isInstancedMesh) {
      target.union(temporaryBox.copy(geometryBounds).applyMatrix4(object.matrixWorld));
      return;
    }
    for (let index = 0; index < object.count; index += 1) {
      object.getMatrixAt(index, temporaryMatrix);
      worldMatrix.multiplyMatrices(object.matrixWorld, temporaryMatrix);
      target.union(temporaryBox.copy(geometryBounds).applyMatrix4(worldMatrix));
    }
  });
  return target;
}

function reliableRenderedBounds(root, target = new THREE.Box3()) {
  target.makeEmpty();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    if ((!object.isMesh && !object.isLine && !object.isPoints) || !object.geometry) return;
    object.geometry.computeBoundingBox();
    const geometryBounds = object.geometry.boundingBox;
    if (!geometryBounds) return;
    if (!object.isInstancedMesh) {
      target.union(temporaryBox.copy(geometryBounds).applyMatrix4(object.matrixWorld));
      return;
    }
    for (let index = 0; index < object.count; index += 1) {
      object.getMatrixAt(index, temporaryMatrix);
      worldMatrix.multiplyMatrices(object.matrixWorld, temporaryMatrix);
      target.union(temporaryBox.copy(geometryBounds).applyMatrix4(worldMatrix));
    }
  });
  return target;
}

function familyKey(mesh) {
  const parent = mesh.parent;
  if (!parent || parent.isScene) return mesh.uuid;
  const siblings = parent.children.filter((child) => child.isInstancedMesh && child.count === mesh.count);
  if (siblings.length < 2) return mesh.uuid;
  const sampleIndices = [...new Set([0, Math.floor(mesh.count / 2), mesh.count - 1])];
  const signature = sampleIndices.map((index) => {
    mesh.getMatrixAt(index, temporaryMatrix);
    return temporaryMatrix.elements.map((value) => value.toFixed(6)).join(",");
  }).join("|");
  return `${parent.uuid}:${mesh.count}:${signature}`;
}

function namedPartition(object) {
  for (let current = object; current; current = current.parent) {
    const match = String(current.name || "").match(/(?:block|tower|toa|tòa|khoi|khối)[\s._-]*([a-e1-5])\b/i);
    if (!match) continue;
    const value = match[1].toUpperCase();
    return labels[Number.isFinite(Number(value)) ? Number(value) - 1 : value.charCodeAt(0) - 65] ?? null;
  }
  return null;
}

function nearestCenterIndex(value, centers) {
  let bestIndex = 0;
  let bestDistance = Infinity;
  for (let index = 0; index < centers.length; index += 1) {
    const distance = Math.abs(value - centers[index]);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }
  return bestIndex;
}

function clusterValues(values, count = 5) {
  const sorted = [...values].sort((a, b) => a - b);
  let centers = Array.from({ length: count }, (_, index) => (
    sorted[Math.min(sorted.length - 1, Math.floor((index + 0.5) * sorted.length / count))]
  ));
  for (let iteration = 0; iteration < 16; iteration += 1) {
    const sums = Array(count).fill(0);
    const totals = Array(count).fill(0);
    for (const value of values) {
      const index = nearestCenterIndex(value, centers);
      sums[index] += value;
      totals[index] += 1;
    }
    centers = centers.map((center, index) => totals[index] ? sums[index] / totals[index] : center);
  }
  return centers
    .map((value, originalIndex) => ({ value, originalIndex }))
    .sort((a, b) => a.value - b.value)
    .map((item) => item.value);
}

function prepareInstancedPartitions(root) {
  root.updateMatrixWorld(true);
  const familyMap = new Map();
  const regularMeshes = [];
  root.traverse((object) => {
    if (!object.isMesh) return;
    if (!object.isInstancedMesh) {
      regularMeshes.push(object);
      return;
    }
    const key = familyKey(object);
    const family = familyMap.get(key) ?? { sources: [], count: object.count, positions: null, clusters: null };
    family.sources.push(object);
    familyMap.set(key, family);
  });
  const families = [...familyMap.values()];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const samplePositions = [];
  for (const family of families) {
    const representative = family.sources[0];
    family.positions = new Float64Array(family.count * 3);
    family.named = namedPartition(representative);
    for (let index = 0; index < family.count; index += 1) {
      representative.getMatrixAt(index, temporaryMatrix);
      worldMatrix.multiplyMatrices(representative.matrixWorld, temporaryMatrix);
      temporaryVector.setFromMatrixPosition(worldMatrix);
      const offset = index * 3;
      family.positions[offset] = temporaryVector.x;
      family.positions[offset + 1] = temporaryVector.y;
      family.positions[offset + 2] = temporaryVector.z;
      minX = Math.min(minX, temporaryVector.x);
      maxX = Math.max(maxX, temporaryVector.x);
      minZ = Math.min(minZ, temporaryVector.z);
      maxZ = Math.max(maxZ, temporaryVector.z);
      samplePositions.push(temporaryVector.clone());
    }
  }

  const regularCenters = new Map();
  for (const mesh of regularMeshes) {
    geometryWorldBox(mesh, temporaryBox);
    if (temporaryBox.isEmpty()) continue;
    const center = temporaryBox.getCenter(new THREE.Vector3());
    regularCenters.set(mesh, center);
    minX = Math.min(minX, center.x);
    maxX = Math.max(maxX, center.x);
    minZ = Math.min(minZ, center.z);
    maxZ = Math.max(maxZ, center.z);
    samplePositions.push(center);
  }

  const axis = maxX - minX >= maxZ - minZ ? "x" : "z";
  const namedPoints = families.reduce((sum, family) => sum + (family.named ? family.count : 0), 0);
  const useNames = namedPoints >= samplePositions.length * 0.8
    && new Set(families.map((family) => family.named).filter(Boolean)).size >= 3;
  const centers = useNames ? null : clusterValues(samplePositions.map((position) => position[axis]));

  function labelFor(position, named = null) {
    if (useNames && named) return named;
    return labels[nearestCenterIndex(position[axis], centers)];
  }

  const partitionObjects = new Map(labels.map((label) => [label, []]));
  let sourceInstances = 0;
  for (const family of families) {
    const indices = new Map(labels.map((label) => [label, []]));
    for (let index = 0; index < family.count; index += 1) {
      const offset = index * 3;
      temporaryVector.set(
        family.positions[offset],
        family.positions[offset + 1],
        family.positions[offset + 2],
      );
      indices.get(labelFor(temporaryVector, family.named)).push(index);
    }
    for (const label of labels) {
      partitionItemCounts.set(label, partitionItemCounts.get(label) + indices.get(label).length);
    }
    sourceInstances += family.count;

    for (const source of family.sources) {
      source.visible = false;
      for (const label of labels) {
        const sourceIndices = indices.get(label);
        if (!sourceIndices.length) continue;
        const clone = new THREE.InstancedMesh(source.geometry, source.material, sourceIndices.length);
        clone.name = `${source.name || "Instanced group"} · Block ${label}`;
        clone.userData.partition = label;
        clone.userData.groupName = source.parent?.name || source.name || "instanced-group";
        clone.userData.originalInstanceIds = Uint32Array.from(sourceIndices);
        if (auditEnabled) cloneSources.set(clone, source);
        clone.renderOrder = source.renderOrder;
        clone.frustumCulled = true;
        clone.matrixAutoUpdate = false;
        clone.matrix.identity();
        for (let outputIndex = 0; outputIndex < sourceIndices.length; outputIndex += 1) {
          source.getMatrixAt(sourceIndices[outputIndex], temporaryMatrix);
          worldMatrix.multiplyMatrices(source.matrixWorld, temporaryMatrix);
          clone.setMatrixAt(outputIndex, worldMatrix);
        }
        clone.instanceMatrix.needsUpdate = true;
        clone.computeBoundingBox();
        clone.computeBoundingSphere();
        partitionObjects.get(label).push(clone);
      }
    }
  }

  for (const mesh of regularMeshes) {
    const center = regularCenters.get(mesh);
    if (!center) continue;
    const label = labelFor(center, namedPartition(mesh));
    mesh.userData.partition = label;
    partitionObjects.get(label).push(mesh);
    partitionItemCounts.set(label, partitionItemCounts.get(label) + 1);
  }

  for (const label of labels) {
    const bounds = partitionBounds.get(label).makeEmpty();
    for (const object of partitionObjects.get(label)) {
      if (object.isInstancedMesh && object.boundingBox) {
        bounds.union(object.boundingBox.clone().applyMatrix4(object.matrixWorld));
      } else {
        bounds.union(geometryWorldBox(object, new THREE.Box3()));
      }
    }
  }

  return {
    axis,
    method: useNames ? "source names" : `deterministic spatial ${axis.toUpperCase()} clustering`,
    families: families.length,
    sourceInstances,
    partitionObjects,
    originals: families.flatMap((family) => family.sources),
    clones: [...partitionObjects.values()].flat().filter((object) => object.isInstancedMesh),
    regulars: regularMeshes,
    renderObjects: [...partitionObjects.values()].flat(),
  };
}

function updatePartitionVisibility({ refit = false } = {}) {
  const showingAll = visiblePartitions.size === labels.length;
  visibleInstanceCount = [...visiblePartitions].reduce(
    (sum, label) => sum + partitionItemCounts.get(label),
    0,
  );
  for (const object of originalInstancedObjects) object.visible = showingAll;
  for (const object of partitionCloneObjects) {
    const shouldRender = !showingAll && visiblePartitions.has(object.userData.partition);
    object.visible = shouldRender;
    if (shouldRender && object.parent !== scene) scene.add(object);
    if (!shouldRender && object.parent === scene) scene.remove(object);
  }
  for (const object of regularPartitionObjects) {
    object.visible = visiblePartitions.has(object.userData.partition);
  }
  activeRaycastObjects = showingAll
    ? [...originalInstancedObjects, ...regularPartitionObjects]
    : [
      ...partitionCloneObjects.filter((object) => object.visible),
      ...regularPartitionObjects.filter((object) => object.visible),
    ];
  for (const button of partitionButtons) {
    const partition = button.dataset.partition;
    button.setAttribute("aria-pressed", String(
      partition === "all" ? visiblePartitions.size === labels.length : visiblePartitions.has(partition),
    ));
  }
  if (refit) {
    const bounds = new THREE.Box3();
    for (const label of visiblePartitions) bounds.union(partitionBounds.get(label));
    fitCamera(bounds);
  }
  invalidate(3);
}

function boundsText(bounds) {
  const size = bounds.getSize(new THREE.Vector3());
  return `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}`;
}

function pointerNDC(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
}

function hitFromEvent(event) {
  const started = auditEnabled ? performance.now() : 0;
  pointerNDC(event);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(activeRaycastObjects, false)[0] ?? null;
  if (auditEnabled) {
    auditCounters.raycasts += 1;
    auditCounters.raycastMs += performance.now() - started;
  }
  return hit;
}

function inspectHit(event, focus = false) {
  const hit = hitFromEvent(event);
  if (!hit) {
    hitReadout.textContent = "No model hit.";
    return null;
  }
  const object = hit.object;
  const localInstanceId = Number.isInteger(hit.instanceId) ? hit.instanceId : null;
  const originalInstanceId = localInstanceId === null
    ? null
    : object.userData.originalInstanceIds?.[localInstanceId] ?? localInstanceId;
  let normal = hit.face?.normal?.clone() ?? hit.normal?.clone() ?? null;
  if (normal) {
    const hitMatrix = object.matrixWorld.clone();
    if (localInstanceId !== null) {
      object.getMatrixAt(localInstanceId, temporaryMatrix);
      hitMatrix.multiply(temporaryMatrix);
    }
    normal.applyMatrix3(new THREE.Matrix3().getNormalMatrix(hitMatrix)).normalize();
  }
  lastHit = {
    group: object.userData.groupName || object.name || object.uuid,
    partition: object.userData.partition ?? null,
    instanceId: originalInstanceId,
    point: hit.point.toArray(),
    normal: normal?.toArray() ?? null,
  };
  hitReadout.textContent = [
    `Block ${lastHit.partition ?? "—"}`,
    `group ${lastHit.group}`,
    `instanceId ${lastHit.instanceId ?? "n/a"}`,
    `XYZ ${lastHit.point.map((value) => value.toFixed(3)).join(", ")}`,
    `normal ${lastHit.normal?.map((value) => value.toFixed(3)).join(", ") ?? "n/a"}`,
  ].join(" · ");
  console.info("Prototype hit", lastHit);
  if (focus) {
    controls.target.copy(hit.point);
    controls.update();
    invalidate(20);
  }
  return lastHit;
}

let pointerStart = null;
let lastTap = null;
canvas.addEventListener("pointerdown", (event) => {
  pointerStart = { x: event.clientX, y: event.clientY, time: performance.now() };
});
canvas.addEventListener("pointerup", (event) => {
  if (!pointerStart) return;
  const now = performance.now();
  const distance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  const isTap = now - pointerStart.time < 350 && distance < 9;
  pointerStart = null;
  if (!isTap) return;
  const doubleTap = lastTap
    && now - lastTap.time < 360
    && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 26;
  inspectHit(event, Boolean(doubleTap));
  lastTap = doubleTap ? null : { x: event.clientX, y: event.clientY, time: now };
});
canvas.addEventListener("dblclick", (event) => {
  event.preventDefault();
  inspectHit(event, true);
});

controls.addEventListener("start", () => {
  interacting = true;
  frameWindowStart = performance.now();
  frameWindowCount = 0;
  invalidate(2);
});
controls.addEventListener("change", () => invalidate(2));
controls.addEventListener("end", () => {
  interacting = false;
  settleFrames = Math.max(settleFrames, 30);
  invalidate(30);
});

partitionButtons.forEach((button) => button.addEventListener("click", () => {
  if (variant === "baseline") return;
  const partition = button.dataset.partition;
  if (partition === "all") {
    visiblePartitions.clear();
    labels.forEach((label) => visiblePartitions.add(label));
  } else if (visiblePartitions.size === labels.length) {
    visiblePartitions.clear();
    visiblePartitions.add(partition);
  } else if (visiblePartitions.has(partition)) {
    visiblePartitions.delete(partition);
    if (!visiblePartitions.size) labels.forEach((label) => visiblePartitions.add(label));
  } else {
    visiblePartitions.add(partition);
  }
  updatePartitionVisibility({ refit: visiblePartitions.size < labels.length });
}));

qualitySelect.value = requestedQuality;
qualitySelect.addEventListener("change", () => {
  // WebGL antialiasing is fixed when the context is created. Reload only this
  // isolated prototype when the profile changes so Mobile truly disables AA.
  const nextURL = new URL(location.href);
  nextURL.searchParams.set("quality", qualitySelect.value);
  location.assign(nextURL);
});
resetButton.addEventListener("click", () => {
  if (!resetCameraState) return;
  camera.position.copy(resetCameraState.position);
  camera.near = resetCameraState.near;
  camera.far = resetCameraState.far;
  camera.updateProjectionMatrix();
  controls.target.copy(resetCameraState.target);
  controls.update();
  invalidate(4);
});
window.addEventListener("resize", resize);

function auditSceneStats() {
  const geometries = new Set();
  const meshGeometries = new Set();
  const lineGeometries = new Set();
  const materials = new Set();
  const counts = {
    objects: 0,
    visibleObjects: 0,
    meshes: 0,
    visibleMeshes: 0,
    instancedMeshes: 0,
    visibleInstancedMeshes: 0,
    geometryReferences: 0,
    partitionClones: 0,
    originalInstancedMeshes: originalInstancedObjects.length,
    regularPartitionMeshes: regularPartitionObjects.length,
    lineObjects: 0,
    visibleLineObjects: 0,
  };
  scene.traverse((object) => {
    counts.objects += 1;
    if (object.visible) counts.visibleObjects += 1;
    if (object.geometry) geometries.add(object.geometry.uuid);
    if (object.isLine) {
      counts.lineObjects += 1;
      if (object.visible) counts.visibleLineObjects += 1;
      if (object.geometry) lineGeometries.add(object.geometry.uuid);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material) materials.add(material.uuid);
      }
    }
    if (!object.isMesh) return;
    counts.meshes += 1;
    if (object.visible) counts.visibleMeshes += 1;
    if (object.isInstancedMesh) {
      counts.instancedMeshes += 1;
      if (object.visible) counts.visibleInstancedMeshes += 1;
    }
    if (object.userData.partition && object.isInstancedMesh) counts.partitionClones += 1;
    if (object.geometry) {
      counts.geometryReferences += 1;
      meshGeometries.add(object.geometry.uuid);
    }
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material) materials.add(material.uuid);
    }
  });
  return {
    ...counts,
    uniqueBufferGeometries: geometries.size,
    uniqueMeshGeometries: meshGeometries.size,
    uniqueLineGeometries: lineGeometries.size,
    uniqueMaterials: materials.size,
    rendererGeometries: renderer.info.memory.geometries,
    rendererTextures: renderer.info.memory.textures,
    rendererPrograms: renderer.info.programs?.length ?? null,
    activeRaycastObjects: activeRaycastObjects.length,
  };
}

function average(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function auditMeasureCosts(iterations = 5) {
  const count = Math.max(1, Math.min(20, Number(iterations) || 5));
  const traversal = [];
  const matrix = [];
  const frustum = [];
  let traversedObjects = 0;
  let frustumTests = 0;
  const projection = new THREE.Matrix4();
  const frustumObject = new THREE.Frustum();
  projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustumObject.setFromProjectionMatrix(projection);
  for (let iteration = 0; iteration < count; iteration += 1) {
    let started = performance.now();
    let objects = 0;
    scene.traverse(() => { objects += 1; });
    traversal.push(performance.now() - started);
    traversedObjects = objects;

    started = performance.now();
    scene.updateMatrixWorld(true);
    matrix.push(performance.now() - started);

    started = performance.now();
    let tests = 0;
    scene.traverseVisible((object) => {
      if (!object.isMesh || object.frustumCulled === false) return;
      frustumObject.intersectsObject(object);
      tests += 1;
    });
    frustum.push(performance.now() - started);
    frustumTests = tests;
  }
  return {
    iterations: count,
    traversedObjects,
    frustumTests,
    traversalMsAverage: average(traversal),
    updateMatrixWorldMsAverage: average(matrix),
    frustumMsAverage: average(frustum),
    traversalMs: traversal,
    updateMatrixWorldMs: matrix,
    frustumMs: frustum,
  };
}

function auditCloneTransforms(limit = 100000) {
  let checked = 0;
  let maxElementError = 0;
  let missingSource = 0;
  const expected = new THREE.Matrix4();
  const actual = new THREE.Matrix4();
  const sourceLocal = new THREE.Matrix4();
  for (const clone of partitionCloneObjects) {
    const source = cloneSources.get(clone);
    if (!source) {
      missingSource += 1;
      continue;
    }
    for (let index = 0; index < clone.count && checked < limit; index += 1) {
      const originalIndex = clone.userData.originalInstanceIds[index];
      source.getMatrixAt(originalIndex, sourceLocal);
      expected.multiplyMatrices(source.matrixWorld, sourceLocal);
      clone.getMatrixAt(index, actual);
      for (let component = 0; component < 16; component += 1) {
        maxElementError = Math.max(
          maxElementError,
          Math.abs(expected.elements[component] - actual.elements[component]),
        );
      }
      checked += 1;
    }
    if (checked >= limit) break;
  }
  return { checked, maxElementError, missingSource };
}

function auditRaycast(x = 0, y = 0) {
  pointer.set(Number(x) || 0, Number(y) || 0);
  raycaster.setFromCamera(pointer, camera);
  const started = performance.now();
  const hits = raycaster.intersectObjects(activeRaycastObjects, false);
  const durationMs = performance.now() - started;
  auditCounters.raycasts += 1;
  auditCounters.raycastMs += durationMs;
  const first = hits[0] ?? null;
  let normal = first?.face?.normal?.clone() ?? first?.normal?.clone() ?? null;
  if (normal && first) {
    const hitMatrix = first.object.matrixWorld.clone();
    if (Number.isInteger(first.instanceId)) {
      first.object.getMatrixAt(first.instanceId, temporaryMatrix);
      hitMatrix.multiply(temporaryMatrix);
    }
    normal.applyMatrix3(new THREE.Matrix3().getNormalMatrix(hitMatrix)).normalize();
  }
  return {
    durationMs,
    hitCount: hits.length,
    firstInstanceId: first?.instanceId ?? null,
    firstObject: first?.object?.userData?.groupName || first?.object?.name || null,
    point: first?.point?.toArray() ?? null,
    normal: normal?.toArray() ?? null,
  };
}

function auditCounterSnapshot() {
  const samples = auditCounters.frameSamples;
  return {
    frames: auditCounters.frames,
    overlayUpdates: auditCounters.overlayUpdates,
    raycasts: auditCounters.raycasts,
    raycastMs: auditCounters.raycastMs,
    frameSampleCount: samples.length,
    averageFrameCpuMs: average(samples.map((sample) => sample.totalMs)),
    averageRenderSubmitMs: average(samples.map((sample) => sample.renderMs)),
    averageOverlayMs: average(samples.map((sample) => sample.overlayMs)),
    lastFrameAt: samples.at(-1)?.at ?? null,
  };
}

function installAuditAPI(metadata, partitionState) {
  if (!auditEnabled) return;
  const context = renderer.getContext();
  const debugRendererInfo = context.getExtension("WEBGL_debug_renderer_info");
  Object.defineProperty(window, "__largeModelAudit", {
    configurable: true,
    value: Object.freeze({
      getSnapshot: () => ({
        variant,
        source: metadata.source,
        canvas: {
          cssWidth: canvas.clientWidth,
          cssHeight: canvas.clientHeight,
          width: canvas.width,
          height: canvas.height,
          devicePixelRatio,
          rendererPixelRatio: renderer.getPixelRatio(),
        },
        gpu: {
          renderer: debugRendererInfo
            ? context.getParameter(debugRendererInfo.UNMASKED_RENDERER_WEBGL)
            : context.getParameter(context.RENDERER),
          vendor: debugRendererInfo
            ? context.getParameter(debugRendererInfo.UNMASKED_VENDOR_WEBGL)
            : context.getParameter(context.VENDOR),
          webgl2: renderer.capabilities.isWebGL2,
        },
        scene: auditSceneStats(),
        counters: auditCounterSnapshot(),
        memory: performance.memory ? {
          usedJSHeapSize: performance.memory.usedJSHeapSize,
          totalJSHeapSize: performance.memory.totalJSHeapSize,
          jsHeapSizeLimit: performance.memory.jsHeapSizeLimit,
        } : null,
        partitionMethod: partitionState?.method ?? null,
      }),
      resetCounters: () => {
        auditCounters.frames = 0;
        auditCounters.overlayUpdates = 0;
        auditCounters.raycasts = 0;
        auditCounters.raycastMs = 0;
        auditCounters.frameSamples.length = 0;
      },
      setOverlayEnabled: (enabled) => { auditOverlayEnabled = Boolean(enabled); },
      measureCosts: auditMeasureCosts,
      validateCloneTransforms: auditCloneTransforms,
      raycast: auditRaycast,
      invalidate: (frames = 1) => invalidate(frames),
    }),
  });
}

async function main() {
  baselineLink.classList.toggle("is-active", variant === "baseline");
  partitionedLink.classList.toggle("is-active", variant === "instanced");
  instancedLink.classList.toggle("is-active", variant === "full-edges");
  noEdgesLink.classList.toggle("is-active", variant === "no-edges");
  reducedEdgesLink.classList.toggle("is-active", variant === "reduced-edges");
  consolidatedLink.classList.toggle("is-active", variant === "consolidated");
  productionLink.classList.toggle("is-active", variant === "production");
  metrics.Variant.textContent = variant;
  applyQuality();

  const productionVariant = variant === "production";
  const [rawMetadata, gltf] = await Promise.all([
    fetch(productionVariant ? "./published/metadata.json" : "./artifact/metadata.json", { cache: "no-store" }).then((response) => {
      if (!response.ok) throw new Error(productionVariant
        ? "Published metadata is missing. Run npm run publish first."
        : "Experimental metadata is missing. Run experimental:build first.");
      return response.json();
    }),
    new GLTFLoader().loadAsync(
      productionVariant ? "./published/model.glb" : `./artifact/${variant}.glb`,
      (event) => {
        if (!event.total) return;
        loadingDetail.textContent = `${Math.round(event.loaded / event.total * 100)}%`;
      },
    ),
  ]);
  const metadata = productionVariant
    ? {
      ...rawMetadata,
      production: {
        ...rawMetadata.counts,
        bounds: rawMetadata.bounds,
        sha256: rawMetadata.output.sha256,
      },
    }
    : rawMetadata;

  loadingTitle.textContent = variant === "baseline"
    ? "Preparing non-instanced baseline…"
    : "Preparing instanced partitions…";
  scene.add(gltf.scene);
  gltf.scene.updateMatrixWorld(true);
  if (auditEnabled) {
    window.__largeModelSceneDebug = () => {
      const objects = [];
      gltf.scene.traverse((object) => {
        if (!object.geometry) return;
        object.geometry.computeBoundingBox();
        const localBox = object.geometry.boundingBox;
        if (!localBox) return;
        let worldBox;
        if (object.isInstancedMesh) {
          object.computeBoundingBox();
          worldBox = object.boundingBox.clone().applyMatrix4(object.matrixWorld);
        } else {
          worldBox = localBox.clone().applyMatrix4(object.matrixWorld);
        }
        const size = worldBox.getSize(new THREE.Vector3());
        objects.push({
          name: object.name,
          parent: object.parent?.name ?? null,
          type: object.type,
          count: object.count ?? 1,
          size: size.toArray(),
          diagonal: size.length(),
          worldMin: worldBox.min.toArray(),
          worldMax: worldBox.max.toArray(),
          maxAbsCoordinate: Math.max(...worldBox.min.toArray().map(Math.abs), ...worldBox.max.toArray().map(Math.abs)),
          matrixWorld: object.matrixWorld.elements,
          geometryBounds: {
            min: localBox.min.toArray(),
            max: localBox.max.toArray(),
          },
        });
      });
      return objects.sort((left, right) => right.maxAbsCoordinate - left.maxAbsCoordinate).slice(0, 20);
    };
  }

  let partitionState = null;
  if (variant === "instanced") {
    partitionState = prepareInstancedPartitions(gltf.scene);
    renderableObjects = partitionState.renderObjects;
    originalInstancedObjects = partitionState.originals;
    partitionCloneObjects = partitionState.clones;
    regularPartitionObjects = partitionState.regulars;
    instancedObjectCount = partitionState.sourceInstances;
    // Box3.setFromObject(..., true) does not provide reliable bounds for this
    // EXT_mesh_gpu_instancing scene. The partition bounds are built explicitly
    // from each instance matrix, so their union is the authoritative runtime
    // bound used for framing and validation.
    allBounds.makeEmpty();
    for (const bounds of partitionBounds.values()) allBounds.union(bounds);
    updatePartitionVisibility();
  } else {
    partitionButtons.forEach((button) => { button.disabled = button.dataset.partition !== "all"; });
    gltf.scene.traverse((object) => {
      if (object.isMesh) renderableObjects.push(object);
    });
    activeRaycastObjects = renderableObjects;
    reliableSceneBounds(gltf.scene, allBounds);
    visibleInstanceCount = renderableObjects.reduce(
      (sum, object) => sum + (object.isInstancedMesh ? object.count : 1),
      0,
    );
    instancedObjectCount = visibleInstanceCount;
  }

  const validationBounds = productionVariant
    ? reliableRenderedBounds(gltf.scene, new THREE.Box3())
    : allBounds;
  const expectedSize = metadata[variant].bounds.size;
  const actualSize = validationBounds.getSize(new THREE.Vector3()).toArray();
  // GLTFLoader composes Float32 instance attributes into Matrix4 values in the
  // browser. Allow a 0.2% diagonal-relative tolerance while still rejecting the
  // severe multi-scale bounds error previously observed through model-viewer.
  const tolerance = Math.max(1, Math.hypot(...expectedSize)) * 0.002;
  const boundsCorrect = actualSize.every((value, index) => Math.abs(value - expectedSize[index]) <= tolerance);
  metrics.Bounds.textContent = `${boundsText(allBounds)} · ${boundsCorrect ? "PASS" : "FAIL"}`;
  window.__largeModelBoundsDebug = {
    expectedSize,
    actualSize,
    expectedBounds: metadata[variant].bounds,
    actualMin: validationBounds.min.toArray(),
    actualMax: validationBounds.max.toArray(),
    tolerance,
  };
  if (!boundsCorrect && !productionVariant) {
    throw new Error(`Runtime bounds mismatch. Expected ${expectedSize.join(" × ")}, got ${actualSize.join(" × ")}.`);
  }

  const materials = new Set();
  gltf.scene.traverse((object) => {
    if (!object.isMesh) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material) materials.add(material.uuid);
    }
  });
  materialCount = materials.size;

  fitCamera(allBounds, true);
  loadCompletedAt = performance.now();
  loadingPanel.hidden = true;
  invalidate(4);

  Object.defineProperty(window, "__largeModelPrototype", {
    configurable: true,
    value: Object.freeze({
      getState: () => ({
        variant,
        profile: activeProfile,
        offline: metadata[variant],
        runtime: {
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          materials: materialCount,
          loadTimeMs: loadCompletedAt - startedAt,
          firstUsableFrameMs: firstFrameAt === null ? null : firstFrameAt - startedAt,
          bounds: allBounds.getSize(new THREE.Vector3()).toArray(),
          visiblePartitions: [...visiblePartitions],
          visibleInstances: visibleInstanceCount,
          visibleRenderObjects: activeRaycastObjects.length,
          instancedObjectCount,
          partitionMethod: partitionState?.method ?? "disabled for baseline",
          partitionFamilies: partitionState?.families ?? 0,
          lastHit,
        },
      }),
      showPartitions: (partitions) => {
        if (variant === "baseline") return false;
        visiblePartitions.clear();
        for (const label of partitions) if (labels.includes(label)) visiblePartitions.add(label);
        if (!visiblePartitions.size) return false;
        updatePartitionVisibility();
        renderImmediately();
        return true;
      },
      fitAll: () => fitCamera(allBounds),
    }),
  });
  installAuditAPI(metadata, partitionState);
}

main().catch((error) => {
  console.error(error);
  loadingPanel.hidden = true;
  errorPanel.hidden = false;
  errorMessage.textContent = error.message;
});
