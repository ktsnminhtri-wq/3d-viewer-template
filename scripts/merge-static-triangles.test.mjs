import test from "node:test";
import assert from "node:assert/strict";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshGPUInstancing } from "@gltf-transform/extensions";
import validator from "gltf-validator";
import { mergeStaticTriangles } from "./merge-static-triangles.mjs";

// World-space triangles of the scene, each with its geometric face normal and
// the stored vertex normals / UVs, independent of node and mesh layout.
function worldTriangles(document) {
  const rows = [];
  for (const scene of document.getRoot().listScenes()) {
    scene.traverse((node) => {
      const m = node.getWorldMatrix();
      const det = m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
      for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
        if (primitive.getMode() !== 4) continue;
        const position = primitive.getAttribute("POSITION");
        const normal = primitive.getAttribute("NORMAL");
        const uv = primitive.getAttribute("TEXCOORD_0");
        const indices = primitive.getIndices();
        const count = indices ? indices.getCount() : position.getCount();
        const at = (i) => (indices ? indices.getScalar(i) : i);
        const point = (i) => {
          const [x, y, z] = position.getElement(at(i), []);
          return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
        };
        for (let i = 0; i < count; i += 3) {
          const [a, b, c] = [point(i), point(i + 1), point(i + 2)];
          const e1 = b.map((v, k) => v - a[k]), e2 = c.map((v, k) => v - a[k]);
          let face = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
          // A mirrored node renders with flipped winding; the visible face is the opposite side.
          if (det < 0) face = face.map((v) => -v);
          const length = Math.hypot(...face);
          rows.push({
            material: primitive.getMaterial()?.getName() ?? null,
            points: [a, b, c],
            face: face.map((v) => v / length),
            normals: normal ? [0, 1, 2].map((k) => normal.getElement(at(i + k), [])) : null,
            uvs: uv ? [0, 1, 2].map((k) => uv.getElement(at(i + k), [])) : null,
            localNormalDet: det,
            matrix: m,
          });
        }
      }
    });
  }
  return rows;
}

const round = (v) => Math.round(v * 1e4) / 1e4 + 0;
// Order-independent signature: vertices of a triangle sorted, triangles sorted.
function signature(rows) {
  return rows.map((row) => `${row.material}|${row.points.map((p, k) => `${p.map(round).join(",")}@${row.uvs ? row.uvs[k].map(round).join(",") : ""}`).sort().join(";")}`).sort();
}

function quad(document, buffer, material) {
  // Two triangles in the local XY plane, normal +Z.
  const position = document.createAccessor().setType("VEC3").setArray(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0])).setBuffer(buffer);
  const normal = document.createAccessor().setType("VEC3").setArray(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])).setBuffer(buffer);
  const uv = document.createAccessor().setType("VEC2").setArray(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1])).setBuffer(buffer);
  const indices = document.createAccessor().setType("SCALAR").setArray(new Uint16Array([0, 1, 2, 0, 2, 3])).setBuffer(buffer);
  return document.createPrimitive().setAttribute("POSITION", position).setAttribute("NORMAL", normal).setAttribute("TEXCOORD_0", uv).setIndices(indices).setMaterial(material);
}

function fixture() {
  const document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene();
  const wall = document.createMaterial("wall");
  const glass = document.createMaterial("glass").setAlphaMode("BLEND");
  const wallMesh = document.createMesh("wall").addPrimitive(quad(document, buffer, wall));
  const half = Math.SQRT1_2;
  // Rotation + non-uniform scale exercises the normal matrix; a negative scale exercises winding.
  scene.addChild(document.createNode("a").setMesh(wallMesh).setTranslation([10, 0, 0]));
  scene.addChild(document.createNode("b").setMesh(document.createMesh().addPrimitive(quad(document, buffer, wall))).setTranslation([0, 5, 0]).setRotation([half, 0, 0, half]).setScale([2, 1, 5]));
  const parent = document.createNode("parent").setTranslation([100, 200, 300]).setRotation([0, half, 0, half]);
  parent.addChild(document.createNode("mirrored").setMesh(document.createMesh().addPrimitive(quad(document, buffer, wall))).setScale([-1, 3, 1]));
  scene.addChild(parent);
  // Mixed mesh: one mergeable wall primitive and one blended glass primitive.
  const mixed = document.createMesh("mixed").addPrimitive(quad(document, buffer, wall)).addPrimitive(quad(document, buffer, glass));
  const mixedNode = document.createNode("mixed").setMesh(mixed).setTranslation([0, 0, 7]);
  scene.addChild(mixedNode);
  return { document, scene, wall, glass, mixedNode };
}

