import test,{before} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../../..');
const source=JSON.parse(readFileSync(resolve(root,'road-network.json'),'utf8'));
const sourceRoads=new Map(source.roads.map(road=>[road.id,road]));
const sourceEdges=new Map(source.edges.map(edge=>[edge.id,edge]));
const selections=JSON.parse(readFileSync(resolve(root,'ride/route-selections.json'),'utf8'));
const candidateIds=Object.keys(selections).sort();
const outputNames=['corridor.json',...candidateIds.map(id=>`candidates/${id}.json`),
  ...candidateIds.map(id=>`../../../docs/ride/maps/${id}.svg`)];
const originalHashes={
  'candidates/A.json':'56e72c9d02a7b52a13c238a3ddbca118afe2221a8b7e344288ca69a7330cf3eb',
  'candidates/B.json':'924c11d92b0e8adf9db066215c6b2b224f7b48279c988c7e80b79372bc96b446',
  'candidates/C.json':'baa824a03ddc1ff492c42153706eefc6bea0b45ff707667a9b72a85d98d5cda8',
  '../../../docs/ride/maps/A.svg':'c58281e9dd155899b74e030503fad5c14b843b634397cd5c855201f02415e73d',
  '../../../docs/ride/maps/B.svg':'f71d0a046b4bd11e49873584e0675339c992109655f1c78a6cda7e00924575a9',
  '../../../docs/ride/maps/C.svg':'555429cec376e889c2b5820a6bda86dff724a62976476dfb42d0fe98cc820e6d',
};
const physicalId=id=>id.replace(/:[fr]$/,'');
const isNew=id=>!['A','B','C'].includes(id);
const approvedServiceEdge='1245423506:0:f';
const approvedServiceReason='short connector completing the Beira Lake circuit; flagged for human cycling review';
let corridors;

function build(){
  const result=spawnSync(process.execPath,[resolve(root,'ride/build-corridor.mjs')],
    {cwd:root,encoding:'utf8',timeout:120000});
  assert.equal(result.status,0,`corridor build failed: ${result.stderr||result.stdout}`);
  return outputNames.map(name=>readFileSync(resolve(root,'ride',name)));
}

before(()=>{
  assert.deepEqual(candidateIds,['A','B','C','D','E','F']);
  const first=build(),second=build();
  for(let i=0;i<outputNames.length;i++)
    assert.deepEqual(second[i],first[i],`${outputNames[i]} changed between builds`);
  assert.deepEqual(second[0],second[outputNames.indexOf('candidates/F.json')],'default corridor differs from selected candidate F');
  for(const [name,hash] of Object.entries(originalHashes)){
    const bytes=second[outputNames.indexOf(name)];
    assert.equal(createHash('sha256').update(bytes).digest('hex'),hash,`${name} changed from round 1`);
  }
  corridors=second.slice(0,1+candidateIds.length).map(data=>JSON.parse(data));
});

test('builds byte-identical corridors twice and keeps one connected component',()=>{
  assert.deepEqual(corridors.slice(1).map(corridor=>corridor.candidate_id),candidateIds);
  assert.equal(corridors[0].candidate_id,'F');
  for(const corridor of corridors){
    assert.equal(corridor.snapshot_date,'2026-09-14');
    assert.equal(corridor.schema_version,1);
    for(const filename of ['road-network.json','roads.geojson','manifest.json']){
      const hash=createHash('sha256').update(readFileSync(resolve(root,filename))).digest('hex');
      assert.equal(corridor.source_hashes[filename],hash,`${corridor.candidate_id}: ${filename}`);
    }
    assert.ok(corridor.roads.length>0);
    const nodes=new Map();
    for(const road of corridor.roads){
      assert.ok(road.from_node_id&&road.to_node_id,road.id);
      for(const id of [road.from_node_id,road.to_node_id]){
        if(!nodes.has(id))nodes.set(id,new Set());
      }
      nodes.get(road.from_node_id).add(road.to_node_id);
      nodes.get(road.to_node_id).add(road.from_node_id);
    }
    const seen=new Set(),pending=[nodes.keys().next().value];
    while(pending.length){
      const id=pending.pop();
      if(seen.has(id))continue;
      seen.add(id);
      for(const next of nodes.get(id))pending.push(next);
    }
    assert.equal(seen.size,nodes.size,`${corridor.candidate_id}: disconnected roads`);
  }
});

