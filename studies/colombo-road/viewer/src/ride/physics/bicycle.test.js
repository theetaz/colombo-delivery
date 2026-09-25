import test from 'node:test';
import assert from 'node:assert/strict';
import {createRideState,stepBicycle,SURFACES} from './bicycle.js';

const dt=1/60;
function bicycle(speed=0,yaw=0){return{bike:{x:0,z:0,yaw},speed,steer:0,lean:0,wheelAngle:0,phase:0,blocked:false,ride:createRideState()};}
function run(s,seconds,input,context,step=dt){for(let i=0;i<Math.round(seconds/step);i++)stepBicycle(s,input,step,context);return s;}
function near(actual,expected,tolerance){assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} differs from ${expected} by more than ${tolerance}`);}

test('default surfaces have distinct rolling resistance and grip',()=>{
  assert.equal(SURFACES.asphalt.rolling,.006);
  assert.ok(SURFACES.grass.rolling>=.03&&SURFACES.grass.rolling<=.05);
  assert.ok(SURFACES.wet.grip<SURFACES.asphalt.grip);
});

test('cruise and sustained sprint settle in their speed ranges',()=>{
  for(const step of [dt,.05]){
    const cruise=run(bicycle(),90,{forward:1},undefined,step),sprint=run(bicycle(),90,{forward:1,sprint:true},undefined,step);
    assert.ok(cruise.speed*3.6>=18&&cruise.speed*3.6<=22);
    assert.ok(sprint.speed*3.6>=30&&sprint.speed*3.6<=34);
    assert.ok(cruise.ride.power>89&&sprint.ride.power>289);
    near(cruise.ride.effort,90/500,.001);near(sprint.ride.effort,290/500,.001);
    const requiredPower=s=>(85*9.81*.006+.5*1.2*.5*s.speed*s.speed)*s.speed;
    near(requiredPower(cruise),90,.3);near(requiredPower(sprint),290,.3);
  }
});

test('power builds gradually and launch times meet both effort targets',()=>{
  const s=bicycle();stepBicycle(s,{forward:1,sprint:true},dt);
  assert.ok(s.ride.power>0&&s.ride.power<25);
  for(const step of [dt,.05]){
    for(const [sprint,target,min,max] of [[false,15,4,6],[true,20,4.5,5.5]]){
      const bike=bicycle();let seconds=0;
      while(bike.speed<target/3.6&&seconds<10){stepBicycle(bike,{forward:1,sprint},step);seconds+=step;}
      assert.ok(seconds>=min&&seconds<=max,`${target} km/h in ${seconds} s at ${step} s step`);
    }
  }
});

test('launch effort blends smoothly into a positive cruising power floor',()=>{
  const targetAt=(speed,sprint)=>{
    const s=bicycle(speed/3.6);
    stepBicycle(s,{forward:1,sprint},dt);
    return s.ride.power/(1-Math.exp(-dt/.4));
  };
  for(const [sprint,start,end,launch,cruise] of [[false,8,18,250,90],[true,12,25,500,290]]){
    near(targetAt(0,sprint),launch,1e-9);
    near(targetAt(start,sprint),launch,1e-9);
    near(targetAt((start+end)/2,sprint),(launch+cruise)/2,1e-9);
    near(targetAt(end,sprint),cruise,1e-9);
    near(targetAt(end+20,sprint),cruise,1e-9);
    assert.ok(Math.abs(targetAt(start+.01,sprint)-targetAt(start,sprint))<.01);
    assert.ok(Math.abs(targetAt(end-.01,sprint)-targetAt(end,sprint))<.01);
  }
});

test('pedal force remains power divided by speed beyond both former cadence thresholds',()=>{
  for(const [speed,power,sprint] of [[7.2,90,false],[12,290,true]]){
    const driven=bicycle(speed),coasting=bicycle(speed);
    driven.ride.power=power;
    stepBicycle(driven,{forward:1,sprint},dt);
    stepBicycle(coasting,{},dt);
    near(driven.ride.accel-coasting.ride.accel,power/(85*speed),.01);
  }
});

test('coasting retains more than 12 km/h after ten seconds and leaves pedal phase still',()=>{
  const s=bicycle(20/3.6);s.phase=1.2;
  run(s,10,{});
  assert.ok(s.speed*3.6>12);assert.equal(s.phase,1.2);
  assert.ok(s.wheelAngle<0);
});

test('full brake starts near three, then rises smoothly to the grip bound by .9 seconds',()=>{
  for(const step of [dt,.05]){
    const bike=bicycle(20/3.6);let atStart,at35,at90;
    for(let i=1;i<=Math.round(.9/step);i++){
      stepBicycle(bike,{forward:-1},step);
      if(i===1)atStart=-bike.ride.accel;
      if(i===Math.round(.35/step))at35=-bike.ride.accel;
      if(i===Math.round(.9/step))at90=-bike.ride.accel;
    }
    assert.ok(atStart>=3&&atStart<=3.3);
    assert.ok(at35>=3&&at35<=3.3);
    assert.ok(at90>=5.5&&at90<=6);
    assert.ok(bike.speed>0);
  }
});

test('analog brake scaling, wet grip, and full-press timer reset',()=>{
  const nearFull=bicycle(20/3.6);stepBicycle(nearFull,{forward:-.999},dt);
  assert.equal(nearFull.ride.brakeHold,0);assert.ok(-nearFull.ride.accel>5.5);
  const quarter=bicycle(20/3.6),half=bicycle(20/3.6),full=bicycle(20/3.6);
  stepBicycle(quarter,{forward:-.25},dt);stepBicycle(half,{forward:-.5},dt);stepBicycle(full,{forward:-1},dt);
  near(half.ride.accel,full.ride.accel,.001);
  near(half.ride.accel-quarter.ride.accel,-1.5,.001);
  run(full,.9,{forward:-1});
  const wet=bicycle(20/3.6);run(wet,.9,{forward:-1},{surfaceAt:()=>({kind:'wet'})});
  assert.ok(-wet.ride.accel<-full.ride.accel);
  stepBicycle(full,{},dt);assert.equal(full.ride.brakeHold,0);
  full.speed=20/3.6;stepBicycle(full,{forward:-1},dt);
  assert.ok(-full.ride.accel<3.3);
  run(full,.5,{forward:-.5});assert.equal(full.ride.brakeHold,0);
  full.speed=20/3.6;stepBicycle(full,{forward:-1},dt);
  assert.ok(-full.ride.accel<3.3);
});

test('grass and a 4% climb slow steady cruise',()=>{
  const level=run(bicycle(),90,{forward:1});
  const grass=run(bicycle(),90,{forward:1},{surfaceAt:()=>({kind:'grass'})});
  const hill=run(bicycle(),90,{forward:1},{slopeAt:()=>.04});
  assert.ok(grass.speed*3.6<level.speed*3.6-3);
  assert.ok(hill.speed*3.6<level.speed*3.6-3);
});

test('downhill coasting can exceed level pedalling speed without a ceiling',()=>{
  const level=run(bicycle(),90,{forward:1});
  const downhill=run(bicycle(20/3.6),10,{}, {slopeAt:()=>-.04});
  assert.ok(downhill.speed>level.speed+1);
});

test('low-speed turn stays tight while high-speed steering respects grip and lean clamp',()=>{
  const slow=bicycle(1),fast=bicycle(9);
  run(slow,1,{turn:1});run(fast,1,{turn:1});
  assert.ok(slow.steer>.45);assert.ok(fast.steer<slow.steer*.5);
  assert.ok(Math.abs(fast.lean)<=.35);assert.ok(fast.bike.yaw!==0);
  run(fast,2,{});assert.ok(Math.abs(fast.steer)<.01);
});

test('pedal phase advances only under forward effort, with the approved wheel ratio',()=>{
  const s=bicycle();run(s,2,{forward:1});
  near(s.wheelAngle/s.phase,-2.8,1e-10);
  const phase=s.phase;run(s,1,{});run(s,.5,{forward:-.5});assert.equal(s.phase,phase);
});

test('pressing brake again at rest rolls backward at walking speed',()=>{
  for(const forward of [-1,-.5]){
    const s=bicycle(2);
    run(s,2,{forward});assert.equal(s.speed,0);
    stepBicycle(s,{},dt);assert.equal(s.ride.brakeHold,0);
    run(s,2,{forward});assert.ok(s.speed<-.3&&s.speed>=-.65);
  }
});

test('wall impact preserves tangential travel through subsequent frames',()=>{
  const s=bicycle(2,-Math.PI/4);s.bike.x=-.02;
  const wall={collide:(from,to)=>({hit:to.x>0,normal:{x:-1,z:0},kind:'wall'}),clearAt:p=>p.x<=0};
  stepBicycle(s,{},.05,wall);
  const firstZ=s.bike.z,firstSpeed=s.speed;
  assert.equal(s.blocked,true);assert.ok(firstSpeed>.8&&s.bike.x<=0);
  run(s,1,{},wall);
  assert.ok(s.bike.z<firstZ-.5);assert.ok(s.speed>.7);
});

test('boolean clearAt estimates a normal and slides',()=>{
  const s=bicycle(2,-Math.PI/4);s.bike.x=-.02;
  const wall={clearAt:p=>p.x<=0};
  stepBicycle(s,{},.05,wall);
  assert.equal(s.blocked,true);assert.ok(s.bike.z<0);assert.ok(s.speed>.8);
});

test('boolean contact at a vehicle rectangle corner retains travel along its side',()=>{
  const s=bicycle(1.6,3.1390759390492393);
  s.bike.x=6.537235835519285;s.bike.z=-.17530022726553796;
  const car={clearAt:p=>Math.abs(p.x-3.5122358103986837)>1.05+3.95/2||Math.abs(p.z+2)>1.05+1.785/2};
  const before=s.bike.z;
  run(s,.5,{},car);
  assert.ok(s.bike.z>before+.4,`advanced ${s.bike.z-before} m along car`);
  assert.ok(s.speed>1.3,`retained ${s.speed} m/s`);
});

test('low steep kerb crossing has a bump; faster and shallow approaches deflect',()=>{
  const kerb={collide:(from,to)=>({hit:to.x>from.x+.001,normal:{x:-1,z:0},kind:'kerb',height:.12})};
  const slow=bicycle(2,-Math.PI/2);
  stepBicycle(slow,{forward:1},.05,kerb);
  assert.ok(slow.bike.x>0&&slow.speed<2&&slow.ride.bump===1);
  near(slow.phase,slow.speed*.05/(.349*2.8),1e-10);
  const fast=bicycle(3,-Math.PI/2);stepBicycle(fast,{},.05,kerb);
  assert.equal(fast.speed,0);assert.equal(fast.ride.bump,0);
  const shallow=bicycle(2,-Math.PI/6);stepBicycle(shallow,{},.05,kerb);
  assert.equal(shallow.ride.bump,0);assert.ok(shallow.speed>0);
});

test('a barely reached kerb edge does not compound its speed penalty',()=>{
  const s=bicycle(2,-Math.PI/2);s.bike.x=-.07;
  const kerb={collide:(from,to)=>({hit:from.x<0&&to.x>=0,normal:{x:-1,z:0},kind:'kerb',height:.12})};
  stepBicycle(s,{},.05,kerb);
  assert.ok(s.bike.x<0&&s.ride.bump===1);
  const afterHit=s.speed;
  stepBicycle(s,{},.05,kerb);
  assert.ok(s.bike.x>0,`crossed to ${s.bike.x} m`);
  assert.ok(s.speed>afterHit-.1,`speed ${s.speed} m/s after ${afterHit} m/s`);
});

test('low kerb crossing does not grant passage through an adjacent tall kerb',()=>{
  const s=bicycle(2,-Math.PI/2);s.bike.x=-.07;
  const kerbs={collide:(from,to)=>({hit:to.x>=0,normal:{x:-1,z:0},kind:'kerb',height:from.x<-.01?.12:.25})};
  stepBicycle(s,{},.05,kerbs);
  assert.equal(s.ride.bump,1);
  stepBicycle(s,{},.05,kerbs);
  assert.equal(s.speed,0);assert.equal(s.blocked,true);
});

test('head-on impact above four metres per second stumbles and locks input briefly',()=>{
  const wall={collide:()=>({hit:true,normal:{x:-1,z:0},kind:'wall'})};
  const s=bicycle(5,-Math.PI/2);
  stepBicycle(s,{},.05,wall);assert.equal(s.speed,0);assert.equal(s.blocked,true);near(s.ride.stumble,.6,1e-10);
  run(s,.5,{forward:1});assert.equal(s.speed,0);assert.equal(s.blocked,true);
  run(s,.2,{forward:1});assert.ok(s.speed>0);
});

test('equal input sequences are deterministic and remain finite under random controls',()=>{
  let seed=1927;const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
  const inputs=Array.from({length:12000},()=>({forward:random()*2-1,turn:random()*2-1,sprint:random()>.8}));
  const a=bicycle(),b=bicycle();
  const context={surfaceAt:p=>({kind:p.x>0?'grass':'wet'}),slopeAt:p=>Math.sin(p.z*.1)*.04,
    clearAt:p=>Math.abs(p.x)<30&&Math.abs(p.z)<30&&Math.hypot(p.x-3,p.z+3)>2};
  for(const input of inputs){
    stepBicycle(a,input,.05,context);stepBicycle(b,input,.05,context);
    for(const value of [a.bike.x,a.bike.z,a.bike.yaw,a.speed,a.steer,a.lean,a.phase,a.wheelAngle,a.ride.accel,a.ride.power])assert.ok(Number.isFinite(value));
  }
  assert.deepEqual(a,b);
  for(const value of [a.bike.x,a.bike.z,a.bike.yaw,a.speed,a.steer,a.lean,a.phase,a.wheelAngle,a.ride.accel,a.ride.power])assert.ok(Number.isFinite(value));
});

test('partial or invalid saved ride state cannot poison the next step',()=>{
  assert.equal(createRideState(NaN).mass,85);assert.equal(createRideState(null).mass,85);
  const s=bicycle();s.ride={mass:NaN,power:NaN,bump:NaN,stumble:NaN,brakeHold:NaN};
  stepBicycle(s,{forward:1},dt);
  assert.equal(s.ride.mass,85);
  for(const value of [s.speed,s.ride.power,s.ride.bump,s.ride.stumble,s.ride.effort,s.ride.accel,s.ride.brakeHold])assert.ok(Number.isFinite(value));
  s.ride.power=900;stepBicycle(s,{},dt);
  assert.ok(s.ride.power<500);
});
