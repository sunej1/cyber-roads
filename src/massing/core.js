import C from 'clipper-lib';

export const FLOOR_HEIGHT=4, TRIANGLE_BUDGET=768, MIN_SUPPORT=.2;
const precision=1000, epsilon=1e-7;
const path=ring=>ring.map(([x,z])=>({X:Math.round(x*precision),Y:Math.round(z*precision)}));
const ring=points=>points.map(p=>[p.X/precision,p.Y/precision]);
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);

export function lotRng(seed,id){
  let state=2166136261;
  for(const ch of JSON.stringify([seed,id]))state=Math.imul(state^ch.charCodeAt(0),16777619);
  return ()=>{
    state=(state+0x6D2B79F5)>>>0;
    let x=Math.imul(state^(state>>>15),state|1);
    x^=x+Math.imul(x^(x>>>7),x|61);
    return ((x^(x>>>14))>>>0)/4294967296;
  };
}
export function footprintHull(points){
  const sorted=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  function chain(seq){
    const out=[];
    for(const p of seq){
      while(out.length>1 && cross(out.at(-2),out.at(-1),p)<=0)out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  }
  return chain(sorted).concat(chain(sorted.reverse()));
}
function centroid(points){
  let area=0,x=0,z=0;
  for(let i=0;i<points.length;i++){
    const p=points[i],q=points[(i+1)%points.length],a=p[0]*q[1]-p[1]*q[0];
    area+=a;x+=(p[0]+q[0])*a;z+=(p[1]+q[1])*a;
  }
  return [x/(3*area),z/(3*area)];
}
// A minimum oriented bounding rectangle has at least one side along a convex-hull edge.
function boundingFrame(points){
  const boundary=footprintHull(points);
  let best;
  for(let i=0;i<boundary.length;i++){
    const p=boundary[i],q=boundary[(i+1)%boundary.length],angle=Math.atan2(q[1]-p[1],q[0]-p[0]);
    const c=Math.cos(angle),s=Math.sin(angle);
    const us=boundary.map(([x,z])=>c*x+s*z),vs=boundary.map(([x,z])=>c*z-s*x);
    const lo=Math.min(...us),hi=Math.max(...us),bot=Math.min(...vs),top=Math.max(...vs);
    const w=hi-lo,d=top-bot;
    if(!best || w*d<best.width*best.depth-epsilon){
      const u=(hi+lo)/2,v=(top+bot)/2;
      best={center:[u*c-v*s,u*s+v*c],width:Math.max(w,d),depth:Math.min(w,d),angle:w>=d?angle:angle+Math.PI/2};
    }
  }
  return best;
}
export function rectangle(frame,x=0,z=0,w=1,d=1,turn=0){
  const c=Math.cos(frame.angle),s=Math.sin(frame.angle),ct=Math.cos(frame.angle+turn),st=Math.sin(frame.angle+turn);
  const cx=frame.center[0]+x*frame.width*c-z*frame.depth*s,cz=frame.center[1]+x*frame.width*s+z*frame.depth*c;
  return [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([a,b])=>{
    const u=a*w*frame.width,v=b*d*frame.depth;
    return [cx+u*ct-v*st,cz+u*st+v*ct];
  });
}
function clippedArea(subject,clips,op){
  const c=new C.Clipper(),out=[];
  c.AddPath(subject,C.PolyType.ptSubject,true);
  c.AddPaths(clips,C.PolyType.ptClip,true);
  c.Execute(op,out,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);
  return Math.abs(out.reduce((sum,p)=>sum+C.Clipper.Area(p),0))/(precision*precision);
}
export function insetFootprint(points,setback){
  if(points.length<3)return null;
  const offset=new C.ClipperOffset(),pieces=[];
  offset.AddPath(path(points),C.JoinType.jtMiter,C.EndType.etClosedPolygon);
  offset.Execute(pieces,-Math.round(setback*precision));
  if(!pieces.length)return null;
  const outline=pieces.reduce((a,b)=>Math.abs(C.Clipper.Area(a))>=Math.abs(C.Clipper.Area(b))?a:b);
  return ring(C.Clipper.Orientation(outline)?outline:outline.slice().reverse());
}
export function prepareLot(lot,setback=1){
  const footprint=insetFootprint(lot.points,setback);
  if(!footprint)return null;
  const bounds=boundingFrame(footprint),center=centroid(footprint);
  const convex=footprint.every((p,i)=>cross(footprint[(i+footprint.length-1)%footprint.length],p,footprint[(i+1)%footprint.length])>=-epsilon);
  let frame;
  if(convex){
    // Intersect the four corner rays against every lot half-plane in one pass.
    const corners=rectangle({...bounds,center});
    let scale=1;
    for(let i=0;i<footprint.length;i++){
      const a=footprint[i],b=footprint[(i+1)%footprint.length],base=cross(a,b,center);
      for(const p of corners){
        const side=cross(a,b,p);
        if(side<0)scale=Math.min(scale,base/(base-side));
      }
    }
    frame={...bounds,center,width:bounds.width*scale,depth:bounds.depth*scale};
  }else{
    const outline=path(footprint);
    // An inset can split a concave edge parcel; fit a rectangle inside its largest surviving piece.
    for(const candidate of [center,bounds.center,...footprint.map((p,i)=>{
      const a=footprint[(i+footprint.length-1)%footprint.length],b=footprint[(i+1)%footprint.length];
      return [(a[0]+p[0]+b[0])/3,(a[1]+p[1]+b[1])/3];
    })]){
      if(C.Clipper.PointInPolygon(path([candidate])[0],outline)!==1)continue;
      let lo=0,hi=1;
      for(let step=0;step<11;step++){
        const mid=(lo+hi)/2,r=rectangle({...bounds,center:candidate},0,0,mid,mid);
        if(clippedArea(path(r),[outline],C.ClipType.ctDifference)<epsilon)lo=mid;else hi=mid;
      }
      if(!frame || bounds.width*lo>frame.width)
        frame={...bounds,center:candidate,width:bounds.width*lo,depth:bounds.depth*lo};
    }
  }
  if(!frame || frame.depth<1.5)return null;
  return {footprint,frame};
}
export function scaleRing(points,sx,sz=sx){
  const [cx,cz]=centroid(points);
  return points.map(([x,z])=>[cx+(x-cx)*sx,cz+(z-cz)*sz]);
}
export function transformRing(points,dx=0,dz=0,angle=0){
  const [cx,cz]=centroid(points),c=Math.cos(angle),s=Math.sin(angle);
  return points.map(([x,z])=>[cx+dx+(x-cx)*c-(z-cz)*s,cz+dz+(x-cx)*s+(z-cz)*c]);
}
export function volume(footprint,y0,y1,topFootprint=null){
  return {footprint,topFootprint,y0,y1,storeys:Math.floor((y1-y0+epsilon)/FLOOR_HEIGHT),facadeRule:null};
}
export function finishSpec(lot,volumes,proxy){
  return {id:lot.id,district:lot.district,volumes,proxy,roofPass:null,attachmentAnchors:[],
    triangles:volumes.reduce((sum,v)=>sum+4*v.footprint.length-4,0)};
}
function section(v,y){
  if(!v.topFootprint)return v.footprint;
  const t=(y-v.y0)/(v.y1-v.y0);
  return v.footprint.map((p,i)=>p.map((n,k)=>n+(v.topFootprint[i][k]-n)*t));
}
export function validateSpec(lot,spec){
  const errors=[],boundary=path(lot.points);
  for(const [name,parts] of [['near',spec.volumes],['far',spec.proxy]]){
    if(!parts.length){errors.push(name+' has no volumes');continue;}
    for(const [i,v] of parts.entries()){
      const tag=name+' volume '+i,top=v.topFootprint??v.footprint;
      if(v.y0<0 || !(v.y1>v.y0) || v.footprint.length<3 || top.length!==v.footprint.length ||
        ![...v.footprint,...top].every(p=>p.length===2 && p.every(Number.isFinite)) ||
        (v.topHeights && (v.topHeights.length!==top.length || v.topHeights.some(y=>!Number.isFinite(y)||y<v.y0||y>v.y1)))){
        errors.push(tag+' has invalid geometry');continue;
      }
      const base=path(v.footprint);
      if(Math.abs(C.Clipper.Area(base))<1){errors.push(tag+' has zero base area');continue;}
      // Every rendered triangle projects into the hull of its vertices, including twisting side faces.
      const projection=top===v.footprint?v.footprint:footprintHull([...v.footprint,...top]);
      if(clippedArea(path(projection),[boundary],C.ClipType.ctDifference)>.002)
        errors.push(tag+' extends outside lot');
      if(v.y0>epsilon){
        const supports=parts.filter(s=>s.y0<v.y0-epsilon &&
          (s.topHeights?Math.min(...s.topHeights):s.y1)>=v.y0-epsilon).map(s=>path(section(s,v.y0)));
        const area=Math.abs(C.Clipper.Area(base))/(precision*precision);
        const supported=clippedArea(base,supports,C.ClipType.ctIntersection);
        if(supported+.002<area*MIN_SUPPORT)errors.push(tag+' support '+(100*supported/area).toFixed(1)+'%');
      }
    }
  }
  if(spec.triangles>TRIANGLE_BUDGET)errors.push('triangle budget exceeded: '+spec.triangles);
  return errors;
}
