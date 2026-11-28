import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createRiderContacts} from '../../cyclist/rider-contacts.js';
import {walkTiming,WALK_STRIDE_METRES} from '../../cyclist/walking.js';

const UP=new THREE.Vector3(0,1,0),AXLE=new THREE.Vector3(1,0,0);
const smooth=value=>{const t=THREE.MathUtils.clamp(value,0,1);return t*t*(3-2*t);};

// Local binding preserves the existing environment's clip sampling and contacts.
export async function createActor(scene,heightAt){
  const loader=new GLTFLoader();
  const results=await Promise.allSettled([
    loader.loadAsync('/cyclist/courier-movement.glb'),
    loader.loadAsync('/cyclist/bicycle-fitted.glb'),
  ]);
  for(const result of results)if(result.status==='fulfilled')scene.add(result.value.scene);
  const failure=results.find(result=>result.status==='rejected');
  if(failure)throw failure.reason;
  const [riderGltf,bikeGltf]=results.map(result=>result.value);
  const rider=riderGltf.scene,bike=bikeGltf.scene;
  const actorRoot=new THREE.Group(),actorLean=new THREE.Group(),bikeRoot=new THREE.Group(),bikeLean=new THREE.Group();
  actorRoot.add(actorLean);bikeRoot.add(bikeLean);actorLean.add(rider);bikeLean.add(bike);scene.add(actorRoot,bikeRoot);
  const mixer=new THREE.AnimationMixer(rider),actions={},rest=new Map();
  for(const name of ['Stand','Walk','Mount','Dismount','Pedal']){
    const clip=riderGltf.animations.find(candidate=>candidate.name===name||candidate.name.endsWith(`|${name}`));
    if(!clip)throw new Error(`Required movement clip is missing: ${name}`);
    const action=actions[name]=mixer.clipAction(clip).play();
    action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.paused=true;action.setEffectiveWeight(0);
  }
  for(const name of ['FrontWheel','RearWheel'])rest.set(name,bike.getObjectByName(name).quaternion.clone());
  const frontRest=bike.getObjectByName('FrontAssembly').quaternion.clone();
  const playAt=(name,time,weight=1)=>{
    const action=actions[name];action.enabled=true;action.setEffectiveWeight(weight);
    action.time=Math.min(action.getClip().duration,Math.max(0,time));
  };
  playAt('Pedal',0);mixer.update(0);scene.updateMatrixWorld(true);
  const contacts=createRiderContacts(rider,bike);
  let walkWeight=0;
  return {
    update(state,dt){
      for(const action of Object.values(actions))action.setEffectiveWeight(0);
      const onFoot=state.mode==='foot'||state.mode==='approach';
      const riding=state.mode==='ride'||state.mode==='settle';
      if(onFoot){
        walkWeight+=(Math.min(1,Math.abs(state.walkSpeed)/.8)-walkWeight)*Math.min(1,dt*12);
        const timing=walkTiming(state.walkDistance/WALK_STRIDE_METRES);
        playAt('Stand',state.clock%2,1-walkWeight);playAt('Walk',timing.phase*actions.Walk.getClip().duration,walkWeight);
      }else if(state.mode==='mount')playAt('Mount',state.elapsed);
      else if(state.mode==='dismount')playAt('Dismount',state.elapsed);
      else playAt('Pedal',(((state.phase/(Math.PI*2))%1)+1)%1*actions.Pedal.getClip().duration);
      contacts.restore();mixer.update(0);contacts.capture();
      const point=onFoot?state.player:state.bike;
      actorRoot.position.set(point.x,heightAt(point),point.z);actorRoot.rotation.y=point.yaw;
      if(onFoot){
        const timing=walkTiming(state.walkDistance/WALK_STRIDE_METRES);
        actorRoot.position.x-=Math.sin(point.yaw)*timing.offset*walkWeight;
        actorRoot.position.z-=Math.cos(point.yaw)*timing.offset*walkWeight;
      }
      bikeRoot.position.set(state.bike.x,heightAt(state.bike),state.bike.z);bikeRoot.rotation.y=state.bike.yaw;
      actorLean.rotation.z=onFoot?0:state.lean;actorLean.position.y=onFoot?0:.349*(1-Math.cos(state.lean));
      bikeLean.rotation.z=state.lean;bikeLean.position.y=.349*(1-Math.cos(state.lean));
      for(const name of ['FrontWheel','RearWheel'])bike.getObjectByName(name).quaternion.copy(rest.get(name)).multiply(new THREE.Quaternion().setFromAxisAngle(AXLE,state.wheelAngle));
      bike.getObjectByName('Crank').rotation.x=-state.phase;
      for(const name of ['Pedal_L','Pedal_R'])bike.getObjectByName(name).rotation.x=state.phase;
      bike.getObjectByName('FrontAssembly').quaternion.copy(frontRest).multiply(new THREE.Quaternion().setFromAxisAngle(UP,state.steer));
      const grip=onFoot?0:state.mode==='mount'?smooth((state.elapsed/actions.Mount.getClip().duration-.02)/.21):state.mode==='dismount'?1-smooth((state.elapsed/actions.Dismount.getClip().duration-.78)/.22):1;
      rider.traverse(object=>{if(object.morphTargetDictionary?.HandlebarGrip!==undefined)object.morphTargetInfluences[object.morphTargetDictionary.HandlebarGrip]=grip;});
      scene.updateMatrixWorld(true);if(riding)contacts.solve();
    },
    dispose(){mixer.stopAllAction();mixer.uncacheRoot(rider);},
  };
}