test('preserves mapped directions and excludes unresolved road structures',()=>{
  for(const corridor of corridors)for(const road of corridor.roads){
    const mapped=sourceRoads.get(road.osm_way_id);
    const declared=selections[corridor.candidate_id]?.allowed_service_edges||[];
    assert.ok(declared.length===0||
      (isNew(corridor.candidate_id)&&declared.length===1&&
        declared[0].edge_id===approvedServiceEdge&&declared[0].reason===approvedServiceReason),
    `${corridor.candidate_id}: unexpected service declaration`);
    assert.ok(mapped,road.id);
    assert.equal(road.direction,mapped.direction,road.id);
    assert.equal(mapped.tunnel,false,road.id);
    if(isNew(corridor.candidate_id)){
      assert.ok(mapped.layer>=0&&mapped.layer<=1,road.id);
      if(mapped.bridge){
        assert.ok(mapped.length_m<=80,`${road.id}: ${mapped.length_m} m bridge way`);
        assert.equal(road.deck_assumption,'flat deck at approach height',road.id);
        assert.ok(Number.isFinite(road.deck_approach_height_m),road.id);
      }else{
        assert.equal(mapped.layer,0,road.id);
        assert.equal(road.deck_assumption,undefined,road.id);
      }
      if(mapped.highway==='trunk')assert.equal(road.cycling_review_required,true,road.id);
    }else{
      assert.equal(mapped.bridge,false,road.id);
      assert.equal(mapped.layer,0,road.id);
    }
    assert.ok(!mapped.highway.endsWith('_link'),road.id);
    assert.ok(!['motorway','footway'].includes(mapped.highway),road.id);
    if(mapped.highway==='service'){
      const selected=selections[corridor.candidate_id].edge_ids;
      assert.ok(declared.some(item=>item.edge_id===approvedServiceEdge)&&
        road.id===physicalId(approvedServiceEdge)&&selected.includes(approvedServiceEdge),
        `${road.id}: undeclared service edge`);
      assert.ok(sourceEdges.get(approvedServiceEdge).length_m<=10,road.id);
      assert.equal(road.service_connector_exception,true,road.id);
      assert.equal(road.service_connector_source_edge_id,approvedServiceEdge,road.id);
      assert.equal(road.service_connector_exception_reason,approvedServiceReason,road.id);
      assert.deepEqual(road.review_flags,['service_connector'],road.id);
      assert.ok(Math.abs(road.source_way_length_m-mapped.length_m)<0.1,road.id);
      assert.ok(road.source_way_length_source,road.id);
    }
    assert.ok(!['no','private'].includes(mapped.tags.bicycle),road.id);
    assert.ok(!['no','private'].includes(mapped.tags.access),road.id);
    assert.ok(!['no','private'].includes(mapped.tags.vehicle),road.id);
  }
});

