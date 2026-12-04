import { meridianRoadPlan, meridianTransitStudy } from 'virtual:meridian-regional-plan';

export const unit=640, plan=meridianRoadPlan(72), transit=meridianTransitStudy(plan);
export const colors=['#a39a91','#ab9488','#aab2ae','#978e7b','#a6ab9c','#a69787','#9fae92','#b19b93','#a49da8','#9ba7a1','#a7afa1'];
const cells=new Map();
export function cell(i,j){
  const key=i+','+j;
  if(!cells.has(key)){
    if(cells.size>=160)cells.delete(cells.keys().next().value);
    cells.set(key,plan.district(i,j));
  }
  return cells.get(key);
}
export function districtAt(x,z){
  x/=unit;z/=unit;
  if(plan.water.wet(x,z))return null;
  for(let i=Math.floor(x)-2;i<=Math.floor(x)+2;i++)for(let j=Math.floor(z)-2;j<=Math.floor(z)+2;j++){
    const seed=plan.site(i,j);if(Math.hypot(x-seed[0],z-seed[1])>.8*Math.SQRT2+.2)continue;
    const c=cell(i,j),ring=c.shape.ring,dx=x-c.center[0],dy=z-c.center[1];
    let inside=false;
    for(let a=ring.at(-1),k=0;k<ring.length;k++){
      const b=ring[k];
      if((a[1]>dy)!==(b[1]>dy) && dx<(b[0]-a[0])*(dy-a[1])/(b[1]-a[1])+a[0])inside=!inside;
      a=b;
    }
    if(inside)return c;
  }
  return null;
}
export function destinations(x=0,z=0){
  const list=Array(plan.names.length);
  const cx=Math.floor(x/unit),cz=Math.floor(z/unit);
  for(let r=0;r<=18;r++){
    for(let i=cx-r;i<=cx+r;i++)for(let j=cz-r;j<=cz+r;j++){
      if(Math.max(Math.abs(i-cx),Math.abs(j-cz))!==r)continue;
      const c=cell(i,j);
      if(!c.focus)continue;
      const d=Math.hypot(c.focus[0]-x/unit,c.focus[1]-z/unit);
      if(!list[c.type] || list[c.type].distance>d)list[c.type]={district:c,distance:d};
    }
    if(list.filter(Boolean).length===list.length && list.every(v=>v.distance<r-1))break;
  }
  return list.map(v=>v.district);
}

const regions=new Map();
export function surroundings(x,z){
  const i=Math.floor(x/4)*4,j=Math.floor(z/4)*4,key=i+','+j;
  if(!regions.has(key)){
    if(regions.size>=12)regions.delete(regions.keys().next().value);
    regions.set(key,transit.region(i-3,j-3,i+7,j+7));
  }
  return regions.get(key);
}
