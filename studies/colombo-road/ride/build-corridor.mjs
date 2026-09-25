import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const district = path.resolve(here, '..');
const maps = path.resolve(district, '../../docs/ride/maps');
const sourceNames = ['road-network.json', 'roads.geojson', 'manifest.json'];
const pavementWidth = 1.8;
const serviceConnectorId = '1245423506:0:f';
const serviceConnectorReason = 'short connector completing the Beira Lake circuit; flagged for human cycling review';
const round = value => Math.round(value * 1e6) / 1e6;
const physicalId = edge => edge.id.slice(0, edge.id.lastIndexOf(':'));
const planPoint = point => [point[0], -point[2]];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const escapeXml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function sourceWayLength(road) {
  const lines = road.geometry_local_xy.type === 'LineString' ? [road.geometry_local_xy.coordinates] : road.geometry_local_xy.coordinates;
  return lines.reduce((sum, line) => sum + line.slice(1).reduce((length, point, index) => length + Math.hypot(point[0] - line[index][0], point[1] - line[index][1]), 0), 0);
}

function roadExclusion(road, edge, allowShortBridge = false, allowServiceConnector = false) {
  const tags = road.tags;
  if (edge.tunnel || road.tunnel) return 'tunnel excluded';
  if (edge.bridge || road.bridge) {
    if (!allowShortBridge) return 'bridge deck elevation unresolved';
    if (road.layer > 1 || edge.layer > 1 || road.layer < 0 || edge.layer < 0) return 'multi-level bridge excluded';
    if (sourceWayLength(road) > 80) return 'bridge longer than 80 m';
  } else if (edge.layer !== 0 || road.layer !== 0) return 'non-zero layer excluded';
  if (allowShortBridge && ['footway', 'path', 'pedestrian', 'steps', 'cycleway'].includes(road.highway)) return 'non-road path excluded';
  if (allowShortBridge && road.highway.endsWith('_link')) return 'service or slip road';
  if (['motorway', 'motorway_link'].includes(road.highway)) return 'motorway class';
  if (road.highway === 'service' && !allowServiceConnector) return 'service or slip road';
  if (['primary_link', 'secondary_link', 'tertiary_link', 'trunk_link'].includes(road.highway)) return 'service or slip road';
  if (tags.bicycle === 'no' || tags.access === 'no' || tags.access === 'private' || tags.vehicle === 'no' || tags.vehicle === 'private') return 'mapped bicycle or general access restriction';
  if (!edge.base_graph_eligible || !road.base_graph_eligible) return 'base graph ineligible';
  return 'outside selected circuit';
}

function offsetLine(centerline, offset) {
  const a = centerline[0];
  const b = centerline.at(-1);
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const length = Math.hypot(dx, dz);
  const nx = dz / length;
  const nz = -dx / length;
  return centerline.map(([x, y, z]) => [round(x + nx * offset), y, round(z + nz * offset)]);
}

