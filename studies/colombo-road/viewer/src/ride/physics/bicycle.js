const G=9.81,WHEELBASE=1.093,WHEEL_RADIUS=.349;
const CRUISE_POWER=90,SPRINT_POWER=290,LAUNCH_CRUISE_POWER=250,LAUNCH_SPRINT_POWER=500;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const finite=(value,fallback)=>Number.isFinite(value)?value:fallback;
const response=(dt,seconds)=>1-Math.exp(-dt/seconds);
const smooth=value=>{const t=clamp(value,0,1);return t*t*(3-2*t);};
const riderPower=(speed,sprint)=>sprint?
  SPRINT_POWER+(LAUNCH_SPRINT_POWER-SPRINT_POWER)*(1-smooth((speed-12/3.6)/(13/3.6))):
  CRUISE_POWER+(LAUNCH_CRUISE_POWER-CRUISE_POWER)*(1-smooth((speed-8/3.6)/(10/3.6)));

export const SURFACES=Object.freeze({
  asphalt:Object.freeze({rolling:.006,grip:.70}),
  pavement:Object.freeze({rolling:.012,grip:.58}),
  grass:Object.freeze({rolling:.040,grip:.45}),
  wet:Object.freeze({rolling:.009,grip:.38}),
  gravel:Object.freeze({rolling:.022,grip:.48}),
});

export function createRideState(mass=85){
  const safeMass=finite(mass,85);
  return{mass:safeMass>0?safeMass:85,power:0,accel:0,effort:0,surface:'asphalt',bump:0,stumble:0,brakeHold:0};
}

function surfaceAt(context,point){
  const sample=context?.surfaceAt?.(point),kind=SURFACES[sample?.kind]?sample.kind:'asphalt',base=SURFACES[kind];
  return{kind,rolling:clamp(finite(sample?.rolling,base.rolling),0,.2),grip:clamp(finite(sample?.grip,base.grip),.05,1.2)};
}

function contactNormal(context,to,radius,dx,dz){
  if(!context?.clearAt)return{x:-dx,z:-dz};
  for(const distance of [.0001,.001,.01,.12,.36,.8,1.5]){
    let x=0,z=0;
    for(const [ax,az] of [[1,0],[-1,0],[0,1],[0,-1]]){
      if(context.clearAt({x:to.x+ax*distance,z:to.z+az*distance},radius)){x+=ax;z+=az;}
    }
    const length=Math.hypot(x,z);
    if(length>.001)return{x:x/length,z:z/length};
  }
  const length=Math.hypot(dx,dz)||1;
  return{x:-dx/length,z:-dz/length};
}

function contactAt(context,from,to,radius){
  const result=context?.collide?.(from,to,radius);
  if(result?.hit){
    const length=Math.hypot(result.normal?.x||0,result.normal?.z||0);
    const normal=length>.001?{x:result.normal.x/length,z:result.normal.z/length}:contactNormal(context,to,radius,to.x-from.x,to.z-from.z);
    return{...result,normal};
  }
  if(result||!context?.clearAt||context.clearAt(to,radius))return null;
  return{hit:true,kind:'wall',normal:contactNormal(context,to,radius,to.x-from.x,to.z-from.z)};
}

function travel(s,dt,context){
  const oldSpeed=s.speed,oldYaw=s.bike.yaw;
  const yaw=oldYaw+oldSpeed/WHEELBASE*Math.tan(s.steer)*dt;
  let dx=-Math.sin(yaw)*oldSpeed*dt,dz=-Math.cos(yaw)*oldSpeed*dt;
  const from={x:s.bike.x,z:s.bike.z},to={x:from.x+dx,z:from.z+dz};
  let contact=contactAt(context,from,to,1.05);
  const crossing=s.ride.kerb;
  if(contact?.kind==='kerb'&&finite(contact.height,Infinity)<=.15&&crossing&&Math.hypot(from.x-crossing.x,from.z-crossing.z)<.5&&
    contact.normal.x*crossing.nx+contact.normal.z*crossing.nz>.95)contact=null;
  if(contact){
    const normal=contact.normal,normalSpeed=-(dx*normal.x+dz*normal.z)/dt;
    const steep=normalSpeed>Math.abs(oldSpeed)*Math.sin(35*Math.PI/180);
    if(contact.kind==='kerb'&&finite(contact.height,Infinity)<=.15&&Math.abs(oldSpeed)<2.5&&steep){
      s.speed*=.65;s.ride.bump=1;
      dx*=.65;dz*=.65;
      s.ride.kerb={x:from.x,z:from.z,nx:normal.x,nz:normal.z,seconds:.3};
    }else if(normalSpeed>4){
      s.speed=0;s.ride.stumble=.6;s.blocked=true;return;
    }else{
      const into=Math.min(0,dx*normal.x+dz*normal.z);
      dx=(dx-into*normal.x)*.88;dz=(dz-into*normal.z)*.88;
      s.speed=Math.sign(oldSpeed)*Math.hypot(dx,dz)/dt;
      if(Math.abs(s.speed)<1e-6){dx=0;dz=0;s.speed=0;}
      s.blocked=true;
      const slide={x:from.x+dx,z:from.z+dz};
      if(context?.collide?.(from,slide,1.05)?.hit){dx=0;dz=0;s.speed=0;}
      if(context?.clearAt&&!context.clearAt(slide,1.05)){
        const fraction=[.75,.5,.25,0].find(part=>context.clearAt({x:from.x+dx*part,z:from.z+dz*part},1.05));
        dx*=fraction??0;dz*=fraction??0;
        s.speed=Math.sign(oldSpeed)*Math.hypot(dx,dz)/dt;
      }
      if(Math.hypot(dx,dz)>.00001)s.bike.yaw=Math.atan2(-dx*Math.sign(oldSpeed),-dz*Math.sign(oldSpeed));
    }
  }
  s.bike.x+=dx;s.bike.z+=dz;
  if(!contact||contact.kind==='kerb'&&s.ride.bump===1)s.bike.yaw=yaw;
  const distance=Math.hypot(dx,dz)*Math.sign(oldSpeed);
  s.wheelAngle-=distance/WHEEL_RADIUS;
  if(s.ride.pedalling&&distance>0)s.phase+=distance/(WHEEL_RADIUS*2.8);
  const curvature=Math.tan(s.steer)/WHEELBASE;
  const bank=clamp(Math.atan(s.speed*s.speed*curvature/G),-.35,.35);
  s.lean+=(bank-s.lean)*response(dt,.16);
}

