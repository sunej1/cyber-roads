import { cell, plan, surroundings, unit } from './regional-plan.js';
import { footprintHull } from './massing/core.js';
import { generateBuildingSpec } from './massing/styles.js';
import { buildBuildingGeometry } from './massing/geometry.js';
import { buildSlabBridges } from './massing/bridges.js';

export function districtParcels(c){
  if(c.parcels)return c.parcels;
  const [x,z]=c.center,r=Math.max(...c.shape.ring.map(p=>Math.hypot(...p)));
  const area=[x-r,z-r,x+r,z+r],water=plan.water.region(...area);
  c.buildingReserves=plan.reserves(c,water).concat(surroundings(Math.floor(x),Math.floor(z)).reservations(...area));
  c.shore=c.frontageKind==='canal'?water.canalBanks:water.quays;
  return c.parcels=plan.water.dryPlots(plan.layout(c).plots,c.center,c.buildingReserves);
}

function closest(p,a,b){
  const dx=b[0]-a[0],dz=b[1]-a[1],len=dx*dx+dz*dz;
  const t=len?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/len)):0;
  return [a[0]+t*dx,a[1]+t*dz];
}
function parcelLot(c,plot,streets){
  const points=plot.points,origin=points[0];
  let area=0,x=0,z=0;
  for(let i=1;i<points.length-1;i++){
    const a=points[i],b=points[i+1];
    const cross=(a[0]-origin[0])*(b[1]-origin[1])-(b[0]-origin[0])*(a[1]-origin[1]);
    area+=cross;x+=(a[0]+b[0]-2*origin[0])*cross;z+=(a[1]+b[1]-2*origin[1])*cross;
  }
  if(area*unit*unit<24)return null;
  const center=[origin[0]+x/(3*area),origin[1]+z/(3*area)];
  const local=points.map(p=>[(p[0]-center[0])*unit,(p[1]-center[1])*unit]);
  let best=Infinity,front=0;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    const mid=[(a[0]+b[0])/2-c.center[0],(a[1]+b[1])/2-c.center[1]];
    for(const road of streets){
      const point=closest(mid,road.a,road.b);
      const gap=(mid[0]-point[0])**2+(mid[1]-point[1])**2;
      if(gap<best){best=gap;front=i;}
    }
  }
  let waterDirection=null;
  if(c.type===10){
    let nearest=Infinity;
    for(const shore of c.shore){
      const q=closest(center,shore.shoreA,shore.shoreB),dx=q[0]-center[0],dz=q[1]-center[1],d=Math.hypot(dx,dz);
      if(d && d<nearest){nearest=d;waterDirection=[dx/d,dz/d];}
    }
  }
  // The geometric ID survives cache eviction, split parcels, and a different tile visit order.
  const id=c.i+'/'+c.j+'/'+local.map(p=>p.map(v=>Math.round(v*100)).join(',')).sort().join(';')+'/'+
    center.map(v=>Math.round(v*unit*100)).join(',');
  const lot={id,district:c.type,points:local,frontage:[local[front],local[(front+1)%points.length]],waterDirection,density:plan.density(...center)};
  return {lot,center:center.map(v=>v*unit),row:plot.row};
}
export function districtBuildings(c){
  if(c.buildings)return c.buildings;
  const buildings=[],streets=plan.streets(c).concat(c.shape.segments.map(e=>({a:e.p,b:e.q})));
  for(const plot of districtParcels(c)){
    if(plot.kind!=='lot' && plot.kind!=='slab')continue;
    const entry=parcelLot(c,plot,streets);
    if(!entry)continue;
    const spec=generateBuildingSpec(72,entry.lot);
    if(spec?.volumes.length)buildings.push({...entry,spec});
  }
  return c.buildings=buildings;
}

function packedMesh(items,far,transfer){
  let length=0;
  const parts=items.map(({spec,x,z})=>{
    const geometry=buildBuildingGeometry(spec,far);
    const attr=geometry.getAttribute('position'),index=geometry.index?.array;
    const count=index?.length??attr.count;
    length+=count*3;
    return {attr,index,count,x,z,geometry};
  });
  const positions=new Float32Array(length);
  let n=0;
  for(const {attr,index,count,x,z,geometry} of parts){
    for(let i=0;i<count;i++){
      const k=index?index[i]:i;
      positions[n++]=attr.getX(k)+x;positions[n++]=attr.getY(k);positions[n++]=attr.getZ(k)+z;
    }
    geometry.dispose();
  }
  transfer.push(positions.buffer);
  return positions;
}
export function buildMassingTile(tx,tz,transfer){
  const groups=new Map();
  function add(entry){
    const x=entry.center[0]-tx*unit,z=entry.center[1]-tz*unit;
    if(x<0 || z<0 || x>=unit || z>=unit)return;
    const key=Math.floor(x/320)+2*Math.floor(z/320);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push({x,z,spec:entry.spec});
  }
  for(let i=tx-2;i<=tx+2;i++)for(let j=tz-2;j<=tz+2;j++){
    const c=cell(i,j),ring=c.shape.ring;
    if(ring.every(p=>c.center[0]+p[0]<tx)||ring.every(p=>c.center[0]+p[0]>tx+1)||
       ring.every(p=>c.center[1]+p[1]<tz)||ring.every(p=>c.center[1]+p[1]>tz+1))continue;
    const buildings=districtBuildings(c);
    buildings.forEach(add);
    if(c.type===4){
      c.bridges??=buildSlabBridges(buildings,c.buildingReserves,unit);
      c.bridges.forEach(add);
    }
  }
  return [...groups].map(([key,items])=>{
    const blocks=items.map(({x,z,spec})=>{
      let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity,h=0;
      const volumes=spec.volumes.map(v=>{
        const ring=v.footprint.map(([px,pz])=>[px+x,pz+z]);
        const top=v.topFootprint?.map(([px,pz])=>[px+x,pz+z]);
        for(const [px,pz] of top?ring.concat(top):ring){
          x0=Math.min(x0,px);x1=Math.max(x1,px);z0=Math.min(z0,pz);z1=Math.max(z1,pz);
        }
        h=Math.max(h,v.y1);return {ring,top,sweep:top?footprintHull([...ring,...top]):null,y0:v.y0,y1:v.y1};
      });
      return {x0,x1,z0,z1,h,volumes};
    });
    return {minX:Math.min(...blocks.map(b=>b.x0)),maxX:Math.max(...blocks.map(b=>b.x1)),
      minZ:Math.min(...blocks.map(b=>b.z0)),maxZ:Math.max(...blocks.map(b=>b.z1)),cx:(key%2+.5)*320,cz:(Math.floor(key/2)+.5)*320,blocks,
      near:packedMesh(items,false,transfer),far:packedMesh(items,true,transfer)};
  });
}
