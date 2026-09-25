import {createRideState,stepBicycle} from '../src/ride/physics/bicycle.js';

const dt=1/60;
function bicycle(speed=0){return{bike:{x:0,z:0,yaw:0},speed,steer:0,lean:0,wheelAngle:0,phase:0,blocked:false,ride:createRideState()};}
function run(seconds,input,state=bicycle(),context){
  for(let step=0;step<Math.round(seconds/dt);step++)stepBicycle(state,input,dt,context);
  return state;
}
const cruise=run(90,{forward:1});
const sprint=run(90,{forward:1,sprint:true});
function launchTime(targetKph,input){
  const state=bicycle();
  for(let step=1;step<=1200;step++){
    stepBicycle(state,input,dt);
    if(state.speed>=targetKph/3.6)return step*dt;
  }
  return NaN;
}
const relaxedLaunch=launchTime(15,{forward:1}),sprintLaunch=launchTime(20,{forward:1,sprint:true});
const coast=run(10,{},bicycle(20/3.6));
const normal=bicycle(20/3.6),hard=bicycle(20/3.6);
stepBicycle(normal,{forward:-1},dt);
run(.9,{forward:-1},hard);stepBicycle(hard,{forward:-1},dt);
const grass=run(90,{forward:1},bicycle(),{surfaceAt:()=>({kind:'grass'})});
const hill=run(90,{forward:1},bicycle(),{slopeAt:()=>.04});
const downhill=run(90,{},bicycle(),{slopeAt:()=>-.04});
const rows=[
  ['Cruise on asphalt','18–22 km/h',`${(cruise.speed*3.6).toFixed(2)} km/h`],
  ['Sustained sprint','30–34 km/h',`${(sprint.speed*3.6).toFixed(2)} km/h`],
  ['Relaxed 0 → 15 km/h','4–6 s',`${relaxedLaunch.toFixed(2)} s`],
  ['Sprint 0 → 20 km/h','4.5–5.5 s',`${sprintLaunch.toFixed(2)} s`],
  ['Coast after 10 s from 20 km/h','>12 km/h',`${(coast.speed*3.6).toFixed(2)} km/h`],
  ['Fresh full brake at 20 km/h','≈3 m/s²',`${(-normal.ride.accel).toFixed(2)} m/s²`],
  ['Full brake after 0.9 s hold, starting at 20 km/h','≤≈6 m/s²',`${(-hard.ride.accel).toFixed(2)} m/s²`],
  ['Grass cruise','Below asphalt',`${(grass.speed*3.6).toFixed(2)} km/h`],
  ['4% uphill cruise','Below level',`${(hill.speed*3.6).toFixed(2)} km/h`],
  ['4% downhill coast after 90 s','Above flat sprint',`${(downhill.speed*3.6).toFixed(2)} km/h`],
];
console.log('| Scenario | Target | Simulated |');
console.log('| --- | --- | --- |');
for(const row of rows)console.log(`| ${row.join(' | ')} |`);