export function stepBicycle(s,input={},seconds,context=s.context){
  if(!Number.isFinite(seconds)||seconds<=0)return s;
  const dt=Math.min(seconds,.05),ride=s.ride??(s.ride=createRideState());
  ride.mass=finite(ride.mass,85)>0?finite(ride.mass,85):85;
  ride.power=clamp(finite(ride.power,0),0,LAUNCH_SPRINT_POWER);
  ride.accel=finite(ride.accel,0);ride.effort=clamp(finite(ride.effort,0),0,1);
  ride.bump=clamp(finite(ride.bump,0),0,1);ride.stumble=clamp(finite(ride.stumble,0),0,.6);
  ride.brakeHold=clamp(finite(ride.brakeHold,0),0,.9);
  if(ride.kerb&&(!Number.isFinite(ride.kerb.x)||!Number.isFinite(ride.kerb.z)||!Number.isFinite(ride.kerb.seconds)))ride.kerb=null;
  if(ride.kerb){ride.kerb.seconds-=dt;if(ride.kerb.seconds<=0)ride.kerb=null;}
  s.blocked=false;
  ride.bump=Math.max(0,ride.bump-dt*4);
  if(ride.stumble>0){
    ride.stumble=Math.max(0,ride.stumble-dt);ride.accel=0;ride.effort=0;ride.power=0;ride.brakeHold=0;ride.pedalling=false;
    s.speed=0;s.blocked=true;s.steer*=Math.exp(-dt*5);s.lean*=Math.exp(-dt*7);
    return s;
  }
  const forward=clamp(finite(input.forward,0),-1,1),turn=clamp(finite(input.turn,0),-1,1);
  const surface=surfaceAt(context,s.bike),grade=clamp(finite(context?.slopeAt?.(s.bike,s.bike.yaw),0),-.3,.3);
  ride.surface=surface.kind;
  if(forward<0&&!s.brakeHeld)s.brakeOnly=s.speed>.02;
  s.brakeHeld=forward<0;
  ride.brakeHold=forward===-1?Math.min(.9,ride.brakeHold+dt):0;
  const pedalling=forward>0;
  ride.pedalling=pedalling;
  const targetPower=pedalling?riderPower(Math.max(0,s.speed),Boolean(input.sprint))*forward:0;
  ride.power+=(targetPower-ride.power)*response(dt,.4);
  ride.effort=clamp(ride.power/LAUNCH_SPRINT_POWER,0,1);
  const oldSpeed=s.speed,mass=ride.mass,absSpeed=Math.abs(oldSpeed);
  const rolling=surface.rolling*G*gradeCos(grade),aero=.5*1.2*.5*absSpeed*absSpeed/mass;
  const resistance=absSpeed>.001?Math.sign(oldSpeed)*(rolling+aero):0;
  const gravity=-G*grade/Math.sqrt(1+grade*grade);
  let drive=0;
  if(pedalling){
    drive=Math.min(125*forward,ride.power/Math.max(absSpeed,1.5))/mass;
  }
  let brake=0;
  if(forward<0){
    if(s.brakeOnly||oldSpeed>0){
      const request=forward===-1?3+3*smooth((ride.brakeHold-.35)/.55):-forward*6;
      brake=Math.min(request,surface.grip*G*.84);
    }else{
      s.speed=Math.max(-.65,oldSpeed-1.2*-forward*dt);
      steerAndTravel(s,turn,dt,context,surface);
      ride.accel=(s.speed-oldSpeed)/dt;
      return s;
    }
  }
  let acceleration=drive-resistance+gravity-brake;
  s.speed=oldSpeed+acceleration*dt;
  if(forward<0&&s.brakeOnly)s.speed=Math.max(0,s.speed);
  if(!pedalling&&forward>=0&&Math.sign(oldSpeed)!==Math.sign(s.speed)&&Math.abs(gravity)<rolling)s.speed=0;
  if(!Number.isFinite(s.speed))s.speed=0;
  steerAndTravel(s,turn,dt,context,surface);
  ride.accel=(s.speed-oldSpeed)/dt;
  return s;
}

function gradeCos(grade){return 1/Math.sqrt(1+grade*grade);}

function steerAndTravel(s,turn,dt,context,surface){
  const speed=Math.abs(s.speed),grip=surface.grip*G*.72;
  const gripLimit=Math.atan(grip*WHEELBASE/Math.max(speed*speed,.01));
  const limit=Math.min(.57,gripLimit);
  const target=turn*limit;
  s.steer+=(target-s.steer)*response(dt,turn?.17:.24);
  s.steer=clamp(s.steer,-limit,limit);
  travel(s,dt,context);
}