function buildRoad(edge, road, nodes, allowShortBridge = false, edgesById, serviceException = false) {
  const forward = edge.id.endsWith(':f');
  const from = nodes.get(forward ? edge.from : edge.to);
  const to = nodes.get(forward ? edge.to : edge.from);
  const geometry = road.geometry_local_xy;
  if (geometry.type !== 'LineString') throw new Error(`Selected way ${road.id} must have one source line`);
  const index = Number(edge.id.split(':')[1]);
  const matches = (a, b) => a && b && Math.hypot(a[0] - from.position[0], a[1] + from.position[2]) <= 0.01 && Math.hypot(b[0] - to.position[0], b[1] + to.position[2]) <= 0.01;
  let sourceFrom = geometry.coordinates[index];
  let sourceTo = geometry.coordinates[index + 1];
  if (!matches(sourceFrom, sourceTo)) {
    const localIndex = geometry.coordinates.findIndex((point, position) => matches(point, geometry.coordinates[position + 1]));
    sourceFrom = geometry.coordinates[localIndex];
    sourceTo = geometry.coordinates[localIndex + 1];
  }
  if (!matches(sourceFrom, sourceTo)) {
    throw new Error(`Graph edge ${edge.id} does not match source way geometry`);
  }
  const length = distance(from.position, to.position);
  if (length <= 0) throw new Error(`Zero-length source edge ${edge.id}`);
  const steps = Math.ceil(length / 2);
  const centerline = Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps;
    return from.position.map((value, axis) => round(value + (to.position[axis] - value) * t));
  });
  let approachHeight;
  if (allowShortBridge && road.bridge) {
    const first = edgesById.get(`${road.id}:0:f`) || edgesById.get(`${road.id}:0:r`);
    if (!first) throw new Error(`Bridge ${road.id} has no first source edge`);
    const firstNode = first.id.endsWith(':f') ? first.from : first.to;
    approachHeight = nodes.get(firstNode).position[1];
    for (const point of centerline) point[1] = round(approachHeight);
  }
  return {
    id: physicalId(edge),
    osm_way_id: road.id,
    from_node_id: from.id,
    to_node_id: to.id,
    name: road.name,
    class: road.highway,
    direction: road.direction,
    lanes: road.lanes,
    carriageway_width_m: road.width_m,
    carriageway_width_source: road.width_source,
    pavement_width_m: pavementWidth,
    pavement_width_source: 'Design default: 1.8 m per side; no surveyed pavement widths in snapshot',
    bridge: road.bridge,
    tunnel: road.tunnel,
    layer: road.layer,
    ...(allowShortBridge && road.bridge ? { deck_assumption: 'flat deck at approach height', deck_approach_height_m: round(approachHeight) } : {}),
    ...(allowShortBridge && road.highway === 'trunk' ? { cycling_review_required: true } : {}),
    ...(serviceException ? {
      service_connector_exception: true,
      service_connector_source_edge_id: edge.id,
      service_connector_exception_reason: serviceConnectorReason,
      review_flags: ['service_connector'],
      source_way_length_m: round(sourceWayLength(road)),
      source_way_length_source: 'road-network.json geometry_local_xy',
    } : {}),
    length_m: round(length),
    centerline,
  };
}

