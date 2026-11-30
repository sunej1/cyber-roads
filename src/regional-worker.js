import { buildInfrastructure, clearStreetFixtures, quaySpans } from './regional-infrastructure.js';
import { cell, colors, plan, transit, unit } from './regional-plan.js';

import { buildStreets, neighborhood } from './street-surfaces.js';
import { roadWidths } from './street-profile.js';

const paving={lot:'#c0b7a3',slab:'#afa999',park:'#899e77',plaza:'#c9bba2',hub:'#9eafa7'};
// Parcels use the green and blue channels for paving and turf.
const surfaces={lot:'#09100e',slab:'#09880a',park:'#0013e5',plaza:'#00f807',hub:'#00e20e'};
const groundChunks=new Map(),regions=new Map();
function ground(x,z){
  const key=x+','+z;
  if(!groundChunks.has(key)){
    if(groundChunks.size>=100)groundChunks.delete(groundChunks.keys().next().value);
    groundChunks.set(key,plan.groundChunk(x,z,cell));
  }
  return groundChunks.get(key);
}
function surroundings(x,z){
  const i=Math.floor(x/4)*4,j=Math.floor(z/4)*4,key=i+','+j;
  if(!regions.has(key)){
    if(regions.size>=12)regions.delete(regions.keys().next().value);
    regions.set(key,transit.region(i-3,j-3,i+7,j+7));
  }
  return regions.get(key);
}
function polygon(ctx,points,dx=0,dz=0){
  ctx.beginPath();points.forEach(([x,z],i)=>i?ctx.lineTo(x+dx,z+dz):ctx.moveTo(x+dx,z+dz));ctx.closePath();ctx.fill();
}
function drawSurface(ctx,bounds,view,physical){
  const [left,top,right,bottom]=bounds,scale=ctx.canvas.width/(right-left);
  ctx.setTransform(scale,0,0,scale,-left*scale,-top*scale);
  ctx.fillStyle=physical?'#00202a':'#a3a391';ctx.fillRect(left,top,right-left,bottom-top);
  const detailed=physical || right-left<7;
  for(let x=Math.floor(left)-1;x<=Math.floor(right)+1;x++)for(let z=Math.floor(top)-1;z<=Math.floor(bottom)+1;z++){
    const c=cell(x,z),[u,v]=c.center,ring=c.shape.ring;
    if(ring.every(p=>p[0]+u<left)||ring.every(p=>p[0]+u>right)||ring.every(p=>p[1]+v<top)||ring.every(p=>p[1]+v>bottom))continue;
    ctx.fillStyle=physical?'rgb(0,'+(18+c.type*3)+','+(28+c.type*2)+')':colors[c.type];polygon(ctx,ring,u,v);
    if(detailed){
      if(!c.parcels){
        const r=Math.max(...ring.map(p=>Math.hypot(...p))),area=[u-r,v-r,u+r,v+r];
        const cuts=plan.reserves(c,plan.water.region(...area));
        // Use a complete corridor survey for the parcel even at a viewport edge.
        c.parcels=plan.water.dryPlots(plan.layout(c).plots,c.center,cuts.concat(surroundings(Math.floor(u),Math.floor(v)).reservations(...area)));
      }
      for(const plot of c.parcels){
        ctx.fillStyle=(physical?surfaces:paving)[plot.kind];polygon(ctx,plot.points);
        ctx.strokeStyle=physical?'#00652a':'rgba(81,83,70,.42)';ctx.lineWidth=.0013;ctx.stroke();
      }
    }else{
      ctx.strokeStyle='#6e7064';ctx.lineWidth=.009;ctx.stroke();
    }
  }
  const hydro=plan.water.region(...bounds);
  if(physical)ctx.globalCompositeOperation='destination-out';
  ctx.fillStyle='#44838a';
  // Fill each river as a continuous strip, avoiding antialias cracks between adjacent survey sections.
  ctx.beginPath();
  for(const zone of hydro.water){
    zone.points.forEach(([x,z],i)=>i?ctx.lineTo(x,z):ctx.moveTo(x,z));ctx.closePath();
  }
  ctx.fill();ctx.globalCompositeOperation='source-over';
  ctx.lineCap='round';ctx.lineJoin='round';
  if(!physical && detailed){
    const groups=new Map();
    for(let x=Math.floor(left);x<Math.ceil(right);x++)for(let z=Math.floor(top);z<Math.ceil(bottom);z++){
      for(const s of ground(x,z)){
        const width=s.width??roadWidths[s.kind],key=s.kind+width;
        if(!groups.has(key))groups.set(key,{kind:s.kind,width,path:new Path2D()});
        const path=groups.get(key).path;
        path.moveTo(x+s.a[0],z+s.a[1]);path.lineTo(x+s.b[0],z+s.b[1]);
      }
    }
    for(const {width,path} of groups.values()){
      ctx.lineWidth=width+.0025;ctx.strokeStyle='#a6a79c';ctx.stroke(path);
    }
    for(const pedestrian of [true,false])for(const {kind,width,path} of groups.values()){
      if((kind==='passage'||kind==='promenade')!==pedestrian)continue;
      ctx.lineWidth=width;ctx.strokeStyle=pedestrian?'#d3c8ac':'#626a69';ctx.stroke(path);
    }
  }else if(!physical){
    ctx.strokeStyle='#e2c39b';ctx.lineWidth=.024;ctx.beginPath();
    for(const {a,b} of hydro.bridges){ctx.moveTo(...a);ctx.lineTo(...b);}ctx.stroke();
  }
  if(physical){
    // Bake deck contact shadows into coverage. Drawing the complete route keeps tile edges continuous.
    ctx.globalCompositeOperation='destination-out';
    for(const line of [...view.highways,...view.rails]){
      ctx.beginPath();line.points.forEach(([x,z],i)=>i?ctx.lineTo(x+.007,z+.009):ctx.moveTo(x+.007,z+.009));
      for(const [extra,alpha] of [[8,.10],[1,.16]]){
        ctx.lineWidth=(line.width+extra)/unit;ctx.strokeStyle='rgba(0,0,0,'+alpha+')';ctx.stroke();
      }
    }
    ctx.globalCompositeOperation='source-over';
  }else{
    for(const line of [...view.ramps,...view.highways,...view.rails]){
      ctx.beginPath();line.points.forEach(([x,z],i)=>i?ctx.lineTo(x,z):ctx.moveTo(x,z));
      ctx.lineWidth=Math.max(2/scale,line.width/unit);ctx.strokeStyle=line.kind==='skytrain'?'#286549':'#aa542d';ctx.stroke();
      ctx.lineWidth=Math.max(.85/scale,line.width/unit*.45);ctx.strokeStyle=line.kind==='skytrain'?'#a6f4b6':'#ffd08c';ctx.stroke();
    }
    ctx.fillStyle='#1d4933';for(const [x,z] of view.stations)ctx.fillRect(x-.022,z-.022,.044,.044);
  }
}

self.onmessage=({data})=>{
  const {type,x,z,bounds,width,height}=data;
  try{
    const tile=type==='tile',area=tile?[x,z,x+1,z+1]:bounds;
    const view=tile?surroundings(x,z):transit.region(...area);
    const canvas=new OffscreenCanvas(width,height);
    drawSurface(canvas.getContext('2d'),area,view,tile);
    const infrastructure=tile?buildInfrastructure(x,z,view,ground(x,z),plan.water,unit):{};
    const transfer=[];
    if(tile){
      const streets=neighborhood(x,z,unit,ground,view.ramps);
      const mesh=buildStreets(x,z,unit,streets,plan.water.region(...area).water);
      infrastructure.street=mesh;transfer.push(mesh.position.buffer,mesh.index.buffer);
      infrastructure.spans.push(...quaySpans(x,z,plan.water,unit,streets));
      clearStreetFixtures(infrastructure,streets,x,z,unit,plan.water,view);
    }
    const bitmap=canvas.transferToImageBitmap();
    self.postMessage({bitmap,...infrastructure},[bitmap,...transfer]);
  }catch(e){self.postMessage({error:e.message});}
};
