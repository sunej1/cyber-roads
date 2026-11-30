// Clip in centimetres relative to the tile so far-away districts keep the same precision.
import C from 'clipper-lib';
import { Earcut } from 'three/src/extras/Earcut.js';

import {roadWidths,streetHeight,curbRise,sidewalkWidth} from './street-profile.js';
const cm=100, point=(x,z)=>({X:Math.round(x*cm),Y:Math.round(z*cm)});
const {ctUnion,ctIntersection,ctDifference}=C.ClipType;
const fill=C.PolyFillType.pftNonZero;
function clip(subject,cut=[],operation=ctUnion,tree=false){
  const c=new C.Clipper(),out=tree?new C.PolyTree():[];
  c.AddPaths(subject,C.PolyType.ptSubject,true);
  c.AddPaths(cut,C.PolyType.ptClip,true);
  c.Execute(operation,out,fill,fill);
  return out;
}
function offset(paths,meters){
  if(!paths.length)return [];
  const o=new C.ClipperOffset(2,5),out=[];
  o.AddPaths(paths,C.JoinType.jtRound,C.EndType.etClosedPolygon);
  o.Execute(out,Math.round(meters*cm));return out;
}
function footprint(s){
  const poly=[],theta=Math.atan2(s.dz,s.dx);
  for(const [x,z,start] of [[s.bx,s.bz,-Math.PI/2],[s.ax,s.az,Math.PI/2]]){
    for(let i=0;i<=6;i++){
      const a=theta+start+Math.PI*i/6;
      poly.push(point(x+Math.cos(a)*s.r,z+Math.sin(a)*s.r));
    }
  }
  return poly;
}
function stripe(x,z,dx,dz,length,width){
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>
    point(x+a*dx*length/2-b*dz*width/2,z+a*dz*length/2+b*dx*width/2));
}
const foot=kind=>kind==='passage'||kind==='promenade';
const striped=kind=>['arterial','boulevard','spine','collector','quay','bridge'].includes(kind);
export function neighborhood(x,z,unit,ground,ramps=[]){
  const segments=[],pad=48;
  for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++){
    for(const s of ground(i,j)){
      const ax=(i-x+s.a[0])*unit,az=(j-z+s.a[1])*unit,bx=(i-x+s.b[0])*unit,bz=(j-z+s.b[1])*unit;
      if(Math.min(ax,bx)>unit+pad || Math.max(ax,bx)<-pad || Math.min(az,bz)>unit+pad || Math.max(az,bz)<-pad)continue;
      const len=Math.hypot(bx-ax,bz-az);if(len<.01)continue;
      segments.push({ax,az,bx,bz,len,dx:(bx-ax)/len,dz:(bz-az)/len,r:(s.width??roadWidths[s.kind])*unit/2,kind:s.kind});
    }
  }
  // Continue the last few metres of each descending ramp into the ground-road footprint.
  for(const ramp of ramps){
    const b=ramp.points.at(-1),a=ramp.points.at(-2),bx=(b[0]-x)*unit,bz=(b[1]-z)*unit;
    if(bx < -pad || bx>unit+pad || bz < -pad || bz>unit+pad)continue;
    const run=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!run)continue;
    const dx=(b[0]-a[0])/run,dz=(b[1]-a[1])/run,len=Math.min(12,run*unit);
    segments.push({ax:bx-dx*len,az:bz-dz*len,bx,bz,dx,dz,len,r:ramp.width/2,kind:'ramp'});
  }
  return segments;
}

// Split at actual centreline meetings, including a T that ends halfway along a longer road.
function junctions(streets){
  const nodes=new Map();
  for(let i=0;i<streets.length;i++){
    const a=streets[i];
    for(let j=0;j<i;j++){
      const b=streets[j],cross=a.dx*b.dz-a.dz*b.dx;
      if(Math.abs(cross)<.08)continue;
      const x=b.ax-a.ax,z=b.az-a.az;
      const ta=(x*b.dz-z*b.dx)/cross,tb=(x*a.dz-z*a.dx)/cross;
      if(ta<-.06 || tb<-.06 || ta>a.len+.06 || tb>b.len+.06)continue;
      const px=a.ax+a.dx*ta,pz=a.az+a.dz*ta,key=Math.round(px*10)+','+Math.round(pz*10);
      let node=nodes.get(key);
      if(!node){node={x:px,z:pz,arms:[]};nodes.set(key,node);}
      for(const [s,t] of [[a,ta],[b,tb]])for(const [sign,reach] of [[-1,t],[1,s.len-t]]){
        if(reach<.06)continue;
        const dx=sign*s.dx,dz=sign*s.dz;
        if(!node.arms.some(arm=>dx*arm.dx+dz*arm.dz>.995))node.arms.push({dx,dz,r:s.r,kind:s.kind});
      }
    }
  }
  return [...nodes.values()].filter(n=>n.arms.length>=3);
}

