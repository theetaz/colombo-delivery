import { readFileSync } from 'node:fs';
import { nearestRoadPoint, surfaceAt, heightAt, edgeDistance } from '../viewer/src/ride/route/corridor.js';

const corridor = JSON.parse(readFileSync(new URL('./corridor.json', import.meta.url)));
let seed = 123456789;
const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
const points = Array.from({ length: 100000 }, () => {
  const road = corridor.roads[Math.floor(random() * corridor.roads.length)];
  const point = road.centerline[Math.floor(random() * road.centerline.length)];
  return { x: point[0] + (random() - 0.5) * 16, z: point[2] + (random() - 0.5) * 16 };
});

for (const [name, query] of Object.entries({ nearestRoadPoint, surfaceAt, heightAt, edgeDistance })) {
  query(corridor, points[0]);
  let checksum = 0;
  const start = process.hrtime.bigint();
  for (const point of points) {
    const value = query(corridor, point);
    checksum += typeof value === 'number' ? value : typeof value === 'string' ? value.length : value?.distanceAlong ?? 0;
  }
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  console.log(`${name}: ${elapsedMs.toFixed(2)} ms / 100000 queries = ${(elapsedMs / 100).toFixed(3)} µs/query; checksum ${checksum.toFixed(2)}`);
}
