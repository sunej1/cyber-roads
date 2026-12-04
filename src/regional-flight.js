import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';
import { steerFlight } from './flight-controls.js';
import { transit, unit } from './regional-plan.js';

const section=transit.section(0,0),{bridge,rails}=section;
const toWorld=(p,y)=>new Vector3(p[0]*unit,y,p[1]*unit);
const mid=(a,b,t)=>a.map((n,k)=>n+(b[k]-n)*t);
const west=rails[0].points,east=rails[1].points;
const course=[toWorld(mid(bridge.a,bridge.b,.70),83),toWorld(bridge.b,76),
  ...[.51,.62,.72].map(t=>toWorld(west[Math.floor(west.length*t)],68)),
  ...[.70,.58,.43,.32].map(t=>toWorld(east[Math.floor(east.length*t)],74)),
  toWorld([bridge.a[0]-.65,bridge.a[1]-1.8],103),toWorld([bridge.a[0]-.72,bridge.a[1]-.35],76)];
const route=new CatmullRomCurve3(course,true),length=route.getLength(),tangent=new Vector3();
export const routeSamples=route.getSpacedPoints(450);
const bearing=v=>Math.atan2(v.x,-v.z);
export function nearestStation([x,z]){
  let best=Infinity,index=0;
  routeSamples.forEach((p,i)=>{const d=(p.x-x)**2+(p.z-z)**2;if(d<best){best=d;index=i;}});
  return index/(routeSamples.length-1);
}
export function newFlight(station=0){
  return {position:route.getPointAt(station),station,yaw:bearing(route.getTangentAt(station)),speed:0,lift:0,bank:0,pitch:0,distance:0,warning:0};
}
export function surveyFlight(district){
  const f=newFlight();
  if(district?.focus){
    f.position.copy(toWorld(district.focus,78));f.yaw=Math.PI/2-district.angle;
  }else{
    f.position.copy(toWorld([bridge.a[0]-.31,bridge.a[1]+.46],78));
    const aim=mid(bridge.a,bridge.b,.4);f.yaw=Math.atan2(aim[0]-f.position.x/unit,f.position.z/unit-aim[1]);
  }
  return f;
}
export function advanceFlight(f,input,guided,dt,blocked,roofAt){
  if(!guided){f.warning=Math.max(0,f.warning-dt);steerFlight(f,input,dt,5,undefined,blocked);return;}
  f.speed=MathUtils.damp(f.speed,55,1.15,dt);
  const lastHeight=f.position.y,step=f.speed*dt; f.station=(f.station+step/length)%1;route.getPointAt(f.station,f.position);
  if(roofAt){
    let desired=f.position.y;
    for(const ahead of [0,30,75,150]){
      route.getPointAt((f.station+ahead/length)%1,tangent);
      desired=Math.max(desired,roofAt(tangent.x,tangent.z,-Infinity,10)+12-ahead*.18);
    }
    f.position.y=Math.max(roofAt(f.position.x,f.position.z,-Infinity,7)+9,
      MathUtils.damp(lastHeight,desired,1.8,dt));
  }
  route.getTangentAt(f.station,tangent);
  const delta=bearing(tangent)-f.yaw,turn=Math.atan2(Math.sin(delta),Math.cos(delta));
  f.yaw+=turn*(1-Math.exp(-6*dt));f.bank=MathUtils.damp(f.bank,-MathUtils.clamp(turn*1.6,-.4,.4),4,dt);
  f.pitch=MathUtils.damp(f.pitch,-tangent.y*.9,4,dt);f.distance+=step;
}