function markings(streets,x,z,unit){
  const dashes=[],crossings=[],keepout=[],ramps=[],nodes=junctions(streets);
  for(const node of nodes){
    for(const arm of node.arms){
      let clear=0;
      for(const b of node.arms){
        const dot=arm.dx*b.dx+arm.dz*b.dz;
        if(Math.abs(dot)>.995)continue;
        const sine=Math.abs(arm.dx*b.dz-arm.dz*b.dx);
        // An acute fork shares pavement farther along its inside corner.
        clear=Math.max(clear,(b.r+arm.r*Math.max(0,dot))/sine);
      }
      const setback=Math.min(clear+2.1,40),d=setback+1.3;
      const px=node.x+arm.dx*d,pz=node.z+arm.dz*d;
      const crossing=clear<25 && arm.r>=2.8 && arm.kind!=='bridge' && arm.kind!=='ramp' &&
        nodes.every(n=>n===node || Math.hypot(n.x-px,n.z-pz)>arm.r+6) &&
        streets.some(s=>Math.abs(s.dx*arm.dx+s.dz*arm.dz)>.97 &&
          Math.abs((px-s.ax)*s.dz-(pz-s.az)*s.dx)<.65 &&
          (px-s.ax)*s.dx+(pz-s.az)*s.dz>=0 && (px-s.ax)*s.dx+(pz-s.az)*s.dz<=s.len);
      const reach=setback+(crossing?4:0);
      keepout.push(stripe(node.x+arm.dx*reach/2,node.z+arm.dz*reach/2,arm.dx,arm.dz,reach,arm.r*2+.4));
      if(crossing){
        for(const side of [-1,1]){
          const nx=-arm.dz*side,nz=arm.dx*side;
          const x=px+nx*arm.r,z=pz+nz*arm.r;
          const at=(u,v)=>point(x+u*arm.dx+v*nx,z+u*arm.dz+v*nz);
          // The landing rises across the sidewalk. Triangular flares meet the full-height curb.
          const pieces=[
            [at(-1.45,-.12),at(1.45,-.12),at(1.45,1.7),at(-1.45,1.7)],
            [at(-3,-.12),at(-1.45,-.12),at(-1.45,1.7)],
            [at(1.45,-.12),at(3,-.12),at(1.45,1.7)],
          ];
          for(const path of pieces)if(!C.Clipper.Orientation(path))path.reverse();
          ramps.push({x,z,dx:arm.dx,dz:arm.dz,nx,nz,pieces});
        }
        const count=Math.floor((2*arm.r-1)/.9);
        for(let i=0;i<count;i++){
          const across=(i-(count-1)/2)*.9;
          crossings.push(stripe(px-arm.dz*across,pz+arm.dx*across,arm.dx,arm.dz,2.6,.43));
        }
      }
    }
  }
  for(const s of streets){
    if(!striped(s.kind) || s.r<2.8)continue;
    // Anchor paint to a world coordinate so dashes continue through chunk cuts.
    const alongX=Math.abs(s.dx)>=Math.abs(s.dz),axis=alongX?s.dx:s.dz;
    const start=(alongX?x:z)*unit+(alongX?s.ax:s.az),end=start+axis*s.len;
    for(let m=Math.floor(Math.min(start,end)/10)*10;m<Math.max(start,end);m+=10){
      const lo=Math.max(Math.min(start,end),m),hi=Math.min(Math.max(start,end),m+3.6);
      if(hi<=lo)continue;
      const t=((lo+hi)/2-start)/axis;
      dashes.push(stripe(s.ax+s.dx*t,s.az+s.dz*t,s.dx,s.dz,(hi-lo)/Math.abs(axis),.15));
    }
  }
  return [clip(dashes,keepout,ctDifference),crossings,ramps];
}