test('new candidates have bounded two-way branches attached to a rideable main circuit',()=>{
  for(const corridor of corridors.slice(1).filter(item=>isNew(item.candidate_id))){
    const selection=selections[corridor.candidate_id];
    const branches=selection.branches||[];
    const mainNodes=new Set(corridor.traversal.flatMap(item=>[item.from_node_id,item.to_node_id]));
    const mainRoads=new Set(selection.edge_ids.map(physicalId));
    assert.ok(corridor.stats.main_circuit_length_m>=2500&&corridor.stats.main_circuit_length_m<=5000,
      `${corridor.candidate_id}: main circuit length`);
    const corridorLength=corridor.roads.reduce((sum,road)=>sum+road.length_m,0);
    const trunkLength=corridor.roads.filter(road=>road.class==='trunk')
      .reduce((sum,road)=>sum+road.length_m,0);
    const bridges=corridor.roads.filter(road=>road.bridge);
    const bridgeLength=bridges.reduce((sum,road)=>sum+road.length_m,0);
    const serviceLength=corridor.roads.filter(road=>road.class==='service')
      .reduce((sum,road)=>sum+road.length_m,0);
    assert.ok(Math.abs(corridor.stats.corridor_length_m-corridorLength)<0.001,
      `${corridor.candidate_id}: corridor length`);
    assert.equal(corridor.stats.total_length_m,corridor.stats.corridor_length_m,
      `${corridor.candidate_id}: total length definition`);
    assert.ok(Math.abs(corridor.stats.trunk_share-trunkLength/corridorLength)<0.000002,
      `${corridor.candidate_id}: trunk share`);
    assert.equal(corridor.stats.bridge_way_count,new Set(bridges.map(road=>road.osm_way_id)).size);
    assert.ok(Math.abs(corridor.stats.bridge_length_m-bridgeLength)<0.001,
      `${corridor.candidate_id}: bridge length`);
    assert.ok(Math.abs(corridor.stats.service_connector_exception_length_m-serviceLength)<0.001,
      `${corridor.candidate_id}: service connector length`);
    assert.ok(branches.length<=2,`${corridor.candidate_id}: too many branches`);
    assert.equal(corridor.branches.length,branches.length);
    assert.equal(corridor.stats.branch_count,branches.length);
    assert.deepEqual(corridor.stats.branch_lengths_m,corridor.branches.map(branch=>branch.length_m));
    for(let i=0;i<branches.length;i++){
      const chosen=branches[i].edge_ids;
      const output=corridor.branches[i];
      assert.ok(chosen.length>0,`${corridor.candidate_id}: empty branch`);
      assert.ok(output.length_m>0&&output.length_m<=400,
        `${corridor.candidate_id}: branch ${i} is ${output.length_m} m`);
      assert.ok(mainNodes.has(sourceEdges.get(chosen[0])?.from),
        `${corridor.candidate_id}: branch ${i} does not attach to circuit`);
      assert.equal(output.attachment_node_id,sourceEdges.get(chosen[0]).from);
      assert.equal(output.terminal_node_id,sourceEdges.get(chosen.at(-1)).to);
      assert.ok(!mainNodes.has(output.terminal_node_id),
        `${corridor.candidate_id}: branch ${i} rejoins circuit`);
      const expected=chosen.map((id,index)=>{
        const edge=sourceEdges.get(id);
        assert.ok(edge,id);
        assert.equal(edge.base_graph_eligible,true,id);
        assert.equal(sourceRoads.get(edge.way_id).direction,'both',id);
        assert.equal(sourceEdges.get(`${physicalId(id)}:${id.endsWith(':f')?'r':'f'}`)?.base_graph_eligible,
          true,`${id}: eligible reverse edge missing`);
        assert.ok(!mainRoads.has(physicalId(id)),`${id}: branch overlaps circuit`);
        if(index)assert.equal(sourceEdges.get(chosen[index-1]).to,edge.from,
          `${corridor.candidate_id}: branch ${i} gap`);
        return {road_id:physicalId(id),direction:id.endsWith(':f')?'forward':'backward',
          from_node_id:edge.from,to_node_id:edge.to};
      });
      assert.deepEqual(output.outward_traversal,expected,
        `${corridor.candidate_id}: branch ${i} source traversal changed`);
      const sourceLength=chosen.reduce((sum,id)=>sum+sourceEdges.get(id).length_m,0);
      assert.ok(Math.abs(output.length_m-sourceLength)<0.1,
        `${corridor.candidate_id}: branch ${i} length differs from source`);
    }
  }
});