function buildCandidate(id, selection, input) {
  const { network, manifest, hashes, contextHash, roadsById, nodesById, edgesById, incident, roundaboutIds } = input;
  const expanded = ['D', 'E', 'F'].includes(id);
  const serviceDeclarations = selection.allowed_service_edges || [];
  const serviceExceptions = new Set(serviceDeclarations.map(entry => entry.edge_id));
  if (!expanded && serviceExceptions.size) throw new Error(`${id}: service exceptions are only available for new candidates`);
  if (serviceDeclarations.length > 1 || serviceExceptions.size !== serviceDeclarations.length) throw new Error(`${id}: more than one service connector exception`);
  for (const declaration of serviceDeclarations) {
    if (declaration.edge_id !== serviceConnectorId || declaration.reason !== serviceConnectorReason) throw new Error(`${id}: invalid service connector declaration`);
  }
  for (const edgeId of serviceExceptions) {
    const edge = edgesById.get(edgeId);
    if (edgeId !== serviceConnectorId || !edge || roadsById.get(edge.way_id).highway !== 'service' || !selection.edge_ids.includes(edgeId)) throw new Error(`${id}: invalid service connector exception ${edgeId}`);
    if (distance(nodesById.get(edge.from).position, nodesById.get(edge.to).position) > 10) throw new Error(`${id}: service connector exceeds 10 m`);
  }
  const traversal = [];
  const selected = new Map();
  let previousTo;
  for (const edgeId of selection.edge_ids) {
    const edge = edgesById.get(edgeId);
    if (!edge) throw new Error(`Unknown selected edge ${edgeId}`);
    const sourceRoad = roadsById.get(edge.way_id);
    const reason = roadExclusion(sourceRoad, edge, expanded, serviceExceptions.has(edgeId));
    if (reason !== 'outside selected circuit') throw new Error(`${edgeId}: ${reason}`);
    if (previousTo && previousTo !== edge.from) throw new Error(`Open traversal before ${edgeId}`);
    previousTo = edge.to;
    const roadId = physicalId(edge);
    if (selected.has(roadId)) throw new Error(`Repeated physical edge ${roadId}`);
    selected.set(roadId, buildRoad(edge, sourceRoad, nodesById, expanded, edgesById, serviceExceptions.has(edgeId)));
    traversal.push({ road_id: roadId, direction: edgeId.endsWith(':f') ? 'forward' : 'backward', from_node_id: edge.from, to_node_id: edge.to });
  }
  if (traversal[0].from_node_id !== previousTo) throw new Error(`Candidate ${id} is not closed`);
  const circuitNodes = new Set(traversal.flatMap(item => [item.from_node_id, item.to_node_id]));
  const branches = [];
  if (expanded) {
    if ((selection.branches || []).length > 2) throw new Error(`${id}: more than two branches`);
    const branchNodes = new Set();
    for (const branch of selection.branches || []) {
      if (!branch.edge_ids?.length) throw new Error(`${id}: empty branch`);
      const outward = [];
      let length = 0;
      for (const edgeId of branch.edge_ids) {
        const edge = edgesById.get(edgeId);
        if (!edge) throw new Error(`${id}: unknown branch edge ${edgeId}`);
        const reverse = edgesById.get(`${physicalId(edge)}:${edgeId.endsWith(':f') ? 'r' : 'f'}`);
        if (!reverse || reverse.from !== edge.to || reverse.to !== edge.from || !reverse.base_graph_eligible) throw new Error(`${id}: branch is not two-way at ${edgeId}`);
        const sourceRoad = roadsById.get(edge.way_id);
        const reason = roadExclusion(sourceRoad, edge, true);
        if (reason !== 'outside selected circuit') throw new Error(`${id}: ${edgeId}: ${reason}`);
        if (outward.length && outward.at(-1).to_node_id !== edge.from) throw new Error(`${id}: branch gap at ${edgeId}`);
        if (!outward.length && !circuitNodes.has(edge.from)) throw new Error(`${id}: branch does not attach to circuit`);
        if (selected.has(physicalId(edge))) throw new Error(`${id}: branch repeats selected road ${edgeId}`);
        const built = buildRoad(edge, sourceRoad, nodesById, true, edgesById);
        selected.set(built.id, built);
        length += built.length_m;
        outward.push({ road_id: built.id, direction: edgeId.endsWith(':f') ? 'forward' : 'backward', from_node_id: edge.from, to_node_id: edge.to });
        if (circuitNodes.has(edge.to) || branchNodes.has(edge.to)) throw new Error(`${id}: branch rejoins included network at ${edge.to}`);
        branchNodes.add(edge.to);
      }
      if (length > 400) throw new Error(`${id}: branch longer than 400 m`);
      branches.push({ outward_traversal: outward, length_m: round(length), attachment_node_id: outward[0].from_node_id, terminal_node_id: outward.at(-1).to_node_id });
    }
  }
  for (const restriction of network.turn_restrictions) {
    const from = restriction.members.find(member => member.role === 'from')?.ref?.toString();
    const via = restriction.members.find(member => member.role === 'via')?.ref?.toString();
    const to = restriction.members.find(member => member.role === 'to')?.ref?.toString();
    for (let index = 0; index < traversal.length; index++) {
      const incoming = traversal[index];
      const outgoing = traversal[(index + 1) % traversal.length];
      if (incoming.to_node_id === via && selected.get(incoming.road_id).osm_way_id === from && selected.get(outgoing.road_id).osm_way_id === to) {
        throw new Error(`Candidate ${id} traverses turn restriction ${restriction.id}`);
      }
    }
  }
  if (expanded) {
    const prohibitedTurn = (incoming, outgoing) => network.turn_restrictions.some(restriction => {
      if (!restriction.tags.restriction?.startsWith('no_')) return false;
      const from = String(restriction.members.find(member => member.role === 'from')?.ref);
      const via = String(restriction.members.find(member => member.role === 'via')?.ref);
      const to = String(restriction.members.find(member => member.role === 'to')?.ref);
      return incoming.to === via && incoming.way_id === from && outgoing.way_id === to;
    });
    for (const branch of selection.branches || []) {
      const outward = branch.edge_ids.map(edgeId => edgesById.get(edgeId));
      const inward = branch.edge_ids.toReversed().map(edgeId => edgesById.get(`${physicalId(edgesById.get(edgeId))}:${edgeId.endsWith(':f') ? 'r' : 'f'}`));
      const pairs = [...outward.map((edge, index) => [edge, outward[index + 1]]), [outward.at(-1), inward[0]], ...inward.map((edge, index) => [edge, inward[index + 1]])].filter(([, next]) => next);
      if (pairs.some(([incoming, outgoing]) => prohibitedTurn(incoming, outgoing))) throw new Error(`${id}: branch traverses mapped turn restriction`);
      const attach = outward[0].from;
      const circuitIncoming = traversal.filter(item => item.to_node_id === attach).map(item => edgesById.get(selection.edge_ids[traversal.indexOf(item)]));
      const circuitOutgoing = traversal.filter(item => item.from_node_id === attach).map(item => edgesById.get(selection.edge_ids[traversal.indexOf(item)]));
      if (!circuitIncoming.some(edge => !prohibitedTurn(edge, outward[0])) || !circuitOutgoing.some(edge => !prohibitedTurn(inward.at(-1), edge))) throw new Error(`${id}: branch attachment restricted at ${attach}`);
    }
  }
  const selectedNodes = new Set([...circuitNodes, ...branches.flatMap(branch => branch.outward_traversal.flatMap(item => [item.from_node_id, item.to_node_id]))]);
  if (!expanded && selectedNodes.size !== traversal.length) throw new Error(`Candidate ${id} repeats a graph node`);
  if (expanded && (traversal.reduce((sum, item) => sum + selected.get(item.road_id).length_m, 0) < 2500 || traversal.reduce((sum, item) => sum + selected.get(item.road_id).length_m, 0) > 5000)) throw new Error(`${id}: main circuit length outside 2.5–5 km`);
  const roads = [...selected.values()].sort((a, b) => a.id.localeCompare(b.id, 'en'));
  const selectedIds = new Set(selected.keys());
  const controls = new Map(network.controls.filter(control => control.graph_node_id).map(control => [control.graph_node_id, control]));
  const junctions = [];
  const excludedMap = new Map();
  for (const nodeId of [...selectedNodes].sort((a, b) => a.localeCompare(b, 'en'))) {
    const physical = [...incident.get(nodeId).values()].sort((a, b) => physicalId(a).localeCompare(physicalId(b), 'en'));
    const control = controls.get(nodeId);
    const onRoundabout = physical.some(edge => roundaboutIds.has(edge.way_id));
    if (physical.length >= 3 || control || onRoundabout) {
      const position = nodesById.get(nodeId).position;
      const arms = physical.map(edge => {
        const other = nodesById.get(edge.from === nodeId ? edge.to : edge.from).position;
        return {
          road_id: physicalId(edge),
          outward_heading_rad: round(Math.atan2(other[2] - position[2], other[0] - position[0])),
          included: selectedIds.has(physicalId(edge)),
        };
      });
      const widest = Math.max(...physical.map(edge => roadsById.get(edge.way_id).width_m));
      junctions.push({
        node_id: nodeId,
        position,
        arms,
        control_type: control?.kind === 'traffic_signals' ? 'signal' : control?.kind === 'mini_roundabout' ? 'mini_roundabout' : onRoundabout ? 'roundabout' : control?.kind === 'crossing' ? 'crossing' : 'priority',
        radius_m: round(widest * 0.75 + 1.5),
        ...(expanded ? { significant: physical.filter(edge => ['tertiary', 'secondary', 'primary', 'trunk'].includes(roadsById.get(edge.way_id).highway)).length >= 3 || Boolean(control) } : {}),
      });
    }
    for (const edge of physical) {
      const roadId = physicalId(edge);
      if (selectedIds.has(roadId) || excludedMap.has(roadId)) continue;
      const sourceRoad = roadsById.get(edge.way_id);
      excludedMap.set(roadId, { road_id: roadId, osm_way_id: edge.way_id, name: sourceRoad.name, class: sourceRoad.highway, reason: roadExclusion(sourceRoad, edge, expanded) });
    }
  }
  if (expanded) {
    for (const wayId of new Set([...selected.values()].map(road => road.osm_way_id).filter(wayId => roundaboutIds.has(wayId)))) {
      const nodes = junctions.filter(junction => junction.arms.some(arm => arm.included && selected.get(arm.road_id)?.osm_way_id === wayId));
      const representative = nodes.find(junction => junction.significant) || nodes.find(junction => junction.arms.length >= 3) || nodes[0];
      if (representative) representative.significant = true;
    }
  }
  const junctionIds = new Set(junctions.map(junction => junction.node_id));
  const boundaries = roads.map(road => ({
    road_id: road.id,
    left_kerb: offsetLine(road.centerline, road.carriageway_width_m / 2),
    right_kerb: offsetLine(road.centerline, -road.carriageway_width_m / 2),
    left_pavement_outer: offsetLine(road.centerline, road.carriageway_width_m / 2 + road.pavement_width_m),
    right_pavement_outer: offsetLine(road.centerline, -road.carriageway_width_m / 2 - road.pavement_width_m),
    interrupted_at_start: junctionIds.has(road.from_node_id),
    interrupted_at_end: junctionIds.has(road.to_node_id),
  }));
  const excluded = [...excludedMap.values()].sort((a, b) => a.road_id.localeCompare(b.road_id, 'en'));
  const points = roads.flatMap(road => road.centerline);
  const count = type => junctions.filter(junction => junction.control_type === type).length;
  const totalLength = traversal.reduce((sum, item) => sum + selected.get(item.road_id).length_m, 0);
  const corridorLength = roads.reduce((sum, road) => sum + road.length_m, 0);
  const mainLength = roads.filter(road => ['primary', 'secondary', 'tertiary'].includes(road.class)).reduce((sum, road) => sum + road.length_m, 0);
  const trunkLength = roads.filter(road => road.class === 'trunk').reduce((sum, road) => sum + road.length_m, 0);
  const roundaboutWayCount = new Set(roads.map(road => road.osm_way_id).filter(wayId => roundaboutIds.has(wayId))).size;
  const bridgeWays = [...new Set(roads.filter(road => road.bridge).map(road => road.osm_way_id))];
  const bridgeLength = roads.filter(road => road.bridge).reduce((sum, road) => sum + road.length_m, 0);
  return {
    schema_version: 1,
    source_hashes: hashes,
    ...(expanded ? { context_hashes: { 'source/context.json': contextHash }, context_snapshot_date: '2026-09-05' } : {}),
    snapshot_date: '2026-09-14',
    candidate_id: id,
    label: selection.label,
    axes: network.axes,
    units: network.units,
    origin: 'Lotus Tower',
    origin_lon_lat: manifest.origin_lon_lat,
    pavement_default_m_per_side: pavementWidth,
    roads,
    traversal,
    ...(expanded ? { branches } : {}),
    junctions,
    boundaries,
    excluded,
    stats: {
      total_length_m: round(expanded ? corridorLength : totalLength),
      main_road_length_m: round(mainLength),
      main_road_share: round(mainLength / (expanded ? corridorLength : totalLength)),
      trunk_length_m: round(trunkLength),
      roundabout_way_count: roundaboutWayCount,
      ...(expanded ? {
        main_circuit_length_m: round(totalLength), branch_count: branches.length, branch_lengths_m: branches.map(branch => branch.length_m),
        corridor_length_m: round(corridorLength),
        bridge_way_count: bridgeWays.length, bridge_length_m: round(bridgeLength),
        trunk_share: round(trunkLength / corridorLength),
        service_connector_exception_length_m: round(roads.filter(road => road.service_connector_exception).reduce((sum, road) => sum + road.length_m, 0)),
        significant_junctions: junctions.filter(junction => junction.significant).length,
        multiarm_junctions: junctions.filter(junction => junction.arms.length >= 3).length,
      } : {}),
      junction_counts: { signal: count('signal'), roundabout: count('roundabout'), mini_roundabout: count('mini_roundabout'), crossing: count('crossing'), priority: count('priority') },
      excluded_touching_edge_count: excluded.length,
      bounds: {
        min_x: Math.min(...points.map(point => point[0])), max_x: Math.max(...points.map(point => point[0])),
        min_y: Math.min(...points.map(point => point[1])), max_y: Math.max(...points.map(point => point[1])),
        min_z: Math.min(...points.map(point => point[2])), max_z: Math.max(...points.map(point => point[2])),
      },
    },
  };
}

