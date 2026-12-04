import { FLOOR_HEIGHT as floor, rectangle, finishSpec } from './core.js';
import { ellipse, prism, storeys } from './style-shapes.js';

export function generateSpec(lot,rng){
  const {frame}=lot,rect=(...args)=>rectangle(frame,...args);
  const dock=lot.district===9,volumeList=[];
  const shedHeight=storeys(lot,rng,1,4);
  const shed=rect(-.17,-.13,.58,.57);
  volumeList.push(prism(shed,0,shedHeight));
  // Sawtooth bays face consistently along the shed; a gabled shed has mirrored pitches.
  const sawtooth=!dock && rng()<.72,bays=sawtooth?3:2;
  for(let i=0;i<bays;i++){
    const piece=rect(-.17,-.415+.57*(i+.5)/bays,.58,.57/bays);
    const roof=prism(piece,shedHeight,shedHeight+1);
    const midX=piece.reduce((s,p)=>s+p[0]/4,0),midZ=piece.reduce((s,p)=>s+p[1]/4,0);
    const heights=piece.map(([x,z])=>(z-midZ)*Math.cos(frame.angle)-(x-midX)*Math.sin(frame.angle));
    roof.topHeights=heights.map(d=>(d>0)===(sawtooth || i===0)?roof.y1:roof.y0+.12*floor);
    volumeList.push(roof);
  }
  if(dock){
    // Container bays compose three broad freight stacks across the apron.
    for(let i=0;i<3;i++){
      const stack=rect(.25,-.32+i*.16,.31,.13);
      const tiers=1+Math.floor(rng()*3);
      volumeList.push(prism(stack,0,tiers));
      if(tiers>1)volumeList.push(prism(rect(.22,-.32+i*.16,.22,.12),tiers,tiers+1));
    }
    const portal=storeys(lot,rng,3,7);
    for(const x of [-.28,.18])volumeList.push(prism(rect(x,.31,.085,.17),0,portal));
    const crosshead=rect(-.05,.31,.57,.13);
    volumeList.push(prism(crosshead,portal,portal+.65));
    const tower=rect(.16,.31,.11,.13);
    volumeList.push(prism(tower,portal+.65,portal+2.65));
    const jib=rect(.03,.31,.49,.09);
    volumeList.push(prism(jib,portal+2.65,portal+3.05));
    const proxy=[prism(shed,0,shedHeight+1)];
    for(const x of [-.28,.18])proxy.push(prism(rect(x,.31,.085,.16),0,portal));
    proxy.push(prism(crosshead,portal,portal+.65),prism(tower,portal+.65,portal+2.65),prism(jib,portal+2.65,portal+3.05));
    return finishSpec(lot,volumeList,proxy);
  }
  const siloHeight=storeys(lot,rng,4,11);
  const diameter=Math.min(frame.width*.23,frame.depth*.23);
  for(let i=0;i<2;i++){
    const tank=ellipse(frame,.30,-.27+i*.29,diameter,diameter,10);
    volumeList.push(prism(tank,0,siloHeight-i));
  }
  const stackDiameter=Math.min(frame.width*.11,frame.depth*.14);
  const stack=ellipse(frame,.32,.32,stackDiameter,stackDiameter,8);
  const chimney=siloHeight+2+Math.floor(rng()*3);
  volumeList.push(prism(stack,0,chimney,ellipse(frame,.32,.32,stackDiameter*.68,stackDiameter*.68,8)));
  for(const x of [-.38,-.04])volumeList.push(prism(rect(x,.32,.065,.10),0,2));
  volumeList.push(prism(rect(-.21,.32,.44,.10),2,2.6));
  return finishSpec(lot,volumeList,[prism(shed,0,shedHeight+1),prism(rect(.30,-.12,.17,.45),0,siloHeight),
    prism(rect(.32,.32,stackDiameter/frame.width,stackDiameter/frame.depth),0,chimney)]);
}
