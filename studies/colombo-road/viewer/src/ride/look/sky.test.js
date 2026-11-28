import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { advanceCloudYaw, CLOUD_DRIFT_RADIANS_PER_SECOND, createCloudLayout, createIllustratedSky, sampleCloudNormal } from "./sky.js";

function insideCloud(cluster, x, y) {
  const nearest = Math.min(...cluster.lobes.map((lobe) =>
    (Math.hypot((x - lobe.x) / lobe.rx, (y - lobe.y) / lobe.ry) - 1) * Math.min(lobe.rx, lobe.ry)));
  return Math.max(nearest, cluster.baseY - y) <= 0;
}

test("cloud groups are deterministic, separated and keep their elevation bands", () => {
  const layout = createCloudLayout();
  assert.deepEqual(layout, createCloudLayout());
  assert.notDeepEqual(layout, createCloudLayout(42872));
  assert.equal(layout.length, 8);
  assert.equal(layout.filter((cluster) => cluster.band === "lower").length, 6);
  assert.equal(layout.filter((cluster) => cluster.band === "upper").length, 2);
  for (const cluster of layout) {
    assert.ok(cluster.lobes.length >= 6 && cluster.lobes.length <= 14);
    assert.ok(Math.abs(Math.hypot(...cluster.center) - 1) < 1e-12);
    assert.ok(Math.abs(cluster.center.reduce((sum, value, index) => sum + value * cluster.east[index], 0)) < 1e-12);
    // Check the actual spherical projection too: off-axis lobes change elevation.
    for (const lobe of cluster.lobes) for (let sample = 0; sample < 64; sample++) {
      const angle = sample * Math.PI * 2 / 64;
      const x = lobe.x + lobe.rx * Math.cos(angle);
      const y = Math.max(cluster.baseY, lobe.y + lobe.ry * Math.sin(angle));
      const direction = cluster.center.map((value, axis) => value + cluster.east[axis] * x + cluster.up[axis] * y);
      const length = Math.hypot(...direction);
      const elevation = Math.asin(direction[1] / length) * 180 / Math.PI;
      assert.ok(1 / length > cluster.boundCos, "cloud edge must stay inside its directional cull");
      if (cluster.band === "lower") assert.ok(elevation >= 4 && elevation <= 18);
      else assert.ok(elevation > 28 && elevation < 52);
    }
    const floor = cluster.elevation + Math.atan(cluster.baseY) * 180 / Math.PI;
    const ceiling = cluster.elevation + Math.atan(Math.max(...cluster.lobes.map((lobe) => lobe.y + lobe.ry))) * 180 / Math.PI;
    if (cluster.band === "lower") { assert.ok(floor >= 4 && ceiling <= 18, `${floor}..${ceiling}`); }
    else { assert.ok(floor > 28 && ceiling < 52, `${floor}..${ceiling}`); }
    const radii = cluster.lobes.slice(1).map((lobe) => lobe.rx);
    assert.ok(Math.max(...radii) / Math.min(...radii) > 1.4, "large and small billows must coexist");
  }
  const lower = layout.filter((cluster) => cluster.band === "lower");
  for (let index = 0; index < lower.length; index++) {
    const next = lower[(index + 1) % lower.length];
    assert.ok((next.azimuth - lower[index].azimuth + 360) % 360 >= 58);
  }
});

test("cloud normals change continuously across lobe ownership boundaries", () => {
  const cluster = createCloudLayout()[0];
  const nearest = (x, y) => cluster.lobes.reduce((best, lobe, index) => {
    const distance = (Math.hypot((x - lobe.x) / lobe.rx, (y - lobe.y) / lobe.ry) - 1) * Math.min(lobe.rx, lobe.ry);
    return distance < best.distance ? { index, distance } : best;
  }, { index: -1, distance: Infinity }).index;
  let crossings = 0;
  for (let row = 0; row < 5; row++) {
    const y = cluster.baseY + cluster.height * (.25 + row * .17);
    const width = Math.max(...cluster.lobes.map((lobe) => Math.abs(lobe.x) + lobe.rx));
    let previous = nearest(-width, y);
    for (let step = 1; step <= 1000; step++) {
      const x = -width + 2 * width * step / 1000, owner = nearest(x, y);
      if (owner !== previous && insideCloud(cluster, x, y)) {
        const left = sampleCloudNormal(cluster, x - width * .0001, y);
        const right = sampleCloudNormal(cluster, x + width * .0001, y);
        assert.ok(Math.hypot(...left.map((value, index) => value - right[index])) < .02);
        crossings++;
      }
      previous = owner;
    }
  }
  assert.ok(crossings >= 5, `only ${crossings} overlap crossings tested`);
});

