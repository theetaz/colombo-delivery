import {nearestRoadPoint,heightAt as roadHeightAt} from '../route/corridor.js';
import {SURFACES} from '../physics/bicycle.js';
import {createMovement,localPoint} from '../../cyclist/movement-model.js';
import {pointInPolygon} from './geometry.js';

const CELL=24,EPS=1e-7;
const finite=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function indexItems(items,points){
  const cells=new Map();
  for(const item of items){
    const vertices=points(item),xs=vertices.map(p=>p[0]),zs=vertices.map(p=>p[2]);
    for(let x=Math.floor(Math.min(...xs)/CELL);x<=Math.floor(Math.max(...xs)/CELL);x++){
      for(let z=Math.floor(Math.min(...zs)/CELL);z<=Math.floor(Math.max(...zs)/CELL);z++){
        const key=`${x},${z}`;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(item);
      }
    }
  }
  return (a,b=a,r=0)=>{
    const found=new Set();
    for(let x=Math.floor((Math.min(a.x,b.x)-r)/CELL);x<=Math.floor((Math.max(a.x,b.x)+r)/CELL);x++){
      for(let z=Math.floor((Math.min(a.z,b.z)-r)/CELL);z<=Math.floor((Math.max(a.z,b.z)+r)/CELL);z++){
        for(const item of cells.get(`${x},${z}`)||[])found.add(item);
      }
    }
    return found;
  };
}
function closest(point,a,b){
  const dx=b[0]-a[0],dz=b[2]-a[2],length2=dx*dx+dz*dz;
  const t=length2?clamp(((point.x-a[0])*dx+(point.z-a[2])*dz)/length2,0,1):0;
  const x=a[0]+t*dx,z=a[2]+t*dz;
  return {x,z,distance:Math.hypot(point.x-x,point.z-z)};
}
function triangleHeight(p,a,b,c){
  const det=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
  if(Math.abs(det)<EPS)return null;
  const u=((b[2]-c[2])*(p.x-c[0])+(c[0]-b[0])*(p.z-c[2]))/det;
  const v=((c[2]-a[2])*(p.x-c[0])+(a[0]-c[0])*(p.z-c[2]))/det,w=1-u-v;
  return Math.min(u,v,w)>=-EPS?u*a[1]+v*b[1]+w*c[1]:null;
}
function polygonHeight(point,polygon){
  for(let i=1;i<polygon.length-1;i++){
    const h=triangleHeight(point,polygon[0],polygon[i],polygon[i+1]);if(h!==null)return h;
  }
  return polygon[0][1];
}
function crosses(a,b,c,d){
  const dx=b.x-a.x,dz=b.z-a.z,ex=d[0]-c[0],ez=d[2]-c[2],det=dx*ez-dz*ex;
  if(Math.abs(det)<EPS)return false;
  const cx=c[0]-a.x,cz=c[2]-a.z;
  const t=(cx*ez-cz*ex)/det,u=(cx*dz-cz*dx)/det;
  return t>=0&&t<=1&&u>=0&&u<=1;
}