export function buildStreets(x,z,unit,streets,water){
  const drive=streets.filter(s=>!foot(s.kind));
  const tile=[[point(0,0),point(unit,0),point(unit,unit),point(0,unit)]];
  const wet=water.map(w=>w.points.map(([u,v])=>point((u-x)*unit,(v-z)*unit)));
  const bridges=clip(drive.filter(s=>s.kind==='bridge').map(footprint));
  const dry=(paths,allowed=[])=>wet.length?clip(clip(paths,wet,ctDifference),allowed,ctUnion):paths;
  // Closing the outline rounds the inside corners and removes narrow slivers between merging streets.
  const carriageway=offset(offset(clip(drive.map(footprint)),1.35),-1.35);
  const asphalt=dry(carriageway,bridges);
  const outside=clip(offset(carriageway,sidewalkWidth),streets.filter(s=>foot(s.kind)).map(footprint));
  const walks=clip(dry(outside,offset(bridges,sidewalkWidth)),asphalt,ctDifference);
  const coping=clip(walks,offset(asphalt,.28),ctIntersection);
  const [dash,zebra,ramps]=markings(drive,x,z,unit);
  const fullWalk=clip(walks,ramps.flatMap(r=>r.pieces),ctDifference);
  function rampHeight(x,z){
    let grade=1;
    for(const r of ramps){
      const u=x-r.x,v=z-r.z;
      if(Math.abs(u)>3.6 || Math.abs(v)>3.6)continue;
      const along=Math.abs(u*r.dx+v*r.dz),across=u*r.nx+v*r.nz;
      if(across<-.14)continue;
      grade=Math.min(grade,Math.max(0,(along-1.45)/1.55,(across+.12)/1.82));
    }
    return streetHeight+.009+grade*(curbRise-.009);
  }
  const position=[],indices=[],groups=[];
  const top=streetHeight+curbRise;
  function surface(paths,y,material,wall=false){
    const start=indices.length,tree=clip(paths,tile,ctIntersection,true);
    for(const {outer,holes} of C.JS.PolyTreeToExPolygons(tree)){
      if(wall)for(const ring of [outer,...holes]){
        for(let i=0;i<ring.length;i++){
          const a=ring[i],b=ring[(i+1)%ring.length],limit=unit*cm;
          if((a.X===b.X && (a.X===0 || a.X===limit)) || (a.Y===b.Y && (a.Y===0 || a.Y===limit)))continue;
          const k=position.length/3;
          for(const [p,h] of [[a,.015],[b,.015],[b,y],[a,y]]){
            position.push(p.X/cm,h,p.Y/cm);
          }
          indices.push(k,k+1,k+2,k,k+2,k+3);
        }
      }
      if(wall)continue;
      const flat=[],starts=[],base=position.length/3;
      for(const ring of [outer,...holes]){
        if(ring!==outer)starts.push(flat.length/2);
        for(const p of ring){flat.push(p.X/cm,p.Y/cm);position.push(p.X/cm,y??rampHeight(p.X/cm,p.Y/cm),p.Y/cm);}
      }
      const faces=Earcut.triangulate(flat,starts);
      for(let i=0;i<faces.length;i+=3)indices.push(base+faces[i],base+faces[i+2],base+faces[i+1]);
    }
    const count=indices.length-start;
    if(count && groups.at(-1)?.[2]===material)groups.at(-1)[1]+=count;
    else if(count)groups.push([start,count,material]);
  }
  surface(asphalt,streetHeight,0);
  surface(clip(fullWalk,coping,ctDifference),top,1);
  surface(clip(fullWalk,coping,ctIntersection),top,2);
  surface(fullWalk,top,2,true);
  for(let face=0;face<3;face++){
    const slope=clip(walks,ramps.map(r=>r.pieces[face]),ctIntersection);
    surface(slope,null,2);
  }
  surface(clip(dash,asphalt,ctIntersection),streetHeight+.008,3);
  surface(clip(zebra,asphalt,ctIntersection),streetHeight+.008,4);
  return {position:new Float32Array(position),index:position.length/3>65535?new Uint32Array(indices):new Uint16Array(indices),groups};
}
