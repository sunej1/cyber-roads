import {streetHeight, sidewalkWidth} from './street-profile.js';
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
// The quays stop at canal mouths. Clip the surveyed shore against the other waterway first.
export function quaySpans(x,z,water,unit,streets){
  const region=water.region(x,z,x+1,z+1),spans=[];
  const landings=streets.filter(s=>s.kind==='bridge').map(s=>{
    const w=s.r+sidewalkWidth+.3;
    const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([end,side])=>[
      x+((end<0?s.ax:s.bx)+end*s.dx*w-side*s.dz*w)/unit,
      z+((end<0?s.az:s.bz)+end*s.dz*w+side*s.dx*w)/unit]);
    const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
    return {points,minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...zs),maxY:Math.max(...zs)};
  });
  for(const [banks,other] of [[region.quays,'canal'],[region.canalBanks,'river']]){
    const cuts=region.water.filter(zone=>zone.kind===other).concat(landings);
    for(const {shoreA,shoreB,a:land} of banks){
      const dx=shoreB[0]-shoreA[0],dz=shoreB[1]-shoreA[1],len=Math.hypot(dx,dz);
      const sign=(land[0]-shoreA[0])*dz-(land[1]-shoreA[1])*dx>0?1:-1;
      const nx=sign*dz/len,nz=-sign*dx/len;
      water.drySegments(shoreA,shoreB,cuts,false,(a,b)=>{
        const range=clipLine(a,b,x,z);
        if(!range)return;
        const point=t=>{
          const u=lerp(a[0],b[0],t),v=lerp(a[1],b[1],t);
          return [(u-x)*unit,.32,(v-z)*unit,nx,nz,Math.hypot(u-shoreA[0],v-shoreA[1])*unit];
        };
        spans.push({kind:'quaywall',width:3,a:point(range[0]),b:point(range[1])});
      });
    }
  }
  return spans;
}
export function buildInfrastructure(x,z,view,roads,water,unit){
  const spans=[],supports=[],stations=[],trains=[],braces=[],lamps=[],signs=[];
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
        const end=l.kind==='ramp' && l.endHeight===0 ? streetHeight : (l.endHeight??l.height)+.35;
        return [(lerp(a[0],b[0],t)-x)*unit,lerp(l.height+.35,end,distance/l.length),
          (lerp(a[1],b[1],t)-z)*unit,lerp(miters[i-1][0],miters[i][0],t),lerp(miters[i-1][1],miters[i][1],t),distance*unit];
      };
      spans.push({kind:l.kind,width:l.width,a:point(range[0]),b:point(range[1])});
      if(l.kind==='skytrain')continue;
      if(l.kind==='expressway'){
        const a=point(range[0]),b=point(range[1]);
        for(let m=Math.ceil(a[5]/46)*46;m<b[5];m+=46){
          const p=point((m/unit-l.chain[i-1])/(l.chain[i]-l.chain[i-1]));
          const side=(Math.round(m/46)%2?1:-1),nx=p[3]*side,nz=p[4]*side;
          lamps.push([p[0]+nx*(l.width/2-.4),p[1],p[2]+nz*(l.width/2-.4),Math.atan2(-nx,-nz)]);
        }
      }
      const start=point(range[0])[5],end=point(range[1])[5];
      for(let m=Math.ceil(start/52)*52;m<end;m+=52){
        const t=(m/unit-l.chain[i-1])/(l.chain[i]-l.chain[i-1]),p=point(t);
        if(p[1]>3 && !water.wet(x+p[0]/unit,z+p[2]/unit))supports.push([p[0],p[1]-1.4,p[2],2.0,Math.atan2(b[0]-a[0],b[1]-a[1])]);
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
    for(const [t,side] of [[.08,1],[.92,-1]]){
      const p=vertex(t,side*(width/2-.5),height+.35);
      if(inside([p[0],p[2]]))signs.push([(p[0]-x)*unit,p[1],(p[2]-z)*unit,Math.atan2(n[1]*side,-n[0]*side)]);
    }
    // Anchor the towers inside the river, beyond the surface quay roads.
    const inset=Math.min(.14,55/len);
    for(const [t,inward] of [[inset,1],[1-inset,-1]]){
      for(const side of [-1,1]){
        const off=side*shoulder;
        brace(vertex(t,off+side*3,-2),vertex(t,off,top),3.1,'tower');
        brace(vertex(t,off+side*3,-2),vertex(t,off+side*2.7,4),5,'footing');
        brace(vertex(t,off,top-3),vertex(t-inward*inset,side*(width/2),height+.8),.54,'stay');
        for(const reach of [.12,.23,.34,.45]){
          brace(vertex(t,off,top-(.45-reach)*26),vertex(t+inward*reach*(1-2*inset),side*(width/2),height+.8),.54,'stay');
        }
      }
      brace(vertex(t,-shoulder,top-11),vertex(t,0,top-2),1.5,'strut');
      brace(vertex(t,shoulder,top-11),vertex(t,0,top-2),1.5,'strut');
      brace(vertex(t,-shoulder,top-1),vertex(t,shoulder,top-1),2.1,'tower');
    }
  }
  function trackYaw(p){
    let best=Infinity,yaw=0;
    for(const rail of view.rails)for(let i=1;i<rail.points.length;i++){
      const a=rail.points[i-1],b=rail.points[i],dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz;
      if(!d)continue;
      const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/d));
      const gap=Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz);
      if(gap<best){best=gap;yaw=Math.atan2(dx,dz);}
    }
    return yaw;
  }
  for(const p of view.pylons)if(inside(p)){
    const [u,v]=local(p);supports.push([u,35.35,v,1.6,trackYaw(p)]);
  }
  for(const p of view.stations)if(inside(p)){
    const yaw=trackYaw(p),ax=p[0]+Math.cos(yaw)*12.2/unit,az=p[1]-Math.sin(yaw)*12.2/unit;
    // Keep the lift footprint off intersecting decks, surface streets and the water.
    const clear=(a,b,width)=>{
      const dx=b[0]-a[0],dz=b[1]-a[1],len=dx*dx+dz*dz;
      const t=len?Math.max(0,Math.min(1,((ax-a[0])*dx+(az-a[1])*dz)/len)):0;
      return Math.hypot(ax-a[0]-t*dx,az-a[1]-t*dz)*unit>width/2+2.8;
    };
    const lift=!water.wet(ax,az) && Math.floor(ax)===x && Math.floor(az)===z &&
      roads.every(r=>clear([x+r.a[0],z+r.a[1]],[x+r.b[0],z+r.b[1]],(r.width??.021)*unit)) &&
      [...view.highways,...view.ramps].every(r=>r.points.slice(1).every((b,i)=>clear(r.points[i],b,r.width)));
    stations.push([...local(p),yaw,lift]);
  }
  // A fixed world lattice gives a fragmented arterial one lamp per block, including across tile seams.
  for(const road of roads){
    if(!['arterial','quay','spine','boulevard','collector'].includes(road.kind))continue;
    const [ax,az]=road.a,[bx,bz]=road.b,dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
    if(len<1e-8)continue;
    const alongX=Math.abs(dx)>Math.abs(dz);
    const u=(alongX?x+ax:z+az)*unit,v=(alongX?x+bx:z+bz)*unit;
    for(let m=Math.ceil(Math.min(u,v)/64)*64;m<Math.max(u,v);m+=64){
      const t=(m-u)/(v-u),side=Math.sign(v-u)*(Math.round(m/64)%2?1:-1);
      const nx=side*dz/len,nz=-side*dx/len,off=(road.width??(road.kind==='collector'?.011:.021))*unit/2+1;
      const xx=(ax+dx*t)*unit+nx*off,zz=(az+dz*t)*unit+nz*off;
      if(!water.wet(x+xx/unit,z+zz/unit))lamps.push([xx,0,zz,Math.atan2(-nx,-nz)]);
    }
  }
  for(const s of roads)if(s.kind==='bridge'){
    const a=s.a.map(n=>n*unit),b=s.b.map(n=>n*unit),n=normal(a,b);
    const shore=water.region(x,z,x+1,z+1);
    water.drySegments([x+s.a[0],z+s.a[1]],[x+s.b[0],z+s.b[1]],shore.water,'all',(p,q,wet)=>{
      if(!wet)return;
      const end=v=>[(v[0]-x)*unit,streetHeight,(v[1]-z)*unit,...n,Math.hypot((v[0]-x)*unit-a[0],(v[1]-z)*unit-a[1])];
      spans.push({kind:'bridge',width:(s.width??.016)*unit+2*sidewalkWidth,a:end(p),b:end(q)});
    });
  }
  return {spans,supports,stations,trains,braces,lamps,signs};
}

