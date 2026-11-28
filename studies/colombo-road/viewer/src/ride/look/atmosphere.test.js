import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { CONTOUR_FILTER, FOG_START_METRES, createIllustratedAtmosphere, fogAmount, generatePanorama } from "./atmosphere.js";

test("panorama descriptors are deterministic and seed dependent", () => {
  assert.deepEqual(generatePanorama(42), generatePanorama(42));
  assert.notDeepEqual(generatePanorama(42), generatePanorama(43));
  const kinds = new Set(generatePanorama(42).map((entry) => entry.kind));
  assert.deepEqual(kinds, new Set(["building", "palms", "tower", "sea"]));
});

test("all panorama geometry stays beyond the playable corridor and inside the far plane", () => {
  for (const entry of generatePanorama(42)) {
    const nearest = entry.radius - Math.hypot(entry.width / 2, entry.depth / 2);
    const farthest = entry.radius + Math.hypot(entry.width / 2, entry.depth / 2);
    assert.ok(nearest >= 600, `${entry.kind} too close: ${nearest} m`);
    assert.ok(farthest <= 1500, `${entry.kind} too far: ${farthest} m`);
    assert.ok(Math.abs(entry.x) > 93 || Math.abs(entry.z) > 6.35);
    if (entry.kind === "sea") assert.ok(entry.x < 0);
    if (entry.kind !== "sea") assert.ok(entry.angle <= Math.PI * .55 || entry.angle >= Math.PI * 1.45);
    if (entry.kind === "building") assert.ok(entry.height >= 8 && entry.height <= 30);
    if (entry.kind === "tower") assert.ok(entry.height <= 70);
  }
});

test("the near scene stays clear in every phase and in rain", () => {
  assert.equal(FOG_START_METRES, 350);
  for (const density of [.0017, .0031, .0044, .0017 * 2.4, .0044 * 2.4]) {
    for (const distance of [0, 100, 250, 350]) assert.equal(fogAmount(distance, 0, density), 0);
    assert.ok(fogAmount(600, 0, density) > 0);
    assert.ok(fogAmount(1000, 0, density) > fogAmount(600, 0, density));
  }
  assert.ok(fogAmount(1000, 100, .0017) < fogAmount(1000, 0, .0017));
});

test("rendered panorama vertices stay 600 to 1500 metres from the origin", () => {
  const scene = new THREE.Scene();
  const atmosphere = createIllustratedAtmosphere({ scene });
  const positions = atmosphere.panorama.geometry.getAttribute("position");
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index), z = positions.getZ(index);
    const radius = Math.hypot(x, z);
    assert.ok(radius >= 600 && radius <= 1500, `vertex ${index}: ${radius} m`);
  }
  assert.equal(atmosphere.panorama.material.transparent, false);
  assert.equal(atmosphere.panorama.material.depthWrite, true);
  atmosphere.dispose();
});

test("silhouette edges match the phase horizon and phase changes remain reversible", () => {
  const scene = new THREE.Scene();
  const atmosphere = createIllustratedAtmosphere({ scene });
  const geometry = atmosphere.panorama.geometry;
  const edges = geometry.getAttribute("edgeWeight"), colors = geometry.getAttribute("color");
  const boundary = Array.from({ length: edges.count }, (_, index) => index).find((index) => edges.getX(index) === 0);
  const interior = Array.from({ length: edges.count }, (_, index) => index).find((index) => edges.getX(index) === 1);
  assert.ok(boundary >= 0 && interior >= 0);
  const sunny = [colors.getX(boundary), colors.getY(boundary), colors.getZ(boundary)];
  assert.ok(sunny.every((value, index) => Math.abs(value - atmosphere.fogUniforms.color.value.toArray()[index]) < 1e-6));
  for (let index = 0; index < colors.count; index++) for (let component = 0; component < 3; component++) {
    const value = colors.array[index * 3 + component];
    assert.ok(value <= sunny[component] + 1e-6);
    assert.ok(sunny[component] - value < .1);
  }
  atmosphere.setPhase("Night");
  assert.ok(Math.abs(colors.getX(boundary) - atmosphere.fogUniforms.color.value.r) < 1e-6);
  atmosphere.setPhase("Sunny");
  assert.deepEqual([colors.getX(boundary), colors.getY(boundary), colors.getZ(boundary)], sunny);
  atmosphere.dispose();
});

test("panorama can be enabled, phased, and removed without disturbing the scene", () => {
  const scene = new THREE.Scene();
  const original = new THREE.Group(); scene.add(original);
  const atmosphere = createIllustratedAtmosphere({ scene });
  assert.equal(scene.children.length, 2);
  assert.equal(atmosphere.panorama.visible, false);
  atmosphere.setEnabled(true);
  assert.equal(atmosphere.panorama.visible, true);
  atmosphere.setPhase("Dusk");
  assert.ok(atmosphere.fogUniforms.density.value > 0);
  atmosphere.dispose();
  assert.deepEqual(scene.children, [original]);
});


test("contour coverage filter preserves total ink and softens diagonal stair steps", () => {
  assert.ok(Math.abs(CONTOUR_FILTER.reduce((sum, tap) => sum + tap[2], 0) - 1) < 1e-12);
  const coverage = (x, y, field) => CONTOUR_FILTER.reduce((sum, [dx, dy, weight]) => sum + field(x + dx, y + dy) * weight, 0);
  assert.equal(coverage(0, 0, () => 0), 0);
  assert.ok(Math.abs(coverage(0, 0, () => 1) - 1) < 1e-12);
  const diagonal = (x, y) => x > y ? 1 : 0;
  assert.ok(coverage(0, 0, diagonal) > 0 && coverage(0, 0, diagonal) < .5);
  assert.ok(coverage(1, 0, diagonal) > .5 && coverage(1, 0, diagonal) < 1);
  let total = 0;
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) total += coverage(x, y, (a, b) => a === 0 && b === 0 ? 1 : 0);
  assert.ok(Math.abs(total - 1) < 1e-12);
});