function svgMap(candidate, network) {
  const bounds = candidate.stats.bounds;
  const minX = bounds.min_x - 140;
  const maxNorth = -bounds.min_z + 140;
  const scale = Math.min(900 / (bounds.max_x - bounds.min_x + 280), 850 / (bounds.max_z - bounds.min_z + 280));
  const xy = ([x, north]) => [round(76 + (x - minX) * scale), round(72 + (maxNorth - north) * scale)];
  const segment = (a, b) => { const p = xy(a); const q = xy(b); return `M${p[0]} ${p[1]}L${q[0]} ${q[1]}`; };
  const base = network.roads.flatMap(road => {
    const geometry = road.geometry_local_xy;
    const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
    return lines.map(line => `<polyline points="${line.map(point => xy(point).join(',')).join(' ')}"/>`);
  }).join('');
  const roads = candidate.traversal.map(item => {
    const edge = candidate.roads.find(road => road.id === item.road_id);
    const a = planPoint(edge.centerline[0]); const b = planPoint(edge.centerline.at(-1));
    return `<path d="${segment(a, b)}"/>`;
  }).join('');
  const colours = { signal: '#d12a36', roundabout: '#215d9a', mini_roundabout: '#754a9c', crossing: '#ce8b13', priority: '#38455a' };
  const markers = candidate.junctions.map(junction => {
    const [x, y] = xy(planPoint(junction.position));
    const r = junction.control_type === 'priority' ? 2.4 : 4.2;
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${colours[junction.control_type]}" stroke="white" stroke-width="1"/>`;
  }).join('');
  const title = `${candidate.candidate_id} — ${candidate.label}`;
  const barEnd = round(76 + 500 * scale);
  const barLabel = round((76 + barEnd) / 2 - 18);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1060" role="img" aria-label="${escapeXml(title)} route plan">\n<rect width="1080" height="1060" fill="#f7f8fa"/>\n<text x="76" y="38" font-family="sans-serif" font-size="22" font-weight="700" fill="#253346">${escapeXml(title)}</text>\n<text x="76" y="58" font-family="sans-serif" font-size="12" fill="#526176">${(candidate.stats.total_length_m / 1000).toFixed(2)} km mapped centreline circuit · 14 September 2026 snapshot</text>\n<defs><clipPath id="map-clip"><rect x="76" y="72" width="900" height="850"/></clipPath></defs>\n<g clip-path="url(#map-clip)"><g fill="none" stroke="#c9ced5" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">${base}</g><g fill="none" stroke="#df542b" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${roads}</g><g>${markers}</g></g>\n<g font-family="sans-serif" fill="#253346"><text x="991" y="104" font-size="16" font-weight="700">N</text><path d="M996 112v45m0-45-9 16m9-16 9 16" fill="none" stroke="#253346" stroke-width="2"/><path d="M76 984h${round(500 * scale)}" stroke="#253346" stroke-width="4"/><path d="M76 978v12M${barEnd} 978v12" stroke="#253346" stroke-width="2"/><text x="${barLabel}" y="1010" font-size="13">500 m</text><circle cx="532" cy="985" r="3" fill="#38455a"/><text x="542" y="989" font-size="12">priority</text><circle cx="620" cy="985" r="4" fill="#d12a36"/><text x="630" y="989" font-size="12">signal</text><circle cx="708" cy="985" r="4" fill="#215d9a"/><text x="718" y="989" font-size="12">roundabout</text><text x="76" y="1036" font-size="12">&#169; OpenStreetMap contributors</text></g>\n</svg>\n`;
}

