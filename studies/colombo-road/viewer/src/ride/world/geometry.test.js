import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { generateWorld, pointInPolygon, sampleTerrainHeight } from './geometry.js';

const root = new URL('../../../../', import.meta.url);
const corridor = JSON.parse(readFileSync(new URL('ride/corridor.json', root)));
const context = JSON.parse(readFileSync(new URL('source/context.json', root)));
const world = generateWorld(corridor, context);
const roads = new Map(corridor.roads.map(road => [road.id, road]));
const sameXZ = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]) < 1e-6;
function insideTriangle(point, triangle) {
  const [a, b, c] = triangle;
  const cross = (p, q) => (q[0] - p[0]) * (point.z - p[2]) - (q[2] - p[2]) * (point.x - p[0]);
  const signs = [cross(a, b), cross(b, c), cross(c, a)];
  return signs.every(n => n > 1e-6) || signs.every(n => n < -1e-6);
}
function properCross(a, b, c, d) {
  const orient = (p, q, r) => (q[0] - p[0]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[0] - p[0]);
  return orient(a, b, c) * orient(a, b, d) < -1e-8 && orient(c, d, a) * orient(c, d, b) < -1e-8;
}
function overlap(polygon, triangle) {
  if (polygon.some(p => insideTriangle({ x: p[0], z: p[2] }, triangle))) return true;
  if (triangle.some(p => pointInPolygon({ x: p[0], z: p[2] }, polygon))) return true;
  for (let i = 0; i < polygon.length; i++) for (let j = 0; j < 3; j++)
    if (properCross(polygon[i], polygon[(i + 1) % polygon.length], triangle[j], triangle[(j + 1) % 3])) return true;
  return false;
}

test('geometry is deterministic, indexed, and meets the generation budget', () => {
  const start = performance.now();
  const again = generateWorld(corridor, context);
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 300, 'generation took ' + elapsed.toFixed(1) + ' ms');
  assert.deepEqual(again.stats, world.stats);
  for (const name of Object.keys(world.meshes)) {
    const a = world.meshes[name], b = again.meshes[name];
    assert.ok(a.positions instanceof Float32Array);
    assert.ok(a.uvs instanceof Float32Array);
    assert.ok(a.indices instanceof Uint32Array);
    assert.deepEqual(a.positions, b.positions);
    assert.deepEqual(a.uvs, b.uvs);
    assert.deepEqual(a.indices, b.indices);
    assert.equal(a.positions.length / 3, a.uvs.length / 2);
  }
  assert.ok(world.stats.drawCalls <= 14);
  assert.ok(world.stats.triangles > 10000);
});

test('junction fills meet trimmed arm ends and kerbs stop for dropped crossings', () => {
  assert.equal(world.metadata.junctionPolygons.length, corridor.junctions.length);
  const records = new Map(world.metadata.roadStations.map(record => [record.roadId, record]));
  for (const junction of corridor.junctions) {
    const fill = world.metadata.junctionPolygons.find(item => item.nodeId === junction.node_id);
    assert.ok(fill);
    for (const arm of junction.arms.filter(item => item.included)) {
      const road = roads.get(arm.road_id), record = records.get(arm.road_id);
      if (!road || !record?.stations.length) continue;
      const atStart = road.from_node_id === junction.node_id;
      const station = record.stations[atStart ? 0 : record.stations.length - 1];
      const cut = world.metadata.droppedKerbSegments.find(item =>
        item.roadId === road.id && item.a === station.left && item.b === station.right);
      assert.ok(cut, road.id + ' has a dropped crossing');
      assert.equal(cut.height, 0);
      assert.ok(fill.polygon.some(point => sameXZ(point, station.left)));
      assert.ok(fill.polygon.some(point => sameXZ(point, station.right)));
      if (record.stations.length > 1) {
        const neighbor = record.stations[atStart ? 1 : record.stations.length - 2];
        const ribbonMid = { x: (station.center[0] + neighbor.center[0]) / 2,
          z: (station.center[2] + neighbor.center[2]) / 2 };
        assert.equal(pointInPolygon(ribbonMid, fill.polygon), false, road.id + ' ribbon overlaps its junction fill');
      }
      const firstKerb = world.metadata.kerbSegments.find(item => item.roadId === road.id);
      assert.ok(firstKerb);
      if (atStart) assert.equal(firstKerb.a, station.left);
    }
  }
});

