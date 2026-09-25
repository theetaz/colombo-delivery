import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createContourMaterial, createNormalPass } from "./normals.js";
import { attachWind } from "../../environment/wind.js";

test("surface normal material retains real wind and alpha cutouts without texture-normal noise", () => {
  const scene = new THREE.Scene(), root = new THREE.Group(), resources = new Set();
  const geometry = new THREE.BoxGeometry();
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(new Array(geometry.attributes.position.count * 3).fill(.5), 3));
  const source = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), alphaMap: new THREE.Texture(), alphaTest: .35, normalMap: new THREE.Texture() });
  const mesh = new THREE.Mesh(geometry, source); root.add(mesh); scene.add(root);
  attachWind(root, { height: 6 }, "tree:test", resources);
  const normal = createContourMaterial(mesh.material);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  normal.onBeforeCompile(shader, {});
  assert.match(shader.vertexShader, /envOffset/);
  assert.ok(shader.uniforms.environmentWindTime);
  assert.match(shader.vertexShader, /#include <skinning_vertex>/);
  assert.match(shader.fragmentShader, /#include <alphatest_fragment>/);
  assert.doesNotMatch(shader.fragmentShader, /#include <normal_fragment_maps>|#include <tonemapping_fragment>/);
  assert.equal(normal.map, source.map); assert.equal(normal.alphaMap, source.alphaMap);
  assert.equal(normal.alphaTest, source.alphaTest);
  normal.dispose(); for (const resource of resources) resource.dispose(); geometry.dispose();
  source.map.dispose(); source.alphaMap.dispose(); source.normalMap.dispose(); source.dispose();
});

test("normal pass restores materials, visibility and renderer state even if rendering fails", () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const base = new THREE.MeshStandardMaterial(), mesh = new THREE.Mesh(new THREE.BoxGeometry(), base);
  const skyMaterial = new THREE.MeshBasicMaterial(), sky = new THREE.Mesh(mesh.geometry, skyMaterial);
  const supportedChild = new THREE.Mesh(mesh.geometry, base); sky.add(supportedChild);
  const hidden = new THREE.Group(); hidden.visible = false; hidden.add(new THREE.Mesh(mesh.geometry, base));
  scene.add(mesh, sky, hidden); scene.background = new THREE.Color(0x123456);
  const background = scene.background, originalTarget = { name: "beauty" };
  let target = originalTarget, alpha = 1; const clear = new THREE.Color(0x654321);
  const renderer = {
    getRenderTarget: () => target, setRenderTarget(value) { target = value; },
    getClearAlpha: () => alpha, getClearColor: (value) => value.copy(clear),
    setClearColor(value, a) { clear.set(value); alpha = a; }, clear() {},
    shadowMap: { autoUpdate: true, needsUpdate: true },
    render() { assert.notEqual(mesh.material, base); assert.equal(sky.material.visible, false); assert.notEqual(supportedChild.material, base); throw new Error("render failure"); },
  };
  const pass = createNormalPass({ scene, camera, quality: "balanced" });
  assert.throws(() => pass.render(renderer), /render failure/);
  assert.equal(mesh.material, base); assert.equal(sky.material, skyMaterial); assert.equal(sky.visible, true); assert.equal(supportedChild.material, base);
  assert.equal(hidden.visible, false); assert.equal(scene.background, background); assert.equal(target, originalTarget);
  assert.equal(alpha, 1); assert.equal(clear.getHex(), 0x654321);
  assert.deepEqual(renderer.shadowMap, { autoUpdate: true, needsUpdate: true });
  pass.dispose(); mesh.geometry.dispose(); base.dispose(); skyMaterial.dispose();
});
