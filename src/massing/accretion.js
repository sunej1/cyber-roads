import { rectangle, finishSpec } from './core.js';
import { prism, storeys } from './style-shapes.js';

export function generateSpec(lot,rng){
  const {frame}=lot,baseFloors=2+Math.floor(rng()*2),volumes=[];
  const base=rectangle(frame,0,0,.86,.67);
  volumes.push(prism(base,0,baseFloors));
  const rise=storeys(lot,rng,3,10),towers=[];
  // Two adjacent piles keep their separate rooflines as each generation adds a room.
  for(const side of [-1,1]){
    let floor=baseFloors;
    const lifts=side===-1?Math.ceil(rise/2):Math.max(1,Math.floor(rise/3));
    for(let level=0;level<lifts;level++){
      const x=side*.225+(rng()-.5)*.035,z=(rng()-.5)*.26;
      const w=.34+.048*rng(),d=.53+.10*rng();
      const turn=(rng()-.5)*.32*Math.min(1,frame.depth/frame.width);
      const room=rectangle(frame,x,z,w,d,turn);
      const height=rng()<.45?1:2;
      volumes.push(prism(room,floor,floor+height));
      if(level===0){
        const sign=z>=0?1:-1;
        const post=rectangle(frame,x,sign*(Math.abs(z)+d*.43),.034,.045);
        if(Math.abs(z)+d*.43>.34)volumes.push(prism(post,0,floor));
      }
      floor+=height;
    }
    towers.push(floor);
  }
  const proxy=[prism(base,0,baseFloors)];
  for(const [i,side] of [-1,1].entries())proxy.push(prism(rectangle(frame,side*.225,side*.07,.36,.60),baseFloors,towers[i]));
  return finishSpec(lot,volumes,proxy);
}
