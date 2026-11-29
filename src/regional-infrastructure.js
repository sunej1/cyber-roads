// Clip to the streamed square in centreline space. Interpolate the bend normals at the cut
// so both tiles meet at exactly the same sloping deck and guardrail cross-section.
function clipLine(a,b,x,z){
  let lo=0,hi=1;
  for(const [k,min] of [[0,x],[1,z]]){
    const d=b[k]-a[k];
    if(Math.abs(d)<1e-12){if(a[k]<min || a[k]>=min+1)return;continue;}
    const t=(min-a[k])/d,u=(min+1-a[k])/d;
    lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
  }
  return hi>lo+1e-10?[lo,hi]:null;
}
const lerp=(a,b,t)=>a+(b-a)*t;
export function buildInfrastructure(x,z,view,roads,water,unit){
  const spans=[],supports=[],stations=[],trains=[],braces=[];
  const inside=p=>Math.floor(p[0])===x && Math.floor(p[1])===z;
  const local=p=>[(p[0]-x)*unit,(p[1]-z)*unit];
  const normal=(a,b)=>{const d=Math.hypot(b[0]-a[0],b[1]-a[1]);return d?[(b[1]-a[1])/d,(a[0]-b[0])/d]:[0,0];};
  for(const l of [...view.highways,...view.ramps,...view.rails]){
    const pts=l.points;
    const normals=pts.slice(1).map((b,i)=>normal(pts[i],b));
    const miters=pts.map((_,i)=>{
      const a=normals[Math.max(0,i-1)],b=normals[Math.min(i,normals.length-1)];
      const k=Math.max(.5,1+a[0]*b[0]+a[1]*b[1]);return [(a[0]+b[0])/k,(a[1]+b[1])/k];
    });
    let hasTrack=false;
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],range=clipLine(a,b,x,z);
      if(!range)continue;
      hasTrack=true;
      const point=t=>{
        const distance=lerp(l.chain[i-1],l.chain[i],t);
        return [(lerp(a[0],b[0],t)-x)*unit,lerp(l.height,l.endHeight??l.height,distance/l.length)+.35,
          (lerp(a[1],b[1],t)-z)*unit,lerp(miters[i-1][0],miters[i][0],t),lerp(miters[i-1][1],miters[i][1],t),distance*unit];
      };
      spans.push({kind:l.kind,width:l.width,a:point(range[0]),b:point(range[1])});
      if(l.kind==='skytrain')continue;
      const start=point(range[0])[5],end=point(range[1])[5];
      for(let m=Math.ceil(start/52)*52;m<end;m+=52){
        const t=(m/unit-l.chain[i-1])/(l.chain[i]-l.chain[i-1]),p=point(t);
        if(p[1]>3 && !water.wet(x+p[0]/unit,z+p[2]/unit))supports.push([p[0],p[1]-1.4,p[2],2.0]);
      }
    }
    if(hasTrack && l.kind==='skytrain')trains.push({id:l.id,points:pts,chain:l.chain,length:l.length,stops:l.stops});
  }
  for(const {bridge,width,height} of view.highways){
    const {a,b}=bridge,len=Math.hypot(b[0]-a[0],b[1]-a[1])*unit,n=normal(a,b);
    const top=height+Math.min(64,Math.max(40,len*.075)),shoulder=width/2+1.5;
    const vertex=(t,offset,h)=>[lerp(a[0],b[0],t)+n[0]*offset/unit,h,lerp(a[1],b[1],t)+n[1]*offset/unit];
    function brace(p,q,w,kind){
      const range=clipLine([p[0],p[2]],[q[0],q[2]],x,z);
      if(!range)return;
      const end=t=>[(lerp(p[0],q[0],t)-x)*unit,lerp(p[1],q[1],t),(lerp(p[2],q[2],t)-z)*unit];
      braces.push({a:end(range[0]),b:end(range[1]),w,kind});
    }
    for(const t of [0,1]){
      const inward=t===0?1:-1;
      for(const side of [-1,1]){
        const off=side*shoulder;
        brace(vertex(t,off,0),vertex(t,off,top),2.5,'tower');
        for(const reach of [.12,.23,.34,.45]){
          brace(vertex(t,off,top-(.45-reach)*26),vertex(t+inward*reach,side*(width/2),height+.8),.54,'stay');
        }
      }
      brace(vertex(t,-shoulder,top-1),vertex(t,shoulder,top-1),2.1,'tower');
    }
  }
  for(const p of view.pylons)if(inside(p)){const [u,v]=local(p);supports.push([u,35.35,v,1.6]);}
  for(const p of view.stations)if(inside(p)){
    let best=Infinity,yaw=0;
    for(const rail of view.rails)for(let i=1;i<rail.points.length;i++){
      const a=rail.points[i-1],b=rail.points[i],dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz;
      if(!d)continue;
      const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/d));
      const gap=Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz);
      if(gap<best){best=gap;yaw=Math.atan2(dx,dz);}
    }
    stations.push([...local(p),yaw]);
  }
  for(const s of roads)if(s.kind==='bridge'){
    const a=s.a.map(n=>n*unit),b=s.b.map(n=>n*unit),n=normal(a,b);
    spans.push({kind:'bridge',width:(s.width??.016)*unit,a:[a[0],.55,a[1],...n,0],b:[b[0],.55,b[1],...n,Math.hypot(b[0]-a[0],b[1]-a[1])]});
  }
  return {spans,supports,stations,trains,braces};
}

// The elevation of a ramp varies along the span. Reserve the moving train envelope above its guideway.
export function blocksFlight(tile,x,y,z){
  const margin=4;
  for(const {a,b,width,kind} of tile.spans){
    const pad=width/2+margin;
    if(x<Math.min(a[0],b[0])-pad || x>Math.max(a[0],b[0])+pad ||
       z<Math.min(a[2],b[2])-pad || z>Math.max(a[2],b[2])+pad)continue;
    const dx=b[0]-a[0],dz=b[2]-a[2],length=dx*dx+dz*dz;
    const t=length?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/length)):0;
    const h=lerp(a[1],b[1],t);
    if(y<h+(kind==='skytrain'?5:1)+margin && y>h-(kind==='skytrain'?3:1.5)-margin &&
       Math.hypot(x-a[0]-t*dx,z-a[2]-t*dz)<pad)return true;
  }
  for(const {a,b,w} of tile.braces){
    const pad=margin+w*.7;
    if(y<Math.min(a[1],b[1])-pad || y>Math.max(a[1],b[1])+pad)continue;
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],len=dx*dx+dy*dy+dz*dz;
    const t=len?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy+(z-a[2])*dz)/len)):0;
    if(Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy,z-a[2]-t*dz)<pad)return true;
  }
  return tile.supports.some(([u,h,v,w])=>y<h+margin && Math.abs(x-u)<w+margin && Math.abs(z-v)<w+margin) ||
    tile.stations.some(([u,v,yaw])=>{
      const dx=x-u,dz=z-v;
      return y>34 && y<48 && Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw)-6.6)<6.6 &&
        Math.abs(dx*Math.sin(yaw)+dz*Math.cos(yaw))<23;
    });
}
