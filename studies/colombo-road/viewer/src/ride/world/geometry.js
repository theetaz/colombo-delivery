const KERB_HEIGHT_M = 0.12;
const terrainCache = new WeakMap();
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const distance = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const interpolate = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const lifted = (p, h) => [p[0], p[1] + h, p[2]];

function builder() {
  const positions = [], uvs = [], indices = [];
  function vertex(p, u, v) {
    const index = positions.length / 3;
    positions.push(...p);
    uvs.push(u, v);
    return index;
  }
  return {
    triangle(a, b, c) {
      indices.push(vertex(a, 0, 0), vertex(b, 1, 0), vertex(c, 0, 1));
    },
    quad(a, b, c, d, u0 = 0, u1 = 1, v0 = 0, v1 = 1) {
      const i = vertex(a, u0, v0), j = vertex(b, u1, v0);
      const k = vertex(c, u1, v1), l = vertex(d, u0, v1);
      indices.push(i, j, k, i, k, l);
    },
    finish() {
      return { positions: new Float32Array(positions), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) };
    }
  };
}

export function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a[2] > point.z) !== (b[2] > point.z) &&
      point.x < (b[0] - a[0]) * (point.z - a[2]) / (b[2] - a[2]) + a[0]) inside = !inside;
  }
  return inside;
}

