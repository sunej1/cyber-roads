import C from 'clipper-lib';
import { FLOOR_HEIGHT, volume, finishSpec } from './core.js';

const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const poly=points=>points.map(([x,z])=>({X:Math.round(x*100),Y:Math.round(z*100)}));
function touches(a,b){
  const op=new C.Clipper(),paths=[];
  op.AddPath(poly(a),C.PolyType.ptSubject,true);op.AddPath(poly(b),C.PolyType.ptClip,true);
  op.Execute(C.ClipType.ctIntersection,paths,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);
  return paths.some(p=>Math.abs(C.Clipper.Area(p))>1);
}
// Pair consecutive slabs within the same original superblock; links are jointly supported infrastructure.
export function buildSlabBridges(buildings,reservations,unit){
  const rows=new Map(),out=[];
  for(const b of buildings){
    if(b.row===undefined)continue;
    if(!rows.has(b.row))rows.set(b.row,[]);
    rows.get(b.row).push(b);
  }
  for(const slabs of rows.values()){
    if(slabs.length<2)continue;
    slabs.sort((a,b)=>a.lot.id.localeCompare(b.lot.id));
    const base=slabs[0].spec.volumes[0].footprint;
    const edge=base.map((p,i)=>sub(base[(i+1)%base.length],p)).sort((a,b)=>Math.hypot(...b)-Math.hypot(...a))[0];
    const position=b=>cross(edge,b.center);
    slabs.sort((a,b)=>position(a)-position(b)||a.lot.id.localeCompare(b.lot.id));
    for(let i=1;i<slabs.length;i+=2){
      const a=slabs[i-1],b=slabs[i],floor=(i%4===1?10:20)*FLOOR_HEIGHT;
      if(Math.min(a.spec.volumes[0].y1,b.spec.volumes[0].y1)<floor+FLOOR_HEIGHT)continue;
      const plates=[a,b].map(e=>e.spec.volumes[0].footprint.map(p=>[p[0]+e.center[0],p[1]+e.center[1]]));
      const centers=plates.map(r=>r.reduce(([x,z],p)=>[x+p[0]/r.length,z+p[1]/r.length],[0,0]));
      const delta=sub(centers[1],centers[0]),length=Math.hypot(...delta);
      if(length<8 || length>95)continue;
      const dir=delta.map(v=>v/length);
      function facade(side,offset){
        const p=[centers[side][0]-dir[1]*offset,centers[side][1]+dir[0]*offset],ring=plates[side];
        const ray=dir.map(v=>side?-v:v);
        for(let j=0;j<ring.length;j++){
          const q=ring[j],edge=sub(ring[(j+1)%ring.length],q),den=cross(ray,edge);
          if(Math.abs(den)<1e-8)continue;
          const d=cross(sub(q,p),edge)/den,t=cross(sub(q,p),ray)/den;
          if(d>=0 && t>=0 && t<=1)return {edge:j,point:[p[0]+d*ray[0],p[1]+d*ray[1]]};
        }
      }
      const hits=[facade(0,-1.8),facade(1,-1.8),facade(1,1.8),facade(0,1.8)];
      if(hits.some(p=>!p) || hits[0].edge!==hits[3].edge || hits[1].edge!==hits[2].edge)continue;
      const deck=hits.map(hit=>hit.point);
      if([a,b].some(e=>e.spec.volumes.slice(1).some(v=>v.y0<floor+FLOOR_HEIGHT && v.y1>floor &&
        touches(deck,v.footprint.map(p=>[p[0]+e.center[0],p[1]+e.center[1]])))))continue;
      if(sub(deck[1],deck[0]).reduce((s,v,k)=>s+v*dir[k],0)<3)continue;
      const center=deck.reduce(([x,z],p)=>[x+p[0]/4,z+p[1]/4],[0,0]),local=deck.map(p=>sub(p,center));
      const map=deck.map(p=>p.map(v=>v/unit));
      if(reservations.some(r=>!(map.every(p=>p[0]<r.minX)||map.every(p=>p[0]>r.maxX)||
          map.every(p=>p[1]<r.minY)||map.every(p=>p[1]>r.maxY)) && touches(deck,r.points.map(p=>p.map(v=>v*unit)))))continue;
      if(buildings.some(e=>e!==a && e!==b && touches(deck,e.lot.points.map(p=>[p[0]+e.center[0],p[1]+e.center[1]]))))continue;
      const span=volume(local,floor,floor+FLOOR_HEIGHT);
      const id=a.lot.id+'~'+b.lot.id;
      out.push({center,spec:finishSpec({id,district:4},[span],[span]),supports:[a.lot.id,b.lot.id]});
    }
  }
  return out;
}