export function createPhysicsContext(corridor,world){
  const m=world.metadata,b=m.bounds;
  const roads=indexItems([...m.roadPolygons,...m.junctionPolygons],item=>item.polygon);
  const pavements=indexItems(m.pavementPolygons,item=>item.polygon);
  const medians=indexItems(m.medianPolygons,item=>item.polygon);
  const waters=indexItems(m.waterTriangles,triangle=>triangle);
  const walls=indexItems([...m.wallSegments,...m.shorelineSegments],item=>[item.a,item.b]);
  const kerbs=indexItems(m.kerbSegments,item=>[item.a,item.b]);
  const terrain=[];
  const ground=world.meshes.terrain||world.meshes.ground;
  if(ground)for(let i=0;i<ground.indices.length;i+=3){
    terrain.push(Array.from(ground.indices.slice(i,i+3),index=>Array.from(ground.positions.slice(index*3,index*3+3))));
  }
  const grounds=indexItems(terrain,triangle=>triangle);
  const polygonAt=(index,point)=>{for(const item of index(point))if(pointInPolygon(point,item.polygon))return item;return null;};
  const waterAt=point=>{for(const triangle of waters(point))if(pointInPolygon(point,triangle))return true;return false;};
  const inBounds=(p,r=0)=>finite(p)&&p.x>=b.minX+r&&p.x<=b.maxX-r&&p.z>=b.minZ+r&&p.z<=b.maxZ-r;
  function surfaceAt(point){
    if(!inBounds(point))return {kind:'outside',blocked:true,rolling:.2,grip:.45};
    if(polygonAt(roads,point))return {kind:'asphalt',...SURFACES.asphalt};
    if(waterAt(point))return {kind:'lake',blocked:true,rolling:.2,grip:.05};
    const median=polygonAt(medians,point);
    const kind=median?(median.kind==='grass'?'grass':'pavement'):polygonAt(pavements,point)?'pavement':'grass';
    const edge=Math.min(point.x-b.minX,b.maxX-point.x,point.z-b.minZ,b.maxZ-point.z);
    return {kind,...SURFACES[kind],...(edge<12?{rolling:.12}:{} )};
  }
  function heightAt(point){
    const road=polygonAt(roads,point);if(road)return polygonHeight(point,road.polygon);
    const median=polygonAt(medians,point);if(median)return polygonHeight(point,median.polygon);
    const pavement=polygonAt(pavements,point);if(pavement)return polygonHeight(point,pavement.polygon);
    for(const triangle of grounds(point)){
      const h=triangleHeight(point,...triangle);if(h!==null)return h;
    }
    return roadHeightAt(corridor,point)??0;
  }
  function clearAt(point,radius=.34){
    if(!inBounds(point,radius)||waterAt(point))return false;
    for(const edge of walls(point,point,radius))if(closest(point,edge.a,edge.b).distance<radius-EPS)return false;
    return true;
  }
  function collide(from,to,radius=1.05){
    if(!finite(from)||!finite(to))return {hit:true,kind:'wall',normal:{x:0,z:1},height:1};
    const dx=to.x-from.x,dz=to.z-from.z;
    if(Math.hypot(dx,dz)<EPS)return {hit:false};
    // The outer 12 m verge slows travel before the bounded world's last edge.
    if(!inBounds(to,radius)){
      const normal={x:to.x<b.minX+radius?1:to.x>b.maxX-radius?-1:0,z:to.z<b.minZ+radius?1:to.z>b.maxZ-radius?-1:0};
      if(dx*normal.x+dz*normal.z<0)return {hit:true,kind:'wall',normal,height:1,boundary:true};
    }
    let contact=null,best=Infinity;
    for(const edge of [...walls(from,to,radius),...kerbs(from,to,radius)]){
      const start=closest(from,edge.a,edge.b),end=closest(to,edge.a,edge.b);
      const crossed=crosses(from,to,edge.a,edge.b);
      if(!crossed&&(end.distance>radius||end.distance>=start.distance-EPS))continue;
      let nx=from.x-start.x,nz=from.z-start.z,length=Math.hypot(nx,nz);
      if(length<EPS){nx=edge.b[2]-edge.a[2];nz=edge.a[0]-edge.b[0];length=Math.hypot(nx,nz);if(nx*dx+nz*dz>0){nx=-nx;nz=-nz;}}
      if(length<EPS)continue;
      const normal={x:nx/length,z:nz/length};
      if(dx*normal.x+dz*normal.z>=-EPS)continue;
      const distance=Math.max(0,start.distance-radius);
      if(distance<best){best=distance;contact={hit:true,kind:edge.kind==='kerb'?'kerb':'wall',normal,height:edge.height??1,roadId:edge.roadId};}
    }
    if(contact)return contact;
    if(waterAt(to)&&!polygonAt(roads,to)){
      const length=Math.hypot(dx,dz);return {hit:true,kind:'wall',normal:{x:-dx/length,z:-dz/length},height:1};
    }
    return {hit:false};
  }
  function slopeAt(point,heading){
    const hit=nearestRoadPoint(corridor,point);
    if(hit&&polygonAt(roads,point)){
      const road=corridor.roads.find(item=>item.id===hit.roadId);
      if(road.bridge)return 0;
      let along=0;
      for(let i=1;i<road.centerline.length;i++){
        const a=road.centerline[i-1],c=road.centerline[i],dx=c[0]-a[0],dz=c[2]-a[2],length=Math.hypot(dx,dz);
        if(along+length>=hit.distanceAlong-EPS&&length>EPS)return (c[1]-a[1])/length*(-Math.sin(heading)*dx/length-Math.cos(heading)*dz/length);
        along+=length;
      }
    }
    const dx=-Math.sin(heading)*.5,dz=-Math.cos(heading)*.5;
    return heightAt({x:point.x+dx,z:point.z+dz})-heightAt({x:point.x-dx,z:point.z-dz});
  }
  return {surfaceAt,heightAt,slopeAt,collide,clearAt,bounds:b};
}

export function createWorldMovement(corridor,context){
  const state=createMovement(context);
  const gamini=corridor.roads.find(road=>road.name==='Gamini Hall')?.centerline[0]??corridor.roads[0].centerline[0];
  const candidates=corridor.roads.filter(road=>road.length_m>20&&!road.bridge).sort((a,b)=>{
    const distance=r=>Math.hypot(r.centerline[0][0]-gamini[0],r.centerline[0][2]-gamini[2]);return distance(a)-distance(b);
  });
  for(const road of candidates){
    for(let i=2;i<road.centerline.length-2;i++){
      const p=road.centerline[i],next=road.centerline[i+1],yaw=Math.atan2(p[0]-next[0],p[2]-next[2]);
      const axis={x:p[0],z:p[2],yaw};
      for(const side of [1,-1]){
        const bike={...localPoint(axis,-side*(road.carriageway_width_m/2+.7),0),yaw:yaw+(side<0?Math.PI:0)};
        const player={...localPoint(bike,-.6,.2),yaw:bike.yaw};
        if(context.surfaceAt(bike).kind!=='pavement'||context.surfaceAt(player).kind!=='pavement'||!context.clearAt(bike,1.05)||!context.clearAt(player,.42))continue;
        Object.assign(state.bike,bike);Object.assign(state.player,player);return state;
      }
    }
  }
  throw new Error('No clear pavement spawn beside Gamini Hall could be found');
}