test('new candidate junction measures match mapped arms and controls',()=>{
  const major=new Set(['trunk','primary','secondary','tertiary']);
  const roundabouts=new Set(source.roundabout_way_ids);
  const controlled=new Set(source.controls.map(control=>control.graph_node_id).filter(Boolean));
  const incident=new Map(source.nodes.map(node=>[node.id,new Map()]));
  for(const edge of source.edges){
    for(const nodeId of [edge.from,edge.to])incident.get(nodeId).set(physicalId(edge.id),edge);
  }
  for(const corridor of corridors.slice(1).filter(item=>isNew(item.candidate_id))){
    const selectedNodes=new Set(corridor.roads.flatMap(road=>[road.from_node_id,road.to_node_id]));
    const selectedWays=new Set(corridor.roads.map(road=>road.osm_way_id));
    const roundaboutWays=[...selectedWays].filter(wayId=>roundabouts.has(wayId));
    const allNodes=[...selectedNodes].sort();
    const armsAt=nodeId=>[...incident.get(nodeId).values()];
    const significant=new Set(allNodes.filter(nodeId=>
      armsAt(nodeId).filter(edge=>major.has(sourceRoads.get(edge.way_id).highway)).length>=3||
      controlled.has(nodeId)));
    for(const wayId of roundaboutWays){
      const wayNodes=allNodes.filter(nodeId=>armsAt(nodeId).some(edge=>edge.way_id===wayId&&
        corridor.roads.some(road=>road.osm_way_id===wayId&&
          (road.from_node_id===nodeId||road.to_node_id===nodeId))));
      if(wayNodes.some(nodeId=>significant.has(nodeId)))continue;
      const representative=wayNodes.find(nodeId=>armsAt(nodeId).length>=3)||wayNodes[0];
      if(representative)significant.add(representative);
    }
    assert.equal(corridor.stats.significant_junctions,significant.size,
      `${corridor.candidate_id}: significant junctions`);
    assert.deepEqual(new Set(corridor.junctions.filter(junction=>junction.significant).map(junction=>junction.node_id)),
      significant,`${corridor.candidate_id}: significant junction markers`);
    assert.equal(corridor.stats.multiarm_junctions,
      corridor.junctions.filter(junction=>junction.arms.length>=3).length,
      `${corridor.candidate_id}: multiarm junctions`);
  }
});

test('new plans show source road labels, lake context and map references',()=>{
  const escapeXml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;');
  for(const corridor of corridors.slice(1).filter(item=>isNew(item.candidate_id))){
    const svg=readFileSync(resolve(root,'../../docs/ride/maps',`${corridor.candidate_id}.svg`),'utf8');
    const names=new Map();
    for(const road of corridor.roads)if(road.name)
      names.set(road.name,(names.get(road.name)||0)+road.length_m);
    const mainName=[...names].sort((a,b)=>b[1]-a[1])[0]?.[0];
    assert.ok(mainName,`${corridor.candidate_id}: no named road`);
    assert.ok(svg.includes(escapeXml(mainName)),`${corridor.candidate_id}: main road label missing`);
    assert.ok(svg.includes('Lotus Tower'),`${corridor.candidate_id}: tower label missing`);
    assert.ok(svg.includes('<polygon '),`${corridor.candidate_id}: lake context missing`);
    assert.ok(svg.includes('500 m'),`${corridor.candidate_id}: scale bar missing`);
    assert.ok(svg.includes('stroke-dasharray="4 3"')&&svg.includes('bridge: flat deck assumed'),
      `${corridor.candidate_id}: bridge symbol missing`);
    assert.ok(svg.includes('OpenStreetMap contributors'),
      `${corridor.candidate_id}: attribution missing`);
  }
});

test('each main traversal is a directed closed circuit and covers its selected roads',()=>{
  for(const corridor of corridors.slice(1)){
    const chosen=selections[corridor.candidate_id].edge_ids;
    const branchEdges=(selections[corridor.candidate_id].branches||[]).flatMap(branch=>branch.edge_ids);
    const roadIds=new Set(corridor.roads.map(road=>road.id));
    assert.deepEqual(new Set([...chosen,...branchEdges].map(physicalId)),roadIds);
    assert.deepEqual([...chosen,...branchEdges].filter(id=>
      sourceRoads.get(sourceEdges.get(id)?.way_id)?.highway==='service'),
    (selections[corridor.candidate_id].allowed_service_edges||[]).map(item=>item.edge_id),
    `${corridor.candidate_id}: service declaration does not match traversal`);
    assert.equal(roadIds.size,chosen.length+branchEdges.length,
      `${corridor.candidate_id}: repeated physical edge`);
    for(let i=0;i<chosen.length;i++){
      const edge=sourceEdges.get(chosen[i]);
      const next=sourceEdges.get(chosen[(i+1)%chosen.length]);
      assert.ok(edge&&next,chosen[i]);
      assert.equal(edge.base_graph_eligible,true,chosen[i]);
      assert.equal(edge.to,next.from,`${corridor.candidate_id}: gap after ${chosen[i]}`);
      assert.equal(chosen[i].endsWith(':f')?'forward':'backward',
        sourceRoads.get(edge.way_id).direction==='both'?(chosen[i].endsWith(':f')?'forward':'backward'):sourceRoads.get(edge.way_id).direction,
        `${corridor.candidate_id}: one-way conflict at ${chosen[i]}`);
      for(const restriction of source.turn_restrictions){
        if(!restriction.tags.restriction.startsWith('no_'))continue;
        const from=restriction.members.find(member=>member.role==='from');
        const via=restriction.members.find(member=>member.role==='via');
        const to=restriction.members.find(member=>member.role==='to');
        assert.ok(!(String(from.ref)===edge.way_id&&String(via.ref)===edge.to&&
          String(to.ref)===next.way_id),
        `${corridor.candidate_id}: restricted turn ${restriction.id}`);
      }
    }
    assert.deepEqual(corridor.traversal,chosen.map(id=>{
      const edge=sourceEdges.get(id);
      return {road_id:physicalId(id),direction:id.endsWith(':f')?'forward':'backward',
        from_node_id:edge.from,to_node_id:edge.to};
    }),`${corridor.candidate_id}: traversal changed`);
  }
});

