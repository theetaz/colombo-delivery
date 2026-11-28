import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateWorld} from './geometry.js';
import {createPhysicsContext,createWorldMovement} from './physics-context.js';
import {scriptedRide,traversalPath} from './scripted-ride.js';
import {canMount,interact,stepMovement} from '../../cyclist/movement-model.js';

const root=new URL('../../../../',import.meta.url);
const corridor=JSON.parse(readFileSync(new URL('ride/corridor.json',root)));
const source=JSON.parse(readFileSync(new URL('source/context.json',root)));
const world=generateWorld(corridor,source),context=createPhysicsContext(corridor,world);

test('hand-picked boulevard, pavement, verge and lake points have matching occupancy',()=>{
  for(const [point,kind,clear] of [
    [{x:330,z:-3.5},'asphalt',true],
    [{x:331,z:1},'pavement',true],
    [{x:0,z:0},'grass',true],
    [{x:-400,z:-200},'lake',false],
  ]){
    assert.equal(context.surfaceAt(point).kind,kind,JSON.stringify(point));
    assert.equal(context.clearAt(point,.34),clear);
  }
  assert.equal(context.surfaceAt({x:-400,z:-200}).blocked,true);
  assert.equal(context.clearAt({x:NaN,z:0}),false);
});

test('kerbs report their height and a free-space normal, but pedestrians can cross',()=>{
  const from={x:397.786,z:402.733},to={x:396.308,z:403.011};
  const hit=context.collide(from,to,1.05);
  assert.equal(hit.hit,true);assert.equal(hit.kind,'kerb');assert.equal(hit.height,.12);
  assert.ok(hit.normal.x>.9);assert.ok(hit.normal.z<0);
  assert.equal(context.collide(to,from,1.05).hit,false,'moving away from contact remains possible');
  assert.equal(context.clearAt(to,.34),true);
  assert.equal(context.clearAt({x:395.1,z:403.3},.34),true);
});

test('bridge parapets and lake shores block swept bicycle and walking footprints',()=>{
  const wall=world.metadata.wallSegments.find(edge=>edge.roadId==='99242183:0');
  const dx=wall.b[0]-wall.a[0],dz=wall.b[2]-wall.a[2],length=Math.hypot(dx,dz);
  const mid={x:(wall.a[0]+wall.b[0])/2,z:(wall.a[2]+wall.b[2])/2};
  const from={x:mid.x-dz/length*2,z:mid.z+dx/length*2};
  const to={x:mid.x+dz/length*2,z:mid.z-dx/length*2};
  const hit=context.collide(from,to,.34);assert.equal(hit.hit,true);assert.equal(hit.kind,'wall');
  assert.equal(context.clearAt(mid,.34),false);
  const shore=world.metadata.shorelineSegments.find(edge=>Math.hypot(edge.a[0]+400,edge.a[2]+200)<250);
  assert.ok(shore);assert.equal(context.clearAt({x:(shore.a[0]+shore.b[0])/2,z:(shore.a[2]+shore.b[2])/2},.34),false);
});

test('grade follows heading, flat bridge decks have zero grade and world edge slows then blocks',()=>{
  const road=corridor.roads.find(road=>road.id==='13884292:0'),a=road.centerline[5],b=road.centerline[6];
  const point={x:a[0],z:a[2]},yaw=Math.atan2(a[0]-b[0],a[2]-b[2]);
  const expected=(b[1]-a[1])/Math.hypot(b[0]-a[0],b[2]-a[2]);
  assert.ok(Math.abs(context.slopeAt(point,yaw)-expected)<1e-5);
  assert.ok(Math.abs(context.slopeAt(point,yaw+Math.PI)+expected)<1e-5);
  const bridge=corridor.roads.find(road=>road.id==='99242183:0').centerline[7];
  assert.equal(context.slopeAt({x:bridge[0],z:bridge[2]},0),0);
  const bounds=context.bounds,near={x:bounds.maxX-5,z:bounds.maxZ-30};
  assert.equal(context.surfaceAt(near).rolling,.12);
  assert.equal(context.collide(near,{...near,x:bounds.maxX+5},1.05).boundary,true);
  assert.equal(context.clearAt({...near,x:bounds.maxX+5},.34),false);
});

test('pavement spawn near Gamini Hall can mount and dismount through unchanged movement phases',()=>{
  const state=createWorldMovement(corridor,context);
  assert.equal(state.mode,'foot');assert.equal(context.surfaceAt(state.player).kind,'pavement');
  assert.equal(context.surfaceAt(state.bike).kind,'pavement');assert.ok(Math.hypot(state.bike.x-392,state.bike.z+7)<80);
  assert.equal(canMount(state),true);assert.equal(interact(state),true);
  const seen=new Set();
  for(let i=0;i<600&&state.mode!=='ride';i++){stepMovement(state,{},1/60);seen.add(state.mode);}
  assert.equal(state.mode,'ride');assert.ok(seen.has('approach'));assert.ok(seen.has('mount'));
  assert.equal(interact(state),true);
  for(let i=0;i<600&&state.mode!=='foot';i++){stepMovement(state,{},1/60);seen.add(state.mode);}
  assert.equal(state.mode,'foot');assert.ok(seen.has('settle'));assert.ok(seen.has('dismount'));
  assert.ok(context.clearAt(state.player,.42));
});

test('every traversal segment remains clear of wall and shoreline collisions',()=>{
  const path=traversalPath(corridor);
  for(let i=1;i<path.length;i++){
    const hit=context.collide(path[i-1],path[i],1.05);
    assert.equal(hit.hit,false,`contact at ${path[i].along.toFixed(3)} m: ${JSON.stringify(hit)}`);
    assert.equal(context.clearAt(path[i],1.05),true,`occupancy at ${path[i].along.toFixed(3)} m`);
  }
});

test('holding forward and following the traversal covers 500 m without blocking',t=>{
  const result=scriptedRide(corridor,context);
  assert.equal(result.complete,true);assert.ok(result.progress>=500);assert.ok(result.travelled>=500);
  assert.equal(result.blockedFrames,0);assert.ok(result.maxDeviation<.5);assert.ok(result.seconds<240);
  t.diagnostic(`${result.travelled.toFixed(3)} m travelled; ${result.progress.toFixed(3)} m route progress; ${result.seconds.toFixed(3)} s; ${result.blockedFrames} blocked frames; ${result.maxDeviation.toFixed(3)} m maximum centreline deviation`);
});
