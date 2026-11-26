import { instance } from '@gltf-transform/functions';

export function trianglesOnly(mesh) {
  const primitives = mesh.listPrimitives();
  return primitives.length > 0 && primitives.every(primitive => primitive.getMode() === 4);
}

export function assertTriangleInstances(document) {
  for (const node of document.getRoot().listNodes()) {
    if (node.getExtension('EXT_mesh_gpu_instancing') && (!node.getMesh() || !trianglesOnly(node.getMesh()))) {
      throw new Error('Unsupported GPU instance: only pure TRIANGLES meshes are eligible.');
    }
  }
}

// Upstream instance() has no eligibility predicate. Give each ineligible node
// a unique temporary Mesh reference, so it cannot form a batch. Keep its real
// primitives, attributes, node, parents and TRS intact, including mixed meshes.
export function instanceTriangles(options = {}) {
  const min = options.min ?? 5;
  if (!Number.isInteger(min) || min < 2) throw new Error('Triangle instancing requires min >= 2.');
  return async document => {
    assertTriangleInstances(document);
    const protectedNodes = [];
    try {
      for (const node of document.getRoot().listNodes()) {
        const mesh = node.getMesh();
        if (!mesh || trianglesOnly(mesh)) continue;
        const temporaryMesh = mesh.clone();
        protectedNodes.push({node, mesh, temporaryMesh});
        node.setMesh(temporaryMesh);
      }
      await document.transform(instance({...options, min}));
    } finally {
      for (const {node, mesh, temporaryMesh} of protectedNodes) {
        node.setMesh(mesh);
        temporaryMesh.dispose();
      }
    }
    assertTriangleInstances(document);
  };
}
