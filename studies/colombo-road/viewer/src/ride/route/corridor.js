const CELL_SIZE_M=32;
const indexes=new WeakMap();

function buildIndex(corridor){
  const cells=new Map(),segments=[];
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
  for(const road of corridor.roads){
    const points=road.centerline;
    let along=0;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[2]-a[2];
      const length=Math.hypot(dx,dz);
      if(length===0)continue;
      const segment={road,a,b,dx,dz,length,along};
      const index=segments.push(segment)-1;
      const x0=Math.floor(Math.min(a[0],b[0])/CELL_SIZE_M);
      const x1=Math.floor(Math.max(a[0],b[0])/CELL_SIZE_M);
      const z0=Math.floor(Math.min(a[2],b[2])/CELL_SIZE_M);
      const z1=Math.floor(Math.max(a[2],b[2])/CELL_SIZE_M);
      for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
        const key=`${x},${z}`;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(index);
      }
      minX=Math.min(minX,a[0],b[0]);maxX=Math.max(maxX,a[0],b[0]);
      minZ=Math.min(minZ,a[2],b[2]);maxZ=Math.max(maxZ,a[2],b[2]);
      along+=length;
    }
  }
  return {cells,segments,minX,maxX,minZ,maxZ};
}

function getIndex(corridor){
  let index=indexes.get(corridor);
  if(!index){index=buildIndex(corridor);indexes.set(corridor,index);}
  return index;
}

function closest(corridor,point){
  const index=getIndex(corridor);
  if(index.segments.length===0)return null;
  const {x,z}=point;
  if(!Number.isFinite(x)||!Number.isFinite(z))return null;
  let best=null,bestD2=Infinity;
  const seen=new Set();
  const visit=(item)=>{
    if(seen.has(item))return;
    seen.add(item);
    const s=index.segments[item];
    const t=Math.max(0,Math.min(1,((x-s.a[0])*s.dx+(z-s.a[2])*s.dz)/(s.length*s.length)));
    const px=s.a[0]+t*s.dx,pz=s.a[2]+t*s.dz;
    const d2=(x-px)**2+(z-pz)**2;
    if(d2>=bestD2)return;
    bestD2=d2;
    best={road:s.road,along:s.along+t*s.length,offset:(s.dz*(x-px)-s.dx*(z-pz))/s.length,
      heading:Math.atan2(s.dz,s.dx),height:s.a[1]+t*(s.b[1]-s.a[1]),distance:Math.sqrt(d2)};
  };
  if(x<index.minX-96||x>index.maxX+96||z<index.minZ-96||z>index.maxZ+96){
    for(let i=0;i<index.segments.length;i++)visit(i);
    return best;
  }
  const cx=Math.floor(x/CELL_SIZE_M),cz=Math.floor(z/CELL_SIZE_M);
  const maxRing=Math.max(Math.abs(cx-Math.floor(index.minX/CELL_SIZE_M)),
    Math.abs(cx-Math.floor(index.maxX/CELL_SIZE_M)),
    Math.abs(cz-Math.floor(index.minZ/CELL_SIZE_M)),
    Math.abs(cz-Math.floor(index.maxZ/CELL_SIZE_M)))+1;
  for(let ring=0;ring<=maxRing;ring++){
    for(let gx=cx-ring;gx<=cx+ring;gx++)for(let gz=cz-ring;gz<=cz+ring;gz++){
      if(ring>0&&gx>cx-ring&&gx<cx+ring&&gz>cz-ring&&gz<cz+ring)continue;
      for(const item of index.cells.get(`${gx},${gz}`)||[])visit(item);
    }
    const reach=Math.min(x-(cx-ring)*CELL_SIZE_M,(cx+ring+1)*CELL_SIZE_M-x,
      z-(cz-ring)*CELL_SIZE_M,(cz+ring+1)*CELL_SIZE_M-z);
    if(best&&best.distance<=reach)break;
  }
  return best;
}

// Distance and lateral offset are in metres. Positive lateral is left of the
// ordered centreline; heading is atan2(delta Z, delta X) in radians.
export function nearestRoadPoint(corridor,point){
  const hit=closest(corridor,point);
  if(!hit)return null;
  return {roadId:hit.road.id,distanceAlong:hit.along,lateralOffset:hit.offset,
    heading:hit.heading,carriagewayHalfWidth:hit.road.carriageway_width_m/2};
}

export function surfaceAt(corridor,point){
  if(!Number.isFinite(point.x)||!Number.isFinite(point.z))return 'outside';
  for(const junction of corridor.junctions){
    const dx=point.x-junction.position[0],dz=point.z-junction.position[2];
    if(dx*dx+dz*dz<=junction.radius_m* junction.radius_m)return 'junction';
  }
  const hit=closest(corridor,point);
  if(!hit)return 'outside';
  const half=hit.road.carriageway_width_m/2;
  if(hit.distance<=half)return 'carriageway';
  if(hit.distance<=half+hit.road.pavement_width_m)return 'pavement';
  return 'outside';
}

export function heightAt(corridor,point){
  return closest(corridor,point)?.height??null;
}

// Signed distance to the nearest-centreline road's carriageway kerb; positive
// on that road. A wider road with a farther centreline is not considered.
export function edgeDistance(corridor,point){
  const hit=closest(corridor,point);
  return hit?hit.road.carriageway_width_m/2-hit.distance:null;
}