function terrainIndex(context) {
  let index = terrainCache.get(context);
  if (index) return index;
  const samples = new Map();
  const xs = new Set(), zs = new Set();
  for (const [x, north, elevation] of context.terrain_samples || []) {
    samples.set(x + ',' + -north, elevation);
    xs.add(x);
    zs.add(-north);
  }
  index = { samples, xs: [...xs].sort((a, b) => a - b), zs: [...zs].sort((a, b) => a - b) };
  terrainCache.set(context, index);
  return index;
}
function interval(sorted, n) {
  if (sorted.length < 2) return [sorted[0] || 0, sorted[0] || 0];
  let lo = 0, hi = sorted.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < n) lo = mid;
    else hi = mid;
  }
  if (n <= sorted[0]) return sorted.slice(0, 2);
  if (n >= sorted.at(-1)) return sorted.slice(-2);
  return [sorted[lo], sorted[hi]];
}
export function sampleTerrainHeight(context, x, z) {
  const { samples, xs, zs } = terrainIndex(context);
  const [x0, x1] = interval(xs, x), [z0, z1] = interval(zs, z);
  const a = samples.get(x0 + ',' + z0), b = samples.get(x1 + ',' + z0);
  const c = samples.get(x0 + ',' + z1), d = samples.get(x1 + ',' + z1);
  const found = [a, b, c, d].filter(Number.isFinite);
  if (!found.length) return 0;
  if (found.length < 4) return found.reduce((p, q) => p + q, 0) / found.length;
  const tx = clamp((x - x0) / (x1 - x0 || 1), 0, 1), tz = clamp((z - z0) / (z1 - z0 || 1), 0, 1);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

function lineLength(line) {
  let sum = 0;
  for (let i = 1; i < line.length; i++) sum += distance(line[i - 1], line[i]);
  return sum;
}
function stationAt(road, boundary, along) {
  const line = road.centerline;
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const step = distance(line[i - 1], line[i]);
    if (walked + step >= along || i === line.length - 1) {
      const t = clamp((along - walked) / (step || 1), 0, 1);
      return {
        center: interpolate(line[i - 1], line[i], t),
        left: interpolate(boundary.left_kerb[i - 1], boundary.left_kerb[i], t),
        right: interpolate(boundary.right_kerb[i - 1], boundary.right_kerb[i], t),
        outerLeft: interpolate(boundary.left_pavement_outer[i - 1], boundary.left_pavement_outer[i], t),
        outerRight: interpolate(boundary.right_pavement_outer[i - 1], boundary.right_pavement_outer[i], t),
        along
      };
    }
    walked += step;
  }
  return null;
}
function stations(road, boundary, start, end) {
  if (end <= start + 0.01) return [];
  const alongs = [start];
  let walked = 0;
  for (let i = 1; i < road.centerline.length; i++) {
    walked += distance(road.centerline[i - 1], road.centerline[i]);
    if (walked > start + 0.01 && walked < end - 0.01) alongs.push(walked);
  }
  alongs.push(end);
  return alongs.map(along => stationAt(road, boundary, along));
}
function collision(a, b, kind, height, roadId) {
  return { a, b, kind, height, roadId };
}
function line(builder, a, b, width = 0.1, height = 0.018) {
  const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
  if (length < 0.02) return;
  const ox = -dz / length * width / 2, oz = dx / length * width / 2;
  builder.quad(
    [a[0] + ox, a[1] + height, a[2] + oz],
    [b[0] + ox, b[1] + height, b[2] + oz],
    [b[0] - ox, b[1] + height, b[2] - oz],
    [a[0] - ox, a[1] + height, a[2] - oz],
    0, length, 0, width
  );
}
function dashed(builder, a, b, width = 0.12, dash = 2, gap = 3, along = 0) {
  const length = distance(a, b);
  if (length < 0.02) return;
  const period = dash + gap;
  for (let start = Math.floor(along / period) * period - along; start < length; start += period) {
    const first = interpolate(a, b, Math.max(0, start) / length);
    const last = interpolate(a, b, Math.min(length, start + dash) / length);
    if (start + dash <= 0 || start >= length) continue;
    line(builder, first, last, width);
  }
}
function offsetPoint(center, across, fraction) {
  return interpolate(center, across, fraction);
}
function contextTriangles(context, name, bounds, mesh, offset) {
  const vertices = context.meshes?.[name]?.vertices || [], triangles = [];
  for (let i = 0; i + 2 < vertices.length; i += 3) {
    const triangle = vertices.slice(i, i + 3).map(([x, north, y]) => [x, y + offset, -north]);
    if (Math.max(...triangle.map(p => p[0])) < bounds.minX ||
      Math.min(...triangle.map(p => p[0])) > bounds.maxX ||
      Math.max(...triangle.map(p => p[2])) < bounds.minZ ||
      Math.min(...triangle.map(p => p[2])) > bounds.maxZ) continue;
    mesh.triangle(...triangle);
    triangles.push(triangle);
  }
  return triangles;
}
function outline(triangles) {
  const edges = new Map();
  for (const tri of triangles) for (let i = 0; i < 3; i++) {
    const a = tri[i], b = tri[(i + 1) % 3];
    const ka = a[0].toFixed(3) + ',' + a[2].toFixed(3);
    const kb = b[0].toFixed(3) + ',' + b[2].toFixed(3);
    const id = ka < kb ? ka + '|' + kb : kb + '|' + ka;
    const old = edges.get(id);
    if (old) old.count++;
    else edges.set(id, { a, b, count: 1 });
  }
  return [...edges.values()].filter(edge => edge.count === 1)
    .map(edge => collision(edge.a, edge.b, 'lake', 2, null));
}
function triangleContains(x, z, triangle) {
  const [a, b, c] = triangle;
  const d1 = (x - b[0]) * (a[2] - b[2]) - (a[0] - b[0]) * (z - b[2]);
  const d2 = (x - c[0]) * (b[2] - c[2]) - (b[0] - c[0]) * (z - c[2]);
  const d3 = (x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2]);
  return !(d1 < 0 || d2 < 0 || d3 < 0) || !(d1 > 0 || d2 > 0 || d3 > 0);
}
function roadHeightIndex(roads) {
  const cells = new Map(), size = 20;
  for (const road of roads) for (const point of road.centerline) {
    const key = Math.floor(point[0] / size) + ',' + Math.floor(point[2] / size);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push({ point, road });
  }
  return { cells, size };
}
function groundHeight(context, roadIndex, x, z) {
  const regional = sampleTerrainHeight(context, x, z);
  const { cells, size } = roadIndex, cx = Math.floor(x / size), cz = Math.floor(z / size);
  let nearest = null, nearestDistance = Infinity;
  for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
    for (const candidate of cells.get(ix + ',' + iz) || []) {
      const d = Math.hypot(x - candidate.point[0], z - candidate.point[2]);
      if (d < nearestDistance) { nearest = candidate; nearestDistance = d; }
    }
  }
  if (!nearest || nearest.road.bridge) return regional - 0.08;
  const edge = nearest.road.carriageway_width_m / 2 + nearest.road.pavement_width_m;
  const distanceFromEdge = nearestDistance - edge;
  if (distanceFromEdge >= 8) return regional - 0.08;
  const roadGround = nearest.point[1] - 0.16;
  if (distanceFromEdge <= 0) return roadGround;
  const factor = distanceFromEdge / 8;
  return roadGround * (1 - factor) + (regional - 0.08) * factor;
}
function sideAt(station, opposite) {
  return distance(station.left, opposite) < distance(station.right, opposite) ? station.left : station.right;
}
function nearestOpposite(road, station, candidates) {
  const a = road.centerline[0], b = road.centerline.at(-1);
  const ax = b[0] - a[0], az = b[2] - a[2], al = Math.hypot(ax, az);
  let best = null, bestDistance = 22;
  for (const other of candidates) {
    if (other === road || other.name !== road.name || other.direction !== 'forward' || other.bridge !== road.bridge) continue;
    const c = other.centerline[0], d = other.centerline.at(-1);
    const bx = d[0] - c[0], bz = d[2] - c[2], bl = Math.hypot(bx, bz);
    if ((ax * bx + az * bz) / (al * bl || 1) > -0.75) continue;
    for (let i = 1; i < other.centerline.length; i++) {
      const p = other.centerline[i - 1], q = other.centerline[i];
      const dx = q[0] - p[0], dz = q[2] - p[2];
      const t = clamp(((station.center[0] - p[0]) * dx + (station.center[2] - p[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const hit = interpolate(p, q, t), gap = distance(hit, station.center);
      if (gap < bestDistance) { bestDistance = gap; best = { road: other, point: hit, gap }; }
    }
  }
  return best;
}

export function generateWorld(corridor, context, { margin = 80 } = {}) {
  const names = ['asphalt', 'pavement', 'kerb', 'marking', 'giveWay', 'roundaboutMarking',
    'medianGrass', 'medianPaved', 'bridge', 'parapet', 'terrain', 'park', 'water', 'shoreline'];
  const groups = Object.fromEntries(names.map(name => [name, builder()]));
  const metadata = {
    roadPolygons: [], pavementPolygons: [], junctionPolygons: [], medianPolygons: [],
    kerbSegments: [], droppedKerbSegments: [], wallSegments: [], shorelineSegments: [],
    waterTriangles: [], bridges: [], roadStations: [], roundaboutRings: [], kerbHeight: KERB_HEIGHT_M
  };
  const roads = corridor.roads;
  const boulevard = roads.filter(road => road.name === 'D. R. Wijewardene Mawatha' && road.direction === 'forward');
  const roadIndex = roadHeightIndex(roads);
  const boundaries = new Map(corridor.boundaries.map(item => [item.road_id, item]));
  const nodes = new Map(corridor.junctions.map(item => [String(item.node_id), item]));
  const minX = Math.min(...roads.flatMap(road => road.centerline.map(p => p[0])));
  const maxX = Math.max(...roads.flatMap(road => road.centerline.map(p => p[0])));
  const minZ = Math.min(...roads.flatMap(road => road.centerline.map(p => p[2])));
  const maxZ = Math.max(...roads.flatMap(road => road.centerline.map(p => p[2])));
  const bounds = { minX: minX - margin, maxX: maxX + margin, minZ: minZ - margin, maxZ: maxZ + margin };
  metadata.bounds = bounds;
  const records = new Map();
  for (const road of roads) {
    const boundary = boundaries.get(road.id);
    if (!boundary) continue;
    const length = lineLength(road.centerline);
    const startNode = nodes.get(String(road.from_node_id)), endNode = nodes.get(String(road.to_node_id));
    const start = startNode ? Math.min(startNode.radius_m, length / 2 - 0.01) : 0;
    const end = endNode ? Math.min(endNode.radius_m, length / 2 - 0.01) : 0;
    const path = stations(road, boundary, start, length - end);
    const record = { roadId: road.id, start, end: length - end, stations: path };
    records.set(road.id, record);
    metadata.roadStations.push(record);
    if (road.bridge) metadata.bridges.push({
      roadId: road.id, osmWayId: road.osm_way_id,
      height: road.deck_approach_height_m, assumption: road.deck_assumption
    });
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      let medianSide = null;
      if (boulevard.includes(road)) {
        const mid = { center: interpolate(a.center, b.center, 0.5),
          left: interpolate(a.left, b.left, 0.5), right: interpolate(a.right, b.right, 0.5) };
        const opposite = nearestOpposite(road, mid, boulevard);
        if (opposite) {
          const gap = opposite.gap - road.carriageway_width_m / 2 - opposite.road.carriageway_width_m / 2;
          if (gap >= 0.4 && gap <= 12)
            medianSide = distance(mid.left, opposite.point) < distance(mid.right, opposite.point) ? 'Left' : 'Right';
        }
      }
      const polygon = [a.left, a.right, b.right, b.left];
      metadata.roadPolygons.push({ roadId: road.id, polygon, bridge: road.bridge });
      (road.bridge ? groups.bridge : groups.asphalt).quad(
        a.left, a.right, b.right, b.left,
        0, road.carriageway_width_m, a.along, b.along
      );
      for (const side of ['Left', 'Right']) {
        const edge = side === 'Left' ? 'left' : 'right';
        const outer = side === 'Left' ? 'outerLeft' : 'outerRight';
        const kerbA = a[edge], kerbB = b[edge], outerA = a[outer], outerB = b[outer];
        if (side !== medianSide) {
          metadata.pavementPolygons.push({ roadId: road.id, polygon: [kerbA, outerA, outerB, kerbB].map(p => lifted(p, KERB_HEIGHT_M)) });
          groups.pavement.quad(lifted(kerbA, KERB_HEIGHT_M), lifted(outerA, KERB_HEIGHT_M),
            lifted(outerB, KERB_HEIGHT_M), lifted(kerbB, KERB_HEIGHT_M),
            0, road.pavement_width_m, a.along, b.along);
        }
        groups.kerb.quad(kerbA, lifted(kerbA, KERB_HEIGHT_M),
          lifted(kerbB, KERB_HEIGHT_M), kerbB, 0, KERB_HEIGHT_M, a.along, b.along);
        metadata.kerbSegments.push(collision(kerbA, kerbB, 'kerb', KERB_HEIGHT_M, road.id));
        if (road.bridge) {
          groups.parapet.quad(lifted(outerA, KERB_HEIGHT_M), lifted(outerA, 0.97),
            lifted(outerB, 0.97), lifted(outerB, KERB_HEIGHT_M));
          metadata.wallSegments.push(collision(outerA, outerB, 'wall', 0.85, road.id));
        }
        line(groups.marking, offsetPoint(kerbA, a.center, 0.12), offsetPoint(kerbB, b.center, 0.12));
      }
      const lanes = Math.max(1, road.lanes || 1);
      for (let lane = 1; lane < lanes; lane++) {
        const fraction = lane / lanes;
        dashed(groups.marking,
          interpolate(a.left, a.right, fraction),
          interpolate(b.left, b.right, fraction), 0.12, 2, 3, a.along);
      }
      if (road.direction === 'both' && lanes > 1) {
        line(groups.marking, a.center, b.center, 0.08);
      }
    }
    for (const [junction, atStart] of [[startNode, true], [endNode, false]]) {
      if (!junction || !path.length) continue;
      const station = path[atStart ? 0 : path.length - 1];
      metadata.droppedKerbSegments.push(collision(station.left, station.right, 'droppedKerb', 0, road.id));
      if (junction.control_type === 'priority')
        dashed(groups.giveWay, station.left, station.right, 0.22, 0.5, 0.35);
    }
  }
  for (const junction of corridor.junctions) {
    const points = [];
    for (const arm of junction.arms) {
      if (!arm.included) continue;
      const road = roads.find(item => item.id === arm.road_id), record = records.get(arm.road_id);
      if (!road || !record?.stations.length) continue;
      const atStart = String(road.from_node_id) === String(junction.node_id);
      const atEnd = String(road.to_node_id) === String(junction.node_id);
      if (!atStart && !atEnd) continue;
      const station = record.stations[atStart ? 0 : record.stations.length - 1];
      points.push(station.left, station.right);
    }
    if (points.length < 3) continue;
    points.sort((a, b) => Math.atan2(a[2] - junction.position[2], a[0] - junction.position[0]) -
      Math.atan2(b[2] - junction.position[2], b[0] - junction.position[0]));
    const polygon = points.filter((p, i) => i === 0 || distance(p, points[i - 1]) > 0.05);
    if (polygon.length < 3) continue;
    metadata.junctionPolygons.push({ nodeId: junction.node_id, polygon: polygon.map(p => lifted(p, 0.004)), controlType: junction.control_type });
    const center = [junction.position[0], junction.position[1] + 0.004, junction.position[2]];
    for (let i = 0; i < polygon.length; i++)
      groups.asphalt.triangle(center, lifted(polygon[i], 0.004), lifted(polygon[(i + 1) % polygon.length], 0.004));
  }
  const roundaboutGroups = new Map();
  for (const junction of corridor.junctions.filter(item => item.control_type === 'roundabout')) {
    const wayIds = new Set(junction.arms.map(arm => roads.find(road => road.id === arm.road_id)?.osm_way_id).filter(Boolean));
    for (const wayId of wayIds) {
      const matched = junction.arms.filter(arm => roads.find(road => road.id === arm.road_id)?.osm_way_id === wayId);
      if (matched.length < 2) continue;
      if (!roundaboutGroups.has(wayId)) roundaboutGroups.set(wayId, []);
      roundaboutGroups.get(wayId).push(junction.position);
    }
  }
  for (const [wayId, positions] of roundaboutGroups) {
    if (positions.length < 4) continue;
    const center = [positions.reduce((sum, p) => sum + p[0], 0) / positions.length,
      positions.reduce((sum, p) => sum + p[1], 0) / positions.length,
      positions.reduce((sum, p) => sum + p[2], 0) / positions.length];
    const ordered = [...positions].sort((a, b) => Math.atan2(a[2] - center[2], a[0] - center[0]) -
      Math.atan2(b[2] - center[2], b[0] - center[0]));
    const points = ordered.map(p => {
      const radius = distance(p, center), inset = Math.min(1.2, radius * 0.3);
      return interpolate(p, center, inset / radius);
    });
    metadata.roundaboutRings.push({ osmWayId: wayId, center, points });
    for (let i = 0; i < points.length; i++) line(groups.roundaboutMarking, points[i], points[(i + 1) % points.length], 0.12);
  }
  // Median strips use the measured gap between opposite one-way carriageways.
  for (const road of boulevard) {
    const path = records.get(road.id)?.stations || [];
    for (let i = 1; i < path.length; i += 4) {
      const a = path[i - 1], b = path[Math.min(i + 3, path.length - 1)];
      const opA = nearestOpposite(road, a, boulevard), opB = nearestOpposite(road, b, boulevard);
      if (!opA || !opB || opA.road !== opB.road || road.id > opA.road.id) continue;
      const nearA = sideAt(a, opA.point), nearB = sideAt(b, opB.point);
      const half = opA.road.carriageway_width_m / 2;
      const farA = interpolate(opA.point, a.center, half / opA.gap);
      const farB = interpolate(opB.point, b.center, half / opB.gap);
      const gap = Math.min(distance(nearA, farA), distance(nearB, farB));
      if (gap < 0.4 || gap > 12) continue;
      const polygon = [nearA, farA, farB, nearB], kind = gap > 1.5 ? 'grass' : 'paved';
      metadata.medianPolygons.push({ polygon: polygon.map(p => lifted(p, 0.03)), kind, width: gap, roadIds: [road.id, opA.road.id] });
      groups[kind === 'grass' ? 'medianGrass' : 'medianPaved'].quad(lifted(nearA, 0.03), lifted(farA, 0.03),
        lifted(farB, 0.03), lifted(nearB, 0.03), 0, gap, a.along, b.along);
    }
  }
  contextTriangles(context, 'parks', bounds, groups.park, 0.015);
  metadata.waterTriangles = contextTriangles(context, 'water', bounds, groups.water, 0.015);
  metadata.shorelineSegments = outline(metadata.waterTriangles);
  for (const edge of metadata.shorelineSegments) line(groups.shoreline, edge.a, edge.b, 0.35, 0.025);
  const waterCells = new Map(), waterCellSize = 40;
  for (const triangle of metadata.waterTriangles) {
    const minX = Math.floor(Math.min(...triangle.map(p => p[0])) / waterCellSize);
    const maxX = Math.floor(Math.max(...triangle.map(p => p[0])) / waterCellSize);
    const minZ = Math.floor(Math.min(...triangle.map(p => p[2])) / waterCellSize);
    const maxZ = Math.floor(Math.max(...triangle.map(p => p[2])) / waterCellSize);
    for (let x = minX; x <= maxX; x++) for (let z = minZ; z <= maxZ; z++) {
      const key = x + ',' + z;
      if (!waterCells.has(key)) waterCells.set(key, []);
      waterCells.get(key).push(triangle);
    }
  }
  const waterAt = (x, z) => (waterCells.get(Math.floor(x / waterCellSize) + ',' + Math.floor(z / waterCellSize)) || [])
    .some(triangle => triangleContains(x, z, triangle));
  const shorelineCells = new Set(), step = 10;
  for (const edge of metadata.shorelineSegments) {
    const minX = Math.floor((Math.min(edge.a[0], edge.b[0]) - step) / step);
    const maxX = Math.floor((Math.max(edge.a[0], edge.b[0]) + step) / step);
    const minZ = Math.floor((Math.min(edge.a[2], edge.b[2]) - step) / step);
    const maxZ = Math.floor((Math.max(edge.a[2], edge.b[2]) + step) / step);
    for (let ix = minX; ix <= maxX; ix++) for (let iz = minZ; iz <= maxZ; iz++) shorelineCells.add(ix + ',' + iz);
  }
  const groundCache = new Map();
  const sampledGround = (x, z) => {
    const key = x + ',' + z;
    if (!groundCache.has(key)) groundCache.set(key, groundHeight(context, roadIndex, x, z));
    return groundCache.get(key);
  };
  const groundQuad = (x, z, size) => groups.terrain.quad(
    [x, sampledGround(x, z), z],
    [x + size, sampledGround(x + size, z), z],
    [x + size, sampledGround(x + size, z + size), z + size],
    [x, sampledGround(x, z + size), z + size],
    x, x + size, z, z + size
  );
  for (let x = Math.floor(bounds.minX / step) * step; x < bounds.maxX; x += step)
    for (let z = Math.floor(bounds.minZ / step) * step; z < bounds.maxZ; z += step) {
      if (shorelineCells.has(Math.floor(x / step) + ',' + Math.floor(z / step))) {
        const fine = step / 4;
        for (let ix = 0; ix < 4; ix++) for (let iz = 0; iz < 4; iz++) {
          const sx = x + ix * fine, sz = z + iz * fine;
          if (!waterAt(sx + fine / 2, sz + fine / 2)) groundQuad(sx, sz, fine);
        }
      } else if (!waterAt(x + step / 2, z + step / 2)) groundQuad(x, z, step);
    }
  const meshes = Object.fromEntries(Object.entries(groups).map(([name, group]) => [name, group.finish()]));
  const stats = {
    triangles: Object.values(meshes).reduce((sum, mesh) => sum + mesh.indices.length / 3, 0),
    drawCalls: Object.values(meshes).filter(mesh => mesh.indices.length).length,
    roadSegments: metadata.roadPolygons.length,
    junctionFills: metadata.junctionPolygons.length,
    medians: metadata.medianPolygons.length,
    bridges: metadata.bridges.length
  };
  return { meshes, metadata, stats };
}