function svgLakeMap(candidate, network, water) {
  const bounds = candidate.stats.bounds;
  const minX = Math.min(bounds.min_x, 0) - 140;
  const maxX = Math.max(bounds.max_x, 0) + 140;
  const minNorth = Math.min(-bounds.max_z, 0) - 140;
  const maxNorth = Math.max(-bounds.min_z, 0) + 140;
  const scale = Math.min(900 / (maxX - minX), 850 / (maxNorth - minNorth));
  const xy = ([x, north]) => [round(76 + (x - minX) * scale), round(72 + (maxNorth - north) * scale)];
  const line = (a, b) => { const p = xy(a); const q = xy(b); return `M${p[0]} ${p[1]}L${q[0]} ${q[1]}`; };
  const waterTriangles = water.faces.map(face => `<polygon points="${face.map(index => xy(water.vertices[index]).join(',')).join(' ')}"/>`).join('');
  const background = network.roads.flatMap(road => {
    const geometry = road.geometry_local_xy;
    const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
    return lines.map(points => `<polyline points="${points.map(point => xy(point).join(',')).join(' ')}"/>`);
  }).join('');
  const roadsById = new Map(candidate.roads.map(road => [road.id, road]));
  const drawRoad = item => {
    const road = roadsById.get(item.road_id);
    return `<path d="${line(planPoint(road.centerline[0]), planPoint(road.centerline.at(-1)))}"/>`;
  };
  const circuit = candidate.traversal.map(drawRoad).join('');
  const branches = candidate.branches.flatMap(branch => branch.outward_traversal).map(drawRoad).join('');
  const decks = candidate.roads.filter(road => road.bridge).map(road => `<path d="${line(planPoint(road.centerline[0]), planPoint(road.centerline.at(-1)))}"/>`).join('');
  const connector = candidate.roads.filter(road => road.service_connector_exception).map(road => `<path d="${line(planPoint(road.centerline[0]), planPoint(road.centerline.at(-1)))}"/>`).join('');
  const colours = { signal: '#d12a36', roundabout: '#215d9a', mini_roundabout: '#754a9c', crossing: '#ce8b13', priority: '#38455a' };
  const markers = candidate.junctions.map(junction => {
    const [x, y] = xy(planPoint(junction.position));
    const r = junction.significant ? 4.2 : 2.1;
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${colours[junction.control_type]}" stroke="white" stroke-width="1"/>`;
  }).join('');
  const names = new Map();
  for (const road of candidate.roads) if (road.name) {
    const entry = names.get(road.name) || { length: 0, road };
    entry.length += road.length_m;
    if (road.length_m > entry.road.length_m) entry.road = road;
    names.set(road.name, entry);
  }
  const labels = [...names].sort((a, b) => b[1].length - a[1].length).slice(0, 6).map(([name, entry], index) => {
    const middle = entry.road.centerline[Math.floor(entry.road.centerline.length / 2)];
    const [x, y] = xy(planPoint(middle));
    const atRight = x > 750;
    return `<text x="${round(x + (atRight ? -7 : 7))}" y="${round(y - 7 - (index % 2) * 3)}" text-anchor="${atRight ? 'end' : 'start'}" font-size="12" font-weight="600" paint-order="stroke" stroke="#f7f8fa" stroke-width="3" fill="#243547">${escapeXml(name)}</text>`;
  }).join('');
  const [towerX, towerY] = xy([0, 0]);
  const tower = `<circle cx="${towerX}" cy="${towerY}" r="6" fill="#8a3ec1" stroke="white" stroke-width="2"/><text x="${round(towerX + 10)}" y="${round(towerY - 10)}" font-size="14" font-weight="700" paint-order="stroke" stroke="#f7f8fa" stroke-width="4" fill="#5b2880">Lotus Tower</text>`;
  const barWidth = round(500 * scale);
  const barEnd = round(76 + barWidth);
  const title = `${candidate.candidate_id} — ${candidate.label}`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1060" role="img" aria-label="${escapeXml(title)} route plan">\n<rect width="1080" height="1060" fill="#f7f8fa"/>\n<text x="76" y="38" font-family="sans-serif" font-size="22" font-weight="700" fill="#253346">${escapeXml(title)}</text>\n<text x="76" y="58" font-family="sans-serif" font-size="12" fill="#526176">${(candidate.stats.main_circuit_length_m / 1000).toFixed(2)} km mapped circuit · 14 September 2026 roads · 5 September 2026 water context</text>\n<defs><clipPath id="map-clip"><rect x="76" y="72" width="900" height="850"/></clipPath></defs>\n<g clip-path="url(#map-clip)"><g fill="#cfe8ec" stroke="none">${waterTriangles}</g><g fill="none" stroke="#c9ced5" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">${background}</g><g fill="none" stroke="#df542b" stroke-width="5" stroke-linecap="round">${circuit}</g><g fill="none" stroke="#1b8b80" stroke-width="5" stroke-linecap="round">${branches}</g><g fill="none" stroke="#6b3fa0" stroke-width="3" stroke-linecap="round" stroke-dasharray="4 3">${decks}</g><g fill="none" stroke="#a01965" stroke-width="7" stroke-linecap="round">${connector}</g><g>${markers}</g><g font-family="sans-serif">${labels}${tower}</g></g>\n<g font-family="sans-serif" fill="#253346"><text x="991" y="104" font-size="16" font-weight="700">N</text><path d="M996 112v45m0-45-9 16m9-16 9 16" fill="none" stroke="#253346" stroke-width="2"/><path d="M76 984h${barWidth}" stroke="#253346" stroke-width="4"/><path d="M76 978v12M${barEnd} 978v12" stroke="#253346" stroke-width="2"/><text x="${round((76 + barEnd) / 2 - 18)}" y="1010" font-size="13">500 m</text><path d="M518 985h22" stroke="#df542b" stroke-width="5"/><text x="545" y="989" font-size="12">circuit</text><path d="M613 985h22" stroke="#1b8b80" stroke-width="5"/><text x="640" y="989" font-size="12">branch</text><path d="M709 985h22" stroke="#6b3fa0" stroke-width="3" stroke-dasharray="4 3"/><text x="736" y="989" font-size="12">bridge: flat deck assumed</text><path d="M518 1008h22" stroke="#a01965" stroke-width="6"/><text x="545" y="1012" font-size="12">9.7 m service connector: cycling review</text><text x="76" y="1036" font-size="12">&#169; OpenStreetMap contributors · Lake context: 5 Sep 2026 city dataset</text></g>\n</svg>\n`;
}

