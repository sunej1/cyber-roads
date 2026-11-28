import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';
import { districts, point, terrainHeight } from './estuary-plan.js';
import { steerFlight } from './flight-controls.js';

const course=[];
function waypoint(d,u,v,altitude) {
  const [x,z]=point(districts[d],u,v);
  course.push(new Vector3(x,altitude,z));
}
// Begin above the working berths, looking up the tideway. Return down the eastern bank.
waypoint(0,.94,.24,63);
waypoint(0,.84,.82,58);
for (let i=1;i<=4;i++) {
  waypoint(i,.68,.28,59);
  waypoint(i,.53,.70,i===4?83:64);
}
waypoint(4,.92,.80,89);
for (const i of [9,8,7,10,6,5]) {
  waypoint(i,i===10?.96:.68,.70,76);
  waypoint(i,.52,.29,58);
}
waypoint(5,.88,.12,58);
waypoint(0,1.13,.05,62);
export const route=new CatmullRomCurve3(course,true);
route.arcLengthDivisions=2400;
export const samples=route.getSpacedPoints(1200);
const length=route.getLength();
const tangent=new Vector3();
export function nearestStation([x,z]) {
  let best=Infinity,index=0;
  for(let i=0;i<samples.length-1;i++) {
    const p=samples[i],distance=(p.x-x)**2+(p.z-z)**2;
    if(distance<best) { best=distance; index=i; }
  }
  return index/(samples.length-1);
}
const bearing=v=>Math.atan2(v.x,-v.z);
export function newFlight(station=0) {
  return {position:route.getPointAt(station),station,yaw:bearing(route.getTangentAt(station)),
    speed:0,lift:0,bank:0,pitch:0,distance:0,warning:0};
}
export function surveyFlight(district=districts[0]) {
  const flight=newFlight(nearestStation(district.focus));
  if(district===districts[0] || district===districts[10]) {
    const dock=district===districts[0];
    const from=point(district,dock?.968:.985,dock?.065:.14);
    const toward=point(district,dock?1.014:.985,.58);
    flight.position.set(from[0],dock?46:49,from[1]);
    flight.yaw=Math.atan2(toward[0]-from[0],from[1]-toward[1]);
  }
  return flight;
}
export function advanceFlight(f,input,guided,dt) {
  // The tallest train clears the hull at the 35 m navigation floor.
  if(!guided) {
    steerFlight(f,input,dt,35);
    f.position.y=Math.max(f.position.y,terrainHeight(f.position.x,f.position.z)+12);
    return;
  }
  f.speed=MathUtils.damp(f.speed,55,1.15,dt);
  const step=f.speed*dt;
  f.station=(f.station+step/length)%1;
  route.getPointAt(f.station,f.position);
  route.getTangentAt(f.station,tangent);
  const delta=bearing(tangent)-f.yaw;
  const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
  f.yaw+=turn*(1-Math.exp(-6*dt));
  f.bank=MathUtils.damp(f.bank,-MathUtils.clamp(turn*1.6,-.4,.4),4,dt);
  f.pitch=MathUtils.damp(f.pitch,-tangent.y*.9,4,dt);
  f.distance+=step;
}
