import { joinPrimitives } from "@gltf-transform/functions";

// Scene-wide draw-call reduction: static, opaque triangle primitives that share
// one material and one vertex layout are baked to world space and joined into a
// single primitive. Rendered triangles, materials, textures and UVs are kept;
// only the node/mesh layout changes. Instanced, skinned, morphed, blended and
// extension-carrying geometry is left untouched.

const FLOAT = 5126;
const MAX_BAKE_ERROR = 1e-4;
const BAKED_SEMANTICS = /^(?:POSITION|NORMAL|TANGENT|TEXCOORD_\d+|COLOR_\d+)$/;

function isFloatVector(accessor) {
  return accessor.getComponentType() === FLOAT && !accessor.getNormalized();
}

function protectionReason(node, mesh) {
  if (node.getSkin()) return "skinned node";
  if (node.listExtensions().length) return "node extension (instancing or other)";
  if (mesh.listExtensions().length) return "mesh extension";
  if (mesh.getWeights().length) return "morph weights";
  return null;
}

function primitiveReason(primitive) {
  if (primitive.getMode() !== 4) return "non-TRIANGLES primitive";
  if (primitive.listTargets().length) return "morph targets";
  if (primitive.listExtensions().length) return "primitive extension";
  const material = primitive.getMaterial();
  if (material && material.getAlphaMode() === "BLEND") return "blended material";
  const position = primitive.getAttribute("POSITION");
  if (!position || !isFloatVector(position)) return "unsupported POSITION storage";
  for (const semantic of primitive.listSemantics()) {
    if (!BAKED_SEMANTICS.test(semantic)) return "custom vertex attribute";
    if ((semantic === "NORMAL" || semantic === "TANGENT") && !isFloatVector(primitive.getAttribute(semantic))) {
      return "unsupported NORMAL/TANGENT storage";
    }
  }
  return null;
}

function layoutKey(primitive, materialIndex) {
  const indices = primitive.getIndices();
  return JSON.stringify([
    materialIndex,
    Boolean(indices),
    indices?.getComponentType() ?? null,
    primitive.listSemantics().sort().map((semantic) => {
      const accessor = primitive.getAttribute(semantic);
      return [semantic, accessor.getType(), accessor.getComponentType(), accessor.getNormalized()];
    }),
  ]);
}

function determinant3(m) {
  return m[0] * (m[5] * m[10] - m[9] * m[6])
    - m[4] * (m[1] * m[10] - m[9] * m[2])
    + m[8] * (m[1] * m[6] - m[5] * m[2]);
}

// Inverse-transpose of the upper 3x3, column-major, without the 1/det factor;
// direction is normalized afterwards and the sign of det is applied explicitly.
function normalMatrix(m, det) {
  const sign = det < 0 ? -1 : 1;
  // Cofactor matrix, stored column-major like the input.
  return [
    sign * (m[5] * m[10] - m[9] * m[6]), sign * (m[8] * m[6] - m[4] * m[10]), sign * (m[4] * m[9] - m[8] * m[5]),
    sign * (m[9] * m[2] - m[1] * m[10]), sign * (m[0] * m[10] - m[8] * m[2]), sign * (m[8] * m[1] - m[0] * m[9]),
    sign * (m[1] * m[6] - m[5] * m[2]), sign * (m[4] * m[2] - m[0] * m[6]), sign * (m[0] * m[5] - m[4] * m[1]),
  ];
}

function bakePositions(source, m, origin) {
  const input = source.getArray();
  const output = new Float32Array(input.length);
  let maxError = 0;
  for (let i = 0; i < input.length; i += 3) {
    const x = input[i], y = input[i + 1], z = input[i + 2];
    const world = [
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14],
    ];
    for (let k = 0; k < 3; k += 1) {
      output[i + k] = world[k] - origin[k];
      maxError = Math.max(maxError, Math.abs(output[i + k] + origin[k] - world[k]));
    }
  }
  return { output, maxError };
}

function bakeDirections(source, matrix3, stride) {
  const input = source.getArray();
  const output = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += stride) {
    const x = input[i], y = input[i + 1], z = input[i + 2];
    const tx = matrix3[0] * x + matrix3[3] * y + matrix3[6] * z;
    const ty = matrix3[1] * x + matrix3[4] * y + matrix3[7] * z;
    const tz = matrix3[2] * x + matrix3[5] * y + matrix3[8] * z;
    const length = Math.hypot(tx, ty, tz);
    if (length > 1e-20 && Number.isFinite(length)) {
      output[i] = tx / length; output[i + 1] = ty / length; output[i + 2] = tz / length;
    } else {
      // Degenerate source vector or transform: keep the stored direction.
      output[i] = x; output[i + 1] = y; output[i + 2] = z;
    }
    if (stride === 4) output[i + 3] = input[i + 3];
  }
  return output;
}

function swapTriangleWinding(array, elementSize) {
  const output = array.slice();
  const triangle = elementSize * 3;
  for (let offset = 0; offset + triangle <= output.length; offset += triangle) {
    for (let k = 0; k < elementSize; k += 1) {
      const a = offset + elementSize + k, b = offset + 2 * elementSize + k;
      const value = output[a]; output[a] = output[b]; output[b] = value;
    }
  }
  return output;
}

