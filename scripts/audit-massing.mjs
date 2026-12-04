// Run from the repository root with node scripts/audit-massing.mjs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import C from 'clipper-lib';

const hash=spec=>createHash('sha256').update(JSON.stringify(spec)).digest('hex');
const scale=100000;
const scaledPath=outline=>outline.map(([x,z])=>({X:Math.round(x*scale),Y:Math.round(z*scale)}));
function bounds(path){
  return {minX:Math.min(...path.map(p=>p.X)),maxX:Math.max(...path.map(p=>p.X)),
    minZ:Math.min(...path.map(p=>p.Y)),maxZ:Math.max(...path.map(p=>p.Y))};
}
function boxesOverlap(a,b){return a.minX<b.maxX && b.minX<a.maxX && a.minZ<b.maxZ && b.minZ<a.maxZ;}
function intersection(a,b){
  if(!boxesOverlap(a,b))return 0;
  const op=new C.Clipper(),out=[];
  op.AddPath(a.path,C.PolyType.ptSubject,true);
  op.AddPath(b.path,C.PolyType.ptClip,true);
  op.Execute(C.ClipType.ctIntersection,out,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);
  return Math.abs(out.reduce((sum,p)=>sum+C.Clipper.Area(p),0))/(scale*scale);
}
// The swept hull includes every section of a taper/twist, so a clear projection proves separation at all heights.
function hull(points){
  const sorted=points.slice().sort((a,b)=>a.X-b.X||a.Y-b.Y);
  function half(list){
    const lower=[];
    for(const p of list){
      while(lower.length>=2){
        const a=lower.at(-2),b=lower.at(-1);
        if((b.X-a.X)*(p.Y-a.Y)>(b.Y-a.Y)*(p.X-a.X))break;
        lower.pop();
      }
      lower.push(p);
    }
    lower.pop();return lower;
  }
  return half(sorted).concat(half(sorted.reverse()));
}
function projection(v,center){
  const world=ps=>scaledPath(ps.map(([x,z])=>[x+center[0],z+center[1]]));
  const base=world(v.footprint),path=v.topFootprint?hull(base.concat(world(v.topFootprint))):base;
  return {path,...bounds(path),bottom:v.y0,top:v.y1};
}
const bins=new Map(),median=values=>values.toSorted((a,b)=>a-b)[Math.floor(values.length/2)];
let neighboringPairs=0,otherCellPairs=0,reservationPairs=0;
let violations=0,skybridges=0;
function check(ok,...description){
  if(ok)return;
  violations++;if(violations<=12)console.error(...description);
}
function checkNeighbors(entry){
  const keys=[],nearby=new Set();
  for(let i=Math.floor(entry.minX/(50*scale));i<=Math.floor(entry.maxX/(50*scale));i++)
    for(let j=Math.floor(entry.minZ/(50*scale));j<=Math.floor(entry.maxZ/(50*scale));j++){
      const key=i+','+j;keys.push(key);
      for(const other of bins.get(key)??[])nearby.add(other);
    }
  for(const other of nearby){
    if(!boxesOverlap(entry,other))continue;
    neighboringPairs++;if(entry.owner!==other.owner)otherCellPairs++;
    for(const a of entry.parts)for(const b of other.parts){
      if(a.bottom>=b.top || b.bottom>=a.top)continue;
      const overlap=intersection(a,b);
      check(overlap<.002,'Neighbor overlap',entry.id,other.id,overlap,'m²');
    }
  }
  for(const key of keys){if(!bins.has(key))bins.set(key,[]);bins.get(key).push(entry);}
}
const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'});
try{
  const {cell,destinations,unit,transit,plan}=await server.ssrLoadModule('/src/regional-plan.js');
  const {districtBuildings}=await server.ssrLoadModule('/src/regional-buildings.js');
  const {buildSlabBridges}=await server.ssrLoadModule('/src/massing/bridges.js');
  const {generateBuildingSpec}=await server.ssrLoadModule('/src/massing/styles.js');
  const {validateSpec,TRIANGLE_BUDGET}=await server.ssrLoadModule('/src/massing/core.js');
  const {buildBuildingGeometry}=await server.ssrLoadModule('/src/massing/geometry.js');
  const districts=new Map(),records=[],timings=new Map(),seenIds=new Set();
  function add(c){districts.set(c.i+','+c.j,c);}
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)add(cell(i,j));
  destinations().forEach(add);
  for(const [owner,c] of districts){
    const [x,z]=c.center,r=Math.max(...c.shape.ring.map(p=>Math.hypot(...p)));
    const area=[x-r,z-r,x+r,z+r];
    const zones=transit.region(...area).reservations(...area).map(zone=>{
      const path=scaledPath(zone.points.map(p=>p.map(v=>v*unit)));
      return {path,...bounds(path)};
    });
    const buildings=districtBuildings(c);
    for(const {lot,center,spec} of buildings){
      check(!seenIds.has(lot.id),'Duplicate building ID',lot.id);
      seenIds.add(lot.id);
      for(const error of validateSpec(lot,spec))check(false,lot.id,error);
      records.push({lot,digest:hash(spec)});
      const parts=[...spec.volumes,...spec.proxy].map(v=>projection(v,center));
      const entry={owner,id:lot.id,parts,...bounds(parts.flatMap(p=>p.path))};
      checkNeighbors(entry);
      for(const zone of zones)if(boxesOverlap(entry,zone)){
        reservationPairs++;
        for(const part of parts)check(intersection(part,zone)<.002,'Transport corridor intrusion',lot.id);
      }
    }
    if(c.type===4){
      const links=buildSlabBridges(buildings,c.buildingReserves,unit);
      const reversed=buildSlabBridges([...buildings].reverse(),c.buildingReserves,unit);
      check(links.map(hash).sort().join()===reversed.map(hash).sort().join(),'Skybridge order',owner);
      for(const link of links){
        skybridges++;
        const span=link.spec.volumes[0],deck=projection(span,link.center);
        for(const [side,id] of link.supports.entries()){
          const support=buildings.find(b=>b.lot.id===id);
          const slab=support.spec.volumes[0],face=projection(slab,support.center).path;
          check(slab.y0<=span.y0 && span.y1<=slab.y1,'Skybridge height',id);
          for(const k of side?[1,2]:[0,3]){
            const p=deck.path[k];
            check(face.some((a,i)=>{
              const b=face[(i+1)%face.length],dx=b.X-a.X,dy=b.Y-a.Y;
              const t=Math.max(0,Math.min(1,((p.X-a.X)*dx+(p.Y-a.Y)*dy)/(dx*dx+dy*dy)));
              return Math.hypot(p.X-a.X-t*dx,p.Y-a.Y-t*dy)<.002*scale;
            }),'Skybridge misses facade',id);
          }
        }
        for(const zone of zones)check(intersection(deck,zone)<.002,'Skybridge in corridor',link.supports);
        checkNeighbors({owner,id:link.spec.id,parts:[deck],...bounds(deck.path)});
      }
    }
  }
  // Repeat the identical work in reverse order; these timings exclude audit instrumentation and parcel lookup.
  for(const {lot,digest} of records.reverse()){
    const start=performance.now(),spec=generateBuildingSpec(72,lot),generated=performance.now();
    const detailed=buildBuildingGeometry(spec),built=performance.now();
    check(hash(spec)===digest,'Generation order changed spec',lot.id);
    if(!timings.has(lot.district))timings.set(lot.district,{spec:[],mesh:[],max:0});
    const times=timings.get(lot.district);
    times.spec.push(generated-start);times.mesh.push(built-generated);
    const triangles=detailed.index.count/3;
    times.max=Math.max(times.max,triangles);
    check(triangles<=TRIANGLE_BUDGET,'Triangle budget exceeded',lot.id,triangles);
    detailed.dispose();
  }
  const summary=[...timings.entries()].sort(([a],[b])=>a-b).map(([id,t])=>({
    district:plan.names[id],lots:t.spec.length,medianSpecMs:+median(t.spec).toFixed(4),
    medianNearBuildMs:+median(t.mesh).toFixed(4),maxTriangles:t.max}));
  console.table(summary);
  const all=[...timings.values()];
  const totals={medianSpecMs:+median(all.flatMap(t=>t.spec)).toFixed(4),
    medianNearBuildMs:+median(all.flatMap(t=>t.mesh)).toFixed(4),districtCells:districts.size,buildings:records.length,neighboringPairs,otherCellPairs,reservationPairs,
    skybridges,triangleBudget:TRIANGLE_BUDGET,violations};
  console.log(totals);
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify({totals,districts:summary},null,2)+'\n');
  assert.ok(skybridges>0);
  assert.equal(timings.size,11);
  assert.equal(violations,0,'Massing audit failures');
}finally{await server.close();}