test('opposite D. R. Wijewardene Mawatha ways form measured grass median', () => {
  const medians = world.metadata.medianPolygons;
  assert.ok(medians.length > 50);
  assert.ok(medians.some(item => item.kind === 'grass' && item.width > 1.5));
  for (const item of medians) {
    const [a, b] = item.roadIds.map(id => roads.get(id));
    assert.equal(a.name, 'D. R. Wijewardene Mawatha');
    assert.equal(b.name, a.name);
    assert.equal(a.direction, 'forward');
    assert.equal(b.direction, 'forward');
    assert.ok(item.width >= 0.4 && item.width <= 12);
  }
});

test('bridge decks keep the source approach height and carry parapet walls', () => {
  assert.equal(world.metadata.bridges.length, corridor.roads.filter(road => road.bridge).length);
  for (const item of world.metadata.bridges) {
    const road = roads.get(item.roadId);
    assert.equal(item.height, road.deck_approach_height_m);
    assert.equal(item.assumption, 'flat deck at approach height');
    for (const point of road.centerline) assert.equal(point[1], item.height);
    assert.ok(world.metadata.wallSegments.some(edge => edge.roadId === item.roadId));
  }
});

test('water vertices avoid the carriageway and terrain follows regional elevations', () => {
  assert.ok(world.metadata.waterTriangles.length > 0);
  for (const triangle of world.metadata.waterTriangles)
    for (const vertex of triangle)
      assert.equal(world.metadata.roadPolygons.some(item =>
        pointInPolygon({ x: vertex[0], z: vertex[2] }, item.polygon)), false);
  const sample = context.terrain_samples.find(([x, north]) =>
    x >= world.metadata.bounds.minX && x <= world.metadata.bounds.maxX &&
    -north >= world.metadata.bounds.minZ && -north <= world.metadata.bounds.maxZ);
  assert.ok(sample);
  assert.equal(sampleTerrainHeight(context, sample[0], -sample[1]), sample[2]);
  assert.ok(world.meshes.terrain.indices.length > 0);
  assert.ok(world.meshes.park.indices.length > 0);
  assert.ok(world.meshes.shoreline.indices.length > 0);
});

test('mapped water triangles have no horizontal overlap with road or junction polygons', () => {
  const surfaces = [...world.metadata.roadPolygons, ...world.metadata.junctionPolygons];
  for (const triangle of world.metadata.waterTriangles) {
    const minX = Math.min(...triangle.map(p => p[0])), maxX = Math.max(...triangle.map(p => p[0]));
    const minZ = Math.min(...triangle.map(p => p[2])), maxZ = Math.max(...triangle.map(p => p[2]));
    for (const { polygon } of surfaces) {
      if (polygon.every(p => p[0] < minX) || polygon.every(p => p[0] > maxX) ||
        polygon.every(p => p[2] < minZ) || polygon.every(p => p[2] > maxZ)) continue;
      if (overlap(polygon, triangle)) {
        const roadY = Math.min(...polygon.map(p => p[1]));
        const waterY = Math.max(...triangle.map(p => p[1]));
        assert.ok(roadY > waterY + 0.1, 'water intersects the road surface');
      }
    }
  }
});

test('mapped roundabouts and priority junctions carry their markings', () => {
  assert.ok(world.meshes.roundaboutMarking.indices.length > 0);
  assert.ok(world.meshes.giveWay.indices.length > 0);
  assert.ok(world.meshes.marking.indices.length > 0);
  assert.ok(world.metadata.junctionPolygons.some(item => item.controlType === 'roundabout'));
  assert.equal(world.metadata.roundaboutRings.length, 1);
});
