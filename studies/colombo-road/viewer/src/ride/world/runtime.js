import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import corridor from '../../../../ride/corridor.json';
import {generateWorld} from './geometry.js';
import {createPhysicsContext,createWorldMovement} from './physics-context.js';
import {createActor} from './actor.js';
import {interact,movementStatus,stepMovement} from '../../cyclist/movement-model.js';
import {nearestRoadPoint} from '../route/corridor.js';

const looks=import.meta.glob('../look/index.js');
const COLOURS={road:0x586166,asphalt:0x586166,carriageway:0x586166,junction:0x586166,
  pavement:0xc4bca6,kerb:0xdad3bb,markings:0xf9edcc,marking:0xf9edcc,
  grass:0x92aa6b,median:0x829a59,ground:0x9fac7b,terrain:0x9fac7b,parks:0x7e9d64,park:0x7e9d64,medianGrass:0x829a59,medianPaved:0xc4bca6,giveWay:0xf9edcc,roundaboutMarking:0xf9edcc,
  water:0x458b9a,shoreline:0xb3a381,parapet:0xa59f8e,bridge:0x586166};
function release(scene){
  const resources=new Set();
  scene.traverse(object=>{
    if(object.geometry)resources.add(object.geometry);
    for(const material of object.material?(Array.isArray(object.material)?object.material:[object.material]):[]){
      resources.add(material);for(const value of Object.values(material))if(value?.isTexture)resources.add(value);
    }
  });
  resources.forEach(resource=>resource.dispose());
}
export async function createRideWorld(host,callbacks={}){
  const scene=new THREE.Scene();scene.background=new THREE.Color(0xc6dde3);scene.fog=new THREE.Fog(0xc6dde3,700,2300);
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
  renderer.domElement.setAttribute('aria-label','Playable Beira Lake route');host.appendChild(renderer.domElement);
  const camera=new THREE.PerspectiveCamera(50,1,.1,3000);
  const hemi=new THREE.HemisphereLight(0xe5f2fc,0x687749,2),sun=new THREE.DirectionalLight(0xffe1aa,2.7);
  sun.position.set(-200,450,200);scene.add(hemi,sun);
  const keys=new Set(),manual={forward:0,turn:0,sprint:false},events=new AbortController();
  let frame=0,disposed=false,actor,observer,look,last=performance.now(),lastReport=0,inspection=false;
  let focus=new THREE.Vector3(),lookStatus='Plain materials';
  const cleanup=()=>{
    if(disposed)return;disposed=true;cancelAnimationFrame(frame);events.abort();observer?.disconnect();
    actor?.dispose();look?.dispose?.();release(scene);renderer.dispose();renderer.domElement.remove();
  };
  try{
    const response=await fetch('/assets/source/context.json');if(!response.ok)throw new Error('Terrain and lake context could not be loaded');
    const source=await response.json(),started=performance.now(),world=generateWorld(corridor,source),generationMs=performance.now()-started;
    const context=createPhysicsContext(corridor,world),movement=createWorldMovement(corridor,context);
    for(const [name,data] of Object.entries(world.meshes)){
      if(!data.indices.length)continue;
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(data.positions,3));
      geometry.setAttribute('uv',new THREE.BufferAttribute(data.uvs,2));geometry.setIndex(new THREE.BufferAttribute(data.indices,1));geometry.computeVertexNormals();
      const material=new THREE.MeshStandardMaterial({color:COLOURS[name]??0xaaa58c,roughness:name==='water'?.35:.95,side:THREE.DoubleSide});
      const mesh=new THREE.Mesh(geometry,material);mesh.name=`corridor:${name}`;scene.add(mesh);
    }
    actor=await createActor(scene,context.heightAt);
    const landmark=await new GLTFLoader().loadAsync('/streets/composition/landmark-lod.glb');
    landmark.scene.position.set(0,context.heightAt({x:0,z:0}),0);landmark.scene.name='Lotus Tower';scene.add(landmark.scene);
    if(new URLSearchParams(location.search).get('look')==='illustrated'){
      const load=looks['../look/index.js'];
      if(load){
        const module=await load();look=await module.createIllustratedLook({scene,camera,renderer});lookStatus='Illustrated';
      }else lookStatus='Illustrated look unavailable · plain materials';
    }
    const roads=new Map(corridor.roads.map(road=>[road.id,road]));
    const position=()=>movement.mode==='foot'||movement.mode==='approach'?movement.player:movement.bike;
    function follow(snap=false){
      inspection=false;const p=position(),h=context.heightAt(p);focus.set(p.x,h+1.1,p.z);
      if(snap){camera.position.set(p.x+Math.sin(p.yaw)*5.5,h+3.9,p.z+Math.cos(p.yaw)*5.5);camera.lookAt(focus);}
    }
    function overview(){
      inspection=true;const b=world.metadata.bounds;focus.set((b.minX+b.maxX)/2,0,(b.minZ+b.maxZ)/2);
      camera.position.set(focus.x,1500,focus.z+650);camera.lookAt(focus);
    }
    function clearInput(){keys.clear();manual.forward=manual.turn=0;manual.sprint=false;}
    function pause(value){movement.paused=Boolean(value);clearInput();}
    function keydown(event){
      if(/INPUT|TEXTAREA|SELECT|BUTTON/.test(event.target?.tagName))return;
      if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyE','Space'].includes(event.code))event.preventDefault();
      if(event.code==='KeyE'&&!event.repeat)interact(movement);
      else if(event.code==='Space'&&!event.repeat)pause(!movement.paused);
      else keys.add(event.code);
    }
    window.addEventListener('keydown',keydown,{signal:events.signal});
    window.addEventListener('keyup',event=>keys.delete(event.code),{signal:events.signal});
    window.addEventListener('blur',clearInput,{signal:events.signal});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInput();},{signal:events.signal});
    function resize(){
      const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
      renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();look?.resize?.(w,h);
    }
    observer=new ResizeObserver(resize);observer.observe(host);resize();follow(true);actor.update(movement,0);
    function snapshot(){
      const p=position(),nearest=nearestRoadPoint(corridor,p);
      return {...movementStatus(movement),speed:Math.abs(movement.mode==='ride'?movement.speed:movement.walkSpeed)*3.6,
        position:{...p},road:roads.get(nearest?.roadId)?.name||'Unnamed road',surface:context.surfaceAt(p).kind,
        drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,generationMs,look:lookStatus,inspection};
    }
    function render(now){
      if(disposed)return;const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
      const forward=THREE.MathUtils.clamp((keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)+manual.forward,-1,1);
      const turn=THREE.MathUtils.clamp((keys.has('KeyA')||keys.has('ArrowLeft')?1:0)-(keys.has('KeyD')||keys.has('ArrowRight')?1:0)+manual.turn,-1,1);
      stepMovement(movement,{forward,turn,sprint:manual.sprint||keys.has('ShiftLeft')||keys.has('ShiftRight')},dt);
      actor.update(movement,movement.paused?0:dt);
      if(!inspection){
        const p=position(),h=context.heightAt(p),target=new THREE.Vector3(p.x,h+1.1,p.z);
        focus.lerp(target,1-Math.exp(-dt*4));
        const offset=new THREE.Vector3(Math.sin(p.yaw)*5.5,2.8,Math.cos(p.yaw)*5.5);
        camera.position.lerp(target.add(offset),1-Math.exp(-dt*3));camera.lookAt(focus);
      }
      look?.update?.(dt,{time:movement.clock,position:position()});
      if(look?.render)look.render();else renderer.render(scene,camera);
      if(now-lastReport>150){lastReport=now;callbacks.onState?.(snapshot());}
      frame=requestAnimationFrame(render);
    }
    frame=requestAnimationFrame(render);
    callbacks.onReady?.({corridor,bounds:world.metadata.bounds,stats:world.stats,generationMs});
    return {dispose:cleanup,follow:()=>follow(true),overview,pause,interact:()=>interact(movement),
      setMovement(input={}){Object.assign(manual,{forward:0,turn:0,sprint:false},input);},clearInput,
      stats:()=>({...snapshot(),geometry:world.stats,movement:{...movement,context:undefined,player:{...movement.player},bike:{...movement.bike}}}),
    };
  }catch(error){cleanup();throw error;}
}