// Piers carry the deck from the verges when its centreline runs over a ground street.
export function clearStreetFixtures(tile,streets,x,z,unit,water,view){
  const gap=(u,v,s)=>{
    const t=Math.max(0,Math.min(s.len,(u-s.ax)*s.dx+(v-s.az)*s.dz));
    return Math.hypot(u-s.ax-s.dx*t,v-s.az-s.dz*t)-s.r;
  };
  tile.lamps=tile.lamps.filter(([u,h,v])=>h>1 || streets.every(s=>
    s.kind==='passage' || s.kind==='promenade' || gap(u,v,s)>.45));
  const lowerDecks=[];
  for(const line of [...view.highways,...view.ramps])for(let i=1;i<line.points.length;i++){
    const a=line.points[i-1],b=line.points[i],ax=(a[0]-x)*unit,az=(a[1]-z)*unit;
    const dx=(b[0]-a[0])*unit,dz=(b[1]-a[1])*unit,len=Math.hypot(dx,dz);
    if(len)lowerDecks.push({ax,az,dx:dx/len,dz:dz/len,len,r:line.width/2});
  }
  tile.supports=tile.supports.flatMap(p=>{
    const [u,h,v,w,yaw]=p,clear=(a,b)=>streets.every(s=>gap(a,b,s)>sidewalkWidth+w*1.6);
    if(clear(u,v))return [p];
    if(h<8)return [];
    const cs=Math.cos(yaw),sn=Math.sin(yaw),feet=[];
    for(const side of [-1,1]){
      let foot;
      for(const radius of [7,11,15,19])for(const along of [0,-8,8,-14,14,-18,18]){
        if(foot)break;
        const a=u+side*cs*radius+sn*along,b=v-side*sn*radius+cs*along;
        if(!clear(a,b) || water.wet(x+a/unit,z+b/unit) || (h>30 && lowerDecks.some(s=>gap(a,b,s)<w*1.6)))continue;
        foot=[a,h,b,w,yaw];
        tile.braces.push({kind:'pierCap',a:[a,h-1,b],b:[u,h-1,v],w:2});
        feet.push(foot);
      }
    }
    return feet;
  });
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
    const lateral=Math.hypot(x-a[0]-t*dx,z-a[2]-t*dz);
    let aboveDeck=lateral>width/2-margin ? .76 : .12;
    if(kind==='skytrain')aboveDeck=5;
    if(kind==='quaywall')aboveDeck=.14;
    if(y<h+aboveDeck+margin && y>h-(kind==='skytrain'?4.2:2.7)-margin && lateral<pad)return true;
  }
  for(const {a,b,w} of tile.braces){
    const pad=margin+w*.7;
    if(y<Math.min(a[1],b[1])-pad || y>Math.max(a[1],b[1])+pad)continue;
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],len=dx*dx+dy*dy+dz*dz;
    const t=len?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy+(z-a[2])*dz)/len)):0;
    if(Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy,z-a[2]-t*dz)<pad)return true;
  }
  for(const [u,h,v,yaw] of tile.signs){
    const dx=x-u,dz=z-v,side=dx*Math.cos(yaw)-dz*Math.sin(yaw),along=dx*Math.sin(yaw)+dz*Math.cos(yaw);
    if(y>h-margin && y<h+9+margin && Math.abs(along)<margin+.6 &&
      (Math.abs(side)<margin+.35 || (y>h+6-margin && side>-margin && side<8+margin)))return true;
  }
  if(tile.lamps.some(([u,h,v])=>Math.hypot(x-u,z-v)<margin+2.8 && y>h-margin && y<h+8+margin))return true;
  return tile.supports.some(([u,h,v,w,yaw])=>{
    if(y>h+margin)return false;
    const dx=x-u,dz=z-v,atCap=y>h-2.4-margin;
    return Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw))<(atCap?w*2.4:w*1.15)+margin &&
      Math.abs(dx*Math.sin(yaw)+dz*Math.cos(yaw))<w*1.3+margin;
  }) || tile.stations.some(([u,v,yaw,lift])=>{
      const dx=x-u,dz=z-v;
      const side=dx*Math.cos(yaw)-dz*Math.sin(yaw),along=dx*Math.sin(yaw)+dz*Math.cos(yaw);
      return (y>34 && y<48 && Math.abs(side-8.25)<6.8 && Math.abs(along)<23) ||
        (lift && y<47 && Math.abs(side-12.2)<5.8 && Math.abs(along)<6.3);
    });
}
