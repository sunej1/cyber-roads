import { FLOOR_HEIGHT, volume } from './core.js';

// Style coordinates use the long and short axes of the lot's inscribed rectangle.
export function point(frame,x,z){
  const u=x*frame.width,v=z*frame.depth,cs=Math.cos(frame.angle),sn=Math.sin(frame.angle);
  return [frame.center[0]+u*cs-v*sn,frame.center[1]+u*sn+v*cs];
}

export function ellipse(frame,x,z,width,depth,sides,turn=0){
  const cs=Math.cos(turn),sn=Math.sin(turn);
  return Array.from({length:sides},(_,i)=>{
    const a=(i+.5)*2*Math.PI/sides;
    const dx=width*.5*Math.cos(a),dz=depth*.5*Math.sin(a);
    return point(frame,x+(dx*cs-dz*sn)/frame.width,z+(dx*sn+dz*cs)/frame.depth);
  });
}

export function prism(ring,first,last,top=null){
  return volume(ring,first*FLOOR_HEIGHT,last*FLOOR_HEIGHT,top);
}

export function storeys(lot,rng,low,high){
  const density=Math.min(1,Math.max(0,lot.density));
  return Math.round(low+(high-low)*(.66*density*density+.34*rng()));
}
