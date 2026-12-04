import { rectangle, finishSpec } from './core.js';
import { ellipse, prism, storeys } from './style-shapes.js';

export function generateSpec(lot,rng){
  const {frame}=lot;
  const rect=(...args)=>rectangle(frame,...args);
  const podium=3+Math.floor(rng()*3),volumes=[];
  const facesWater=lot.district===10,residential=lot.district===6;
  let floors=storeys(lot,rng,residential?16:facesWater?10:20,facesWater?39:residential?36:69);
  // Keep a tiny triangular parcel from acquiring an implausibly thin tower.
  floors=Math.min(floors,Math.max(podium+4,Math.round(frame.depth*(residential?2.4:2.0))));
  const base=rect(0,0,.97,.95);
  volumes.push(prism(base,0,podium));
  if(facesWater){
    // Retreat along the frame axis most closely aligned with the outward water normal.
    const target=lot.waterDirection??lot.frontage?.[0].map((n,i)=>(n+lot.frontage[1][i])/2)??[0,1];
    const cs=Math.cos(frame.angle),sn=Math.sin(frame.angle);
    const u=cs*target[0]+sn*target[1],v=-sn*target[0]+cs*target[1];
    const along=Math.abs(u)>Math.abs(v),sign=Math.sign(along?u:v)||1;
    let lower=podium,last=base,middle;
    const count=Math.min(4,floors-podium);
    for(let i=1;i<=count;i++){
      const depth=.95-.15*i,shift=-sign*.075*i;
      last=along?rect(shift,0,depth,.87):rect(0,shift,.87,depth);
      const upper=podium+Math.round((floors-podium)*i/count);
      volumes.push(prism(last,lower,upper));lower=upper;
      if(i===2)middle=last;
    }
    const step=podium+Math.round((floors-podium)*.48);
    return finishSpec(lot,volumes,[prism(base,0,step),prism(middle??last,step,floors)]);
  }
  if(residential){
    const step=rect(0,0,.80,.75),baseTop=podium+1;
    volumes.push(prism(step,podium,baseTop));
    const depth=frame.depth*.53,width=Math.min(frame.width*.62,depth*1.65);
    const turn=(rng()<.5?-1:1)*(.55+.37*rng());
    // One rotated plate per storey, with at most 30 lofts in the triangle budget.
    floors=Math.min(floors,baseTop+30);
    const sections=floors-baseTop;
    let low=baseTop,plate=ellipse(frame,0,0,width,depth,7);
    for(let i=1;i<=sections;i++){
      const t=i/sections,high=baseTop+Math.round((floors-baseTop)*t);
      const next=ellipse(frame,0,0,width*(1-.18*t),depth*(1-.18*t),7,turn*t);
      volumes.push(prism(plate,low,high,next));low=high;plate=next;
    }
    const box=rect(0,0,.79*width/frame.width,.79*depth/frame.depth);
    const rotated=rect(0,0,.67*width/frame.width,.67*depth/frame.depth,turn);
    return finishSpec(lot,volumes,[prism(base,0,baseTop),prism(box,baseTop,floors,rotated)]);
  }
  const shoulder=podium+Math.max(1,Math.round((floors-podium)*.53));
  const crown=Math.max(shoulder+1,floors-Math.max(2,Math.round((floors-podium)*.22)));
  const lower=rect(0,0,.73,.70),upper=rect(.025,0,.58,.60),cap=rect(.025,0,.51,.53);
  volumes.push(prism(lower,podium,shoulder),prism(upper,shoulder,crown,cap));
  const roof=prism(cap,crown,floors);
  // One long sloping shoulder leaves an asymmetric chisel crown.
  const rightHigh=rng()<.5,cs=Math.cos(frame.angle),sn=Math.sin(frame.angle);
  roof.topHeights=cap.map(([x,z])=>{
    const right=(x-frame.center[0])*cs+(z-frame.center[1])*sn>0;
    return right===rightHigh?roof.y1:roof.y0+.18*(roof.y1-roof.y0);
  });
  volumes.push(roof);
  return finishSpec(lot,volumes,[prism(base,0,podium),prism(lower,podium,crown,cap),roof]);
}
