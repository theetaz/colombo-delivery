import test from 'node:test';
import assert from 'node:assert/strict';
import {nearestRoadPoint,surfaceAt,heightAt,edgeDistance} from './corridor.js';

const corridor={
  roads:[
    {id:'east',carriageway_width_m:8,pavement_width_m:2,
      centerline:[[0,1,0],[10,3,0],[20,5,0]]},
    {id:'south',carriageway_width_m:6,pavement_width_m:1,
      centerline:[[100,10,100],[100,20,110]]}
  ],
  junctions:[{node_id:'junction',position:[10,3,0],radius_m:5}]
};

test('nearest road point returns ordered distance, signed offset and heading',()=>{
  const north=nearestRoadPoint(corridor,{x:5,z:-3});
  assert.equal(north.roadId,'east');
  assert.equal(north.distanceAlong,5);
  assert.equal(north.lateralOffset,3);
  assert.equal(north.heading,0);
  assert.equal(north.carriagewayHalfWidth,4);
  assert.equal(nearestRoadPoint(corridor,{x:5,z:3}).lateralOffset,-3);
  assert.equal(nearestRoadPoint(corridor,{x:100,z:105}).heading,Math.PI/2);
});

test('junction takes precedence over carriageway; pavement and outside use kerb widths',()=>{
  assert.equal(surfaceAt(corridor,{x:10,z:0}),'junction');
  assert.equal(surfaceAt(corridor,{x:2,z:3}),'carriageway');
  assert.equal(surfaceAt(corridor,{x:2,z:5}),'pavement');
  assert.equal(surfaceAt(corridor,{x:2,z:7}),'outside');
  assert.equal(edgeDistance(corridor,{x:2,z:3}),1);
  assert.equal(edgeDistance(corridor,{x:2,z:5}),-1);
});

test('height follows the nearest centreline, including beyond the surface',()=>{
  assert.equal(heightAt(corridor,{x:5,z:7}),2);
  assert.equal(heightAt(corridor,{x:100,z:105}),15);
  assert.equal(heightAt(corridor,{x:NaN,z:0}),null);
  assert.equal(surfaceAt(corridor,{x:NaN,z:0}),'outside');
});

test('index searches empty cells and across grid boundaries',()=>{
  const acrossCell={roads:[{id:'across',carriageway_width_m:4,pavement_width_m:1,
    centerline:[[33,0,0],[40,0,0]]}],junctions:[]};
  const nearCellEdge=nearestRoadPoint(acrossCell,{x:31.9,z:0});
  assert.equal(nearCellEdge.roadId,'across');
  assert.equal(nearCellEdge.distanceAlong,0);
  const emptyCell=nearestRoadPoint(corridor,{x:60,z:60});
  assert.equal(emptyCell.roadId,'south');
  const farOutside=nearestRoadPoint(corridor,{x:-1000,z:0});
  assert.equal(farOutside.roadId,'east');
});