async function main() {
  // Candidate F was selected by human review on 26 September 2026.
  const requested = process.argv[2] || 'F';
  if (!['A', 'B', 'C', 'D', 'E', 'F'].includes(requested)) throw new Error(`Candidate must be A, B, C, D, E, or F: ${requested}`);
  const bytes = await Promise.all(sourceNames.map(name => readFile(path.join(district, name))));
  const hashes = Object.fromEntries(sourceNames.map((name, index) => [name, createHash('sha256').update(bytes[index]).digest('hex')]));
  const network = JSON.parse(bytes[0]);
  const manifest = JSON.parse(bytes[2]);
  const selections = JSON.parse(await readFile(path.join(here, 'route-selections.json'), 'utf8'));
  const roadsById = new Map(network.roads.map(road => [road.id, road]));
  const nodesById = new Map(network.nodes.map(node => [node.id, node]));
  const edgesById = new Map(network.edges.map(edge => [edge.id, edge]));
  const incident = new Map(network.nodes.map(node => [node.id, new Map()]));
  for (const edge of network.edges) {
    incident.get(edge.from).set(physicalId(edge), edge);
    incident.get(edge.to).set(physicalId(edge), edge);
  }
  const contextBytes = await readFile(path.join(district, 'source/context.json'));
  const contextHash = createHash('sha256').update(contextBytes).digest('hex');
  const input = { network, manifest, hashes, contextHash, roadsById, nodesById, edgesById, incident, roundaboutIds: new Set(network.roundabout_way_ids) };
  const ids = ['A', 'B', 'C', ...['D', 'E', 'F'].filter(id => selections[id])];
  if (!selections[requested]) throw new Error(`No selection for candidate ${requested}`);
  const candidates = Object.fromEntries(ids.map(id => [id, buildCandidate(id, selections[id], input)]));
  const context = JSON.parse(contextBytes);
  await mkdir(path.join(here, 'candidates'), { recursive: true });
  await mkdir(maps, { recursive: true });
  for (const id of ids) {
    const jsonPath = path.join(here, 'candidates', `${id}.json`);
    const svgPath = path.join(maps, `${id}.svg`);
    const json = `${JSON.stringify(candidates[id], null, 2)}\n`;
    const svg = ['A', 'B', 'C'].includes(id) ? svgMap(candidates[id], network) : svgLakeMap(candidates[id], network, context.meshes.water);
    if (['A', 'B', 'C'].includes(id)) {
      for (const [filename, expected] of [[jsonPath, json], [svgPath, svg]]) {
        let actual;
        try { actual = await readFile(filename, 'utf8'); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
        if (actual === undefined) await writeFile(filename, expected);
        else if (actual !== expected) throw new Error(`Existing candidate ${id} output changed: ${filename}`);
      }
    } else {
      await writeFile(jsonPath, json);
      await writeFile(svgPath, svg);
    }
  }
  await writeFile(path.join(here, 'corridor.json'), `${JSON.stringify(candidates[requested], null, 2)}\n`);
  for (const id of ids) console.log(`${id}: ${candidates[id].stats.total_length_m} m, ${candidates[id].roads.length} segments, ${candidates[id].junctions.length} mapped junction nodes`);
  console.log(`corridor.json: ${requested}`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