test("seeded cloud unions stay connected and contain no empty holes", () => {
  for (const seed of [1, 42871, 915731]) for (const cluster of createCloudLayout(seed)) {
    const minX = Math.min(...cluster.lobes.map((lobe) => lobe.x - lobe.rx));
    const maxX = Math.max(...cluster.lobes.map((lobe) => lobe.x + lobe.rx));
    const maxY = Math.max(...cluster.lobes.map((lobe) => lobe.y + lobe.ry));
    const columns = 100, rows = 72;
    const dx = (maxX - minX) / (columns - 4), dy = (maxY - cluster.baseY) / (rows - 4);
    const filled = Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_, column) =>
      insideCloud(cluster, minX + (column - 1) * dx, cluster.baseY + (row - 1) * dy)));
    const visited = new Set(), queue = [[0, 0]];
    for (let head = 0; head < queue.length; head++) {
      const [row, column] = queue[head], key = row * columns + column;
      if (row < 0 || row >= rows || column < 0 || column >= columns || filled[row][column] || visited.has(key)) continue;
      visited.add(key);
      queue.push([row - 1, column], [row + 1, column], [row, column - 1], [row, column + 1]);
    }
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      assert.ok(filled[row][column] || visited.has(row * columns + column), `${seed}: hole at ${row},${column}`);
    }
    const first = filled.flat().findIndex(Boolean), solid = new Set(), frontier = [[Math.floor(first / columns), first % columns]];
    for (let head = 0; head < frontier.length; head++) {
      const [row, column] = frontier[head], key = row * columns + column;
      if (row < 0 || row >= rows || column < 0 || column >= columns || !filled[row][column] || solid.has(key)) continue;
      solid.add(key);
      frontier.push([row - 1, column], [row + 1, column], [row, column - 1], [row, column + 1]);
    }
    assert.equal(solid.size, filled.flat().filter(Boolean).length, `${seed}: disconnected lobes`);
    assert.ok(insideCloud(cluster, 0, cluster.baseY + cluster.height * .1));
    assert.equal(insideCloud(cluster, 0, cluster.baseY - cluster.height * .01), false);
  }
});

test("cloud drift wraps with its cull and lighting frames", () => {
  const turnSeconds = Math.PI * 2 / CLOUD_DRIFT_RADIANS_PER_SECOND;
  assert.ok(Math.abs(advanceCloudYaw(0, turnSeconds)) < 1e-12);
  assert.ok(Math.abs(advanceCloudYaw(Math.PI / 3, turnSeconds) - Math.PI / 3) < 1e-12);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const sky = createIllustratedSky({ scene, camera });
  const shader = scene.getObjectByName("illustrated-sky").material.fragmentShader;
  assert.match(shader, /dot\(cloudDirection, vec3/);
  assert.match(shader, /vec3 cloudDirection = rotateCloud\(direction\)/);
  assert.match(shader, /vec3 cloudSunDirection = rotateCloud\(normalize\(sunDirection\)\)/);
  assert.doesNotMatch(shader, /p\.x \+= cloudTime/);
  assert.match(shader, /rim = facing \* smoothstep\(-\.025, -\.002, signedDistance\)/);
  sky.update(turnSeconds);
  const rotation = scene.getObjectByName("illustrated-sky").material.uniforms.cloudRotation.value;
  assert.ok(Math.abs(rotation.x - 1) < 1e-12 && Math.abs(rotation.y) < 1e-12);
  sky.dispose();
});