// Returns a temporary world-space clone of the primitive plus the accessors
// that were created for it, or null when the bake exceeds the precision budget.
function bakePrimitive(primitive, matrix, origin) {
  const det = determinant3(matrix);
  if (!Number.isFinite(det) || Math.abs(det) < 1e-18) return null;
  const mirrored = det < 0;
  const clone = primitive.clone();
  const temporary = [];
  const replace = (semantic, array) => {
    const accessor = primitive.getAttribute(semantic).clone().setArray(array);
    temporary.push(accessor);
    clone.setAttribute(semantic, accessor);
  };
  const fail = () => { clone.dispose(); for (const accessor of temporary) accessor.dispose(); return null; };

  const baked = bakePositions(primitive.getAttribute("POSITION"), matrix, origin);
  if (baked.maxError > MAX_BAKE_ERROR) return fail();
  replace("POSITION", baked.output);
  if (primitive.getAttribute("NORMAL")) {
    replace("NORMAL", bakeDirections(primitive.getAttribute("NORMAL"), normalMatrix(matrix, det), 3));
  }
  if (primitive.getAttribute("TANGENT")) {
    const linear = [matrix[0], matrix[1], matrix[2], matrix[4], matrix[5], matrix[6], matrix[8], matrix[9], matrix[10]];
    const tangents = bakeDirections(primitive.getAttribute("TANGENT"), linear, 4);
    if (mirrored) for (let i = 3; i < tangents.length; i += 4) tangents[i] = -tangents[i];
    replace("TANGENT", tangents);
  }
  if (mirrored) {
    // A mirroring transform flips triangle winding; restore front faces.
    const indices = primitive.getIndices();
    if (indices) {
      const accessor = indices.clone().setArray(swapTriangleWinding(indices.getArray(), 1));
      temporary.push(accessor);
      clone.setIndices(accessor);
    } else {
      for (const semantic of clone.listSemantics()) {
        const accessor = clone.getAttribute(semantic);
        const swapped = swapTriangleWinding(accessor.getArray(), accessor.getElementSize());
        if (temporary.includes(accessor)) accessor.setArray(swapped);
        else replace(semantic, swapped);
      }
    }
  }
  return { clone, temporary, maxError: baked.maxError };
}

export function mergeStaticTriangles(document) {
  const root = document.getRoot();
  const report = {
    inputPrimitives: 0,
    outputPrimitives: 0,
    groupCount: 0,
    mergedPrimitiveCount: 0,
    mirroredPrimitiveCount: 0,
    preserved: {},
    maxBakeError: 0,
  };
  const preserve = (reason, count = 1) => { report.preserved[reason] = (report.preserved[reason] ?? 0) + count; };
  const countPrimitives = () => {
    let total = 0;
    for (const scene of root.listScenes()) scene.traverse((node) => { total += node.getMesh()?.listPrimitives().length ?? 0; });
    return total;
  };
  report.inputPrimitives = countPrimitives();
  report.outputPrimitives = report.inputPrimitives;
  if (root.listAnimations().length || root.listScenes().length !== 1) {
    preserve("animation or multiple scenes: no static merge", report.inputPrimitives);
    return report;
  }

  const scene = root.listScenes()[0];
  const materialIndices = new Map(root.listMaterials().map((material, index) => [material, index]));
  const groups = new Map();
  scene.traverse((node) => {
    const mesh = node.getMesh();
    if (!mesh) return;
    const nodeReason = protectionReason(node, mesh);
    if (nodeReason) { preserve(nodeReason, mesh.listPrimitives().length); return; }
    const matrix = node.getWorldMatrix();
    if (!matrix.every(Number.isFinite)) { preserve("invalid world matrix", mesh.listPrimitives().length); return; }
    for (const primitive of mesh.listPrimitives()) {
      const reason = primitiveReason(primitive);
      if (reason) { preserve(reason); continue; }
      const material = primitive.getMaterial();
      const key = layoutKey(primitive, material ? materialIndices.get(material) : -1);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ node, primitive, matrix });
    }
  });

  const consumed = new Map();
  for (const entries of groups.values()) {
    if (entries.length < 2) continue;
    const origin = entries[0].matrix.slice(12, 15);
    const bakedEntries = [];
    let valid = true;
    let groupError = 0;
    let mirrored = 0;
    for (const entry of entries) {
      const baked = bakePrimitive(entry.primitive, entry.matrix, origin);
      if (!baked) { valid = false; break; }
      bakedEntries.push(baked);
      groupError = Math.max(groupError, baked.maxError);
      if (determinant3(entry.matrix) < 0) mirrored += 1;
    }
    let joined = null;
    try {
      if (valid) joined = joinPrimitives(bakedEntries.map((baked) => baked.clone));
    } finally {
      for (const baked of bakedEntries) {
        baked.clone.dispose();
        for (const accessor of baked.temporary) accessor.dispose();
      }
    }
    if (!joined) { preserve("precision budget or singular transform", entries.length); continue; }

    const mesh = document.createMesh("static-triangles-merged").addPrimitive(joined);
    scene.addChild(document.createNode("static-triangles-merged").setMesh(mesh).setTranslation(origin));
    for (const entry of entries) {
      if (!consumed.has(entry.node)) consumed.set(entry.node, new Set());
      consumed.get(entry.node).add(entry.primitive);
    }
    report.groupCount += 1;
    report.mergedPrimitiveCount += entries.length - 1;
    report.mirroredPrimitiveCount += mirrored;
    report.maxBakeError = Math.max(report.maxBakeError, groupError);
  }

  // A node may keep some primitives (other materials, protected ones). Give it
  // a node-owned mesh for the remainder; never edit a mesh shared with others.
  for (const [node, primitives] of consumed) {
    const remaining = node.getMesh().listPrimitives().filter((primitive) => !primitives.has(primitive));
    if (remaining.length) {
      const owned = node.getMesh().clone();
      for (const primitive of owned.listPrimitives()) if (primitives.has(primitive)) owned.removePrimitive(primitive);
      node.setMesh(owned);
    } else {
      node.setMesh(null);
    }
  }
  report.outputPrimitives = countPrimitives();
  return report;
}