test("merges static same-material triangles into one primitive without moving geometry", async () => {
  const { document, wall, glass, mixedNode } = fixture();
  const before = worldTriangles(document);
  const report = mergeStaticTriangles(document);

  assert.equal(report.inputPrimitives, 5);
  assert.equal(report.outputPrimitives, 2);
  assert.equal(report.groupCount, 1);
  assert.equal(report.mergedPrimitiveCount, 3);
  assert.equal(report.mirroredPrimitiveCount, 1);
  assert.equal(report.preserved["blended material"], 1);
  assert.ok(report.maxBakeError <= 1e-4);

  const after = worldTriangles(document);
  assert.deepEqual(signature(after), signature(before));
  assert.equal(after.filter((row) => row.material === "wall").length, 8);

  // The blended primitive stays on its own node, with its own material.
  const remaining = mixedNode.getMesh().listPrimitives();
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].getMaterial(), glass);

  const merged = document.getRoot().listMeshes().find((mesh) => mesh.getName() === "static-triangles-merged");
  assert.equal(merged.listPrimitives().length, 1);
  assert.equal(merged.listPrimitives()[0].getMaterial(), wall);

  // Stored normals are unit length and agree with the visible face of every baked triangle.
  for (const row of after.filter((item) => item.material === "wall")) {
    for (const normal of row.normals) {
      assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-5);
      const dot = normal[0] * row.face[0] + normal[1] * row.face[1] + normal[2] * row.face[2];
      assert.ok(dot > 0.999, `normal ${normal} does not match face ${row.face}`);
    }
  }

  const bytes = await new NodeIO().writeBinary(document);
  const validation = await validator.validateBytes(bytes, { maxIssues: 1000 });
  assert.equal(validation.issues.numErrors, 0);
});

test("leaves instanced, animated and single-use geometry untouched", () => {
  {
    const { document } = fixture();
    document.createAnimation("spin");
    const report = mergeStaticTriangles(document);
    assert.equal(report.groupCount, 0);
    assert.equal(report.outputPrimitives, report.inputPrimitives);
  }
  {
    const document = new Document();
    const buffer = document.createBuffer();
    const scene = document.createScene();
    const material = document.createMaterial("m");
    const other = document.createMaterial("other");
    const batch = document.createExtension(EXTMeshGPUInstancing).createInstancedMesh()
      .setAttribute("TRANSLATION", document.createAccessor().setType("VEC3").setArray(new Float32Array([0, 0, 0, 1, 0, 0])).setBuffer(buffer));
    const instanced = document.createNode("instanced").setMesh(document.createMesh().addPrimitive(quad(document, buffer, material))).setExtension("EXT_mesh_gpu_instancing", batch);
    const single = document.createNode("single").setMesh(document.createMesh().addPrimitive(quad(document, buffer, material)));
    const lone = document.createNode("lone").setMesh(document.createMesh().addPrimitive(quad(document, buffer, other)));
    scene.addChild(instanced).addChild(single).addChild(lone);
    const report = mergeStaticTriangles(document);
    assert.equal(report.groupCount, 0);
    assert.equal(report.outputPrimitives, 3);
    assert.ok(instanced.getMesh() && single.getMesh() && lone.getMesh());
    assert.equal(report.preserved["node extension (instancing or other)"], 1);
  }
});

test("restores winding for mirrored non-indexed geometry", () => {
  const document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene();
  const material = document.createMaterial("wall");
  const triangle = () => document.createPrimitive().setMaterial(material)
    .setAttribute("POSITION", document.createAccessor().setType("VEC3").setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(buffer))
    .setAttribute("NORMAL", document.createAccessor().setType("VEC3").setArray(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1])).setBuffer(buffer));
  scene.addChild(document.createNode().setMesh(document.createMesh().addPrimitive(triangle())).setScale([1, 1, -2]));
  scene.addChild(document.createNode().setMesh(document.createMesh().addPrimitive(triangle())).setTranslation([4, 0, 0]));
  const before = worldTriangles(document);
  const report = mergeStaticTriangles(document);
  assert.equal(report.groupCount, 1);
  assert.equal(report.mirroredPrimitiveCount, 1);
  const after = worldTriangles(document);
  assert.deepEqual(signature(after), signature(before));
  for (const row of after) {
    for (const normal of row.normals) {
      assert.ok(normal[0] * row.face[0] + normal[1] * row.face[1] + normal[2] * row.face[2] > 0.999);
    }
  }
});