test('all widths are positive and carry provenance',()=>{
  for(const corridor of corridors)for(const road of corridor.roads){
    assert.ok(road.carriageway_width_m>0,road.id);
    assert.ok(road.pavement_width_m>0,road.id);
    assert.ok(road.carriageway_width_source,road.id);
    assert.ok(road.pavement_width_source,road.id);
    assert.ok(road.centerline.length>=2,road.id);
    for(let i=1;i<road.centerline.length;i++){
      const a=road.centerline[i-1],b=road.centerline[i];
      assert.ok(Math.hypot(b[0]-a[0],b[2]-a[2])<=2.001,`${road.id}: spacing`);
    }
  }
});

test('junctions have three arms or mapped control',()=>{
  const controlTypes=new Set(['signal','roundabout','mini_roundabout','crossing']);
  for(const corridor of corridors){
    const ids=new Set(corridor.roads.map(road=>road.id));
    const excluded=new Set(corridor.excluded.map(road=>road.road_id));
    for(const junction of corridor.junctions){
      assert.ok(junction.arms.length>=3||controlTypes.has(junction.control_type),
        `${corridor.candidate_id}: ${junction.node_id}`);
      assert.ok(junction.radius_m>0);
      for(const arm of junction.arms){
        if(arm.included)assert.ok(ids.has(arm.road_id),arm.road_id);
        else assert.ok(excluded.has(arm.road_id),arm.road_id);
        assert.ok(Number.isFinite(arm.outward_heading_rad));
      }
    }
  }
});

function crosses(a,b,c,d){
  const cross=(u,v)=>u[0]*v[1]-u[1]*v[0];
  const r=[b[0]-a[0],b[2]-a[2]],s=[d[0]-c[0],d[2]-c[2]];
  const den=cross(r,s);
  if(Math.abs(den)<1e-10)return false;
  const delta=[c[0]-a[0],c[2]-a[2]];
  const t=cross(delta,s)/den,u=cross(delta,r)/den;
  return t>1e-7&&t<1-1e-7&&u>1e-7&&u<1-1e-7;
}

test('kerb and pavement boundaries never cross their own centreline',()=>{
  for(const corridor of corridors){
    const roads=new Map(corridor.roads.map(road=>[road.id,road]));
    assert.equal(corridor.boundaries.length,corridor.roads.length);
    for(const boundary of corridor.boundaries){
      const center=roads.get(boundary.road_id)?.centerline;
      assert.ok(center,boundary.road_id);
      for(const key of ['left_kerb','right_kerb','left_pavement_outer','right_pavement_outer']){
        const line=boundary[key];
        assert.equal(line.length,center.length,`${boundary.road_id}: ${key} length`);
        for(let i=1;i<line.length;i++)for(let j=1;j<center.length;j++){
          assert.ok(!crosses(line[i-1],line[i],center[j-1],center[j]),
            `${boundary.road_id}: ${key} crosses centreline`);
        }
      }
    }
  }
});
