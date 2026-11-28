import {createMovement,stepMovement,angleDelta} from '../../cyclist/movement-model.js';

export function traversalPath(corridor){
  const roads=new Map(corridor.roads.map(road=>[road.id,road])),points=[];
  for(const item of corridor.traversal){
    const road=roads.get(item.road_id);
    const line=item.direction==='reverse'?[...road.centerline].reverse():road.centerline;
    for(const p of line){
      const previous=points.at(-1);if(previous&&Math.hypot(p[0]-previous.x,p[2]-previous.z)<1e-6)continue;
      points.push({x:p[0],z:p[2],along:previous?previous.along+Math.hypot(p[0]-previous.x,p[2]-previous.z):0});
    }
  }
  return points;
}
// Deterministic steering-only controller; propulsion remains held forward.
export function scriptedRide(corridor,context,{distance=500,seconds=240,dt=1/60}={}){
  const path=traversalPath(corridor),state=createMovement(context);
  state.mode='ride';Object.assign(state.bike,path[0],{yaw:Math.atan2(path[0].x-path[1].x,path[0].z-path[1].z)});
  let travelled=0,index=0,blockedFrames=0,maxDeviation=0,progress=0,elapsed=0;
  for(let frame=0;frame<Math.ceil(seconds/dt);frame++){
    const bike=state.bike;let closest=Infinity,bestIndex=index;
    for(let i=index;i<Math.min(index+15,path.length-1);i++){
      const a=path[i],b=path[i+1],dx=b.x-a.x,dz=b.z-a.z,length2=dx*dx+dz*dz;
      const t=Math.max(0,Math.min(1,((bike.x-a.x)*dx+(bike.z-a.z)*dz)/length2));
      const separation=Math.hypot(bike.x-a.x-t*dx,bike.z-a.z-t*dz);
      if(separation<closest){closest=separation;bestIndex=i;progress=a.along+t*Math.sqrt(length2);}
    }
    index=bestIndex;maxDeviation=Math.max(maxDeviation,closest);
    let targetIndex=index+1;const lookahead=Math.max(3,Math.abs(state.speed)*.7);
    while(targetIndex<path.length-1&&path[targetIndex].along<progress+lookahead)targetIndex++;
    const target=path[targetIndex],desired=Math.atan2(bike.x-target.x,bike.z-target.z),error=angleDelta(bike.yaw,desired);
    const targetDistance=Math.hypot(target.x-bike.x,target.z-bike.z);
    const steer=Math.atan(2*1.093*Math.sin(error)/Math.max(targetDistance,.1));
    const grip=context.surfaceAt(bike).grip??.7;
    const limit=Math.min(.57,Math.atan(grip*9.81*.72*1.093/Math.max(state.speed*state.speed,.01)));
    const before={x:bike.x,z:bike.z};stepMovement(state,{forward:1,turn:Math.max(-1,Math.min(1,steer/limit))},dt);
    travelled+=Math.hypot(bike.x-before.x,bike.z-before.z);elapsed=(frame+1)*dt;
    if(state.blocked)blockedFrames++;
    if(progress>=distance)return {complete:true,progress,travelled,seconds:elapsed,blockedFrames,maxDeviation,state};
  }
  return {complete:false,progress,travelled,seconds:elapsed,blockedFrames,maxDeviation,state};
}
