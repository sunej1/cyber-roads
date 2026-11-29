// One surveyed strip. Coordinates use the road study's 640 m cells; elevations use metres.
function meridianTransitStudy(plan) {
  const {water}=plan, nodes=new Map(), cells=new Map();
  const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  const clamp=(t,lo,hi)=>Math.max(lo,Math.min(hi,t));
  const cross=(x,y,u,v)=>x*v-y*u;
  function cell(i,j){
    const key=i+','+j;
    if(!cells.has(key))cells.set(key,plan.district(i,j));
    return cells.get(key);
  }
  function node(p){
    const key=p.map(n=>Math.round(n*1e7)).join(',');
    if(!nodes.has(key))nodes.set(key,{p,links:[],types:new Set()});
    return nodes.get(key);
  }
  function landFraction(p){
    const [west,east]=water.stripBanks(0,p[1]);
    return (p[0]-west)/(east-west);
  }
  function guide(f,y){
    const [west,east]=water.stripBanks(0,y);
    return [west+(east-west)*f,y];
  }
  const hydro=water.region(-7,-9,11,9), riverZones=hydro.water.filter(z=>z.kind==='river');
  function crossesRiver(a,b){
    let dry=0;
    water.drySegments(a,b,riverZones,false,(p,q)=>dry+=distance(p,q));
    return dry+1e-8<distance(a,b);
  }
  // Build the same bounded graph regardless of which part of the study is visible first.
  for(let i=-6;i<=9;i++)for(let j=-8;j<=7;j++){
    const c=cell(i,j);
    const borders=c.shape?.borders??c.edges.map(e=>({...e,points:[e.p,e.q]}));
    for(const e of borders){
      if(!e.owner)continue;
      const points=e.points.map(p=>p.map((v,k)=>v+c.center[k]));
      const a=node(points[0]),b=node(points.at(-1));
      if(a===b || points.some((p,k)=>k && crossesRiver(points[k-1],p)))continue;
      const types=[c.type,cell(...e.neighbor).type];
      const length=points.reduce((sum,p,k)=>sum+(k?distance(points[k-1],p):0),0);
      const mid=mix(a.p,b.p,.5);
      for(const [from,to] of [[a,b],[b,a]]){
        from.links.push({to,length,mid,types,points:from===a?points:points.slice().reverse()});
        for(const type of types)from.types.add(type);
      }
    }
  }
  const candidates=[...nodes.values()].filter(n=>n.links.length>=2);
  function nearest(p,allowed){
    let best,score=Infinity;
    for(const n of candidates){
      if(!allowed(n))continue;
      const cost=distance(p,n.p);
      if(cost<score){score=cost;best=n;}
    }
    return best;
  }
  function route(start,end,cost){
    if(!start || !end)return [];
    const open=new Set([start]),parents=new Map(),g=new Map([[start,0]]);
    const f=new Map([[start,distance(start.p,end.p)]]);
    while(open.size){
      let here;
      for(const n of open)if(!here || f.get(n)<f.get(here))here=n;
      if(here===end){
        const path=[here];
        while(parents.has(here)){here=parents.get(here);path.push(here);}
        return path.reverse();
      }
      open.delete(here);
      for(const edge of here.links){
        const next=edge.to,score=g.get(here)+cost(here,edge);
        if(score>=(g.get(next)??Infinity))continue;
        parents.set(next,here);g.set(next,score);f.set(next,score+distance(next.p,end.p));open.add(next);
      }
    }
    return [];
  }
  function railAlignment(chain,radius){
    const points=chain.map(n=>n.p);
    // Two rail bends can share a short border only if both tangent lengths fit along it.
    for(;;){
      const trim=points.map((b,i)=>{
        if(i===0 || i===points.length-1)return 0;
        const a=points[i-1],c=points[i+1];
        const cosine=((b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1]))/(distance(a,b)*distance(b,c));
        return radius*Math.tan(Math.acos(clamp(cosine,-1,1))/2);
      });
      const i=points.findIndex((p,j)=>j>0 && trim[j-1]+trim[j]>distance(points[j-1],p)*.98);
      if(i<0)return fillet(points,radius,true);
      if(i===1 || i===points.length-1)points.splice(i===1?1:i-1,1);
      else points.splice(i-1,2,mix(points[i-1],points[i],.5));
    }
  }
  // Roads shorten the fillet on tight blocks. Rail has already reserved its full tangent length.
  function fillet(points,radius,fitted=false){
    const line=[points[0]];
    for(let i=1;i<points.length-1;i++){
      const [a,v,b]=points.slice(i-1,i+2),la=distance(a,v),lb=distance(v,b);
      if(Math.min(la,lb)<1e-7)continue;
      const ux=(v[0]-a[0])/la,uy=(v[1]-a[1])/la,vx=(b[0]-v[0])/lb,vy=(b[1]-v[1])/lb;
      const angle=Math.atan2(cross(ux,uy,vx,vy),ux*vx+uy*vy);
      if(Math.abs(angle)<.015){line.push(v);continue;}
      const tan=Math.tan(Math.abs(angle)/2),r=fitted?radius:Math.min(radius,.45*Math.min(la,lb)/tan);
      const trim=r*tan,start=[v[0]-trim*ux,v[1]-trim*uy],sign=Math.sign(angle);
      const cx=start[0]-sign*r*uy,cy=start[1]+sign*r*ux;
      const initial=Math.atan2(start[1]-cy,start[0]-cx),count=Math.ceil(Math.abs(angle)/.14);
      line.push(start);
      for(let k=1;k<=count;k++)line.push([cx+r*Math.cos(initial+angle*k/count),cy+r*Math.sin(initial+angle*k/count)]);
    }
    line.push(points.at(-1));
    return line;
  }
  function track(kind,points,height,width){
    const chain=[0];
    for(let i=1;i<points.length;i++)chain.push(chain[i-1]+distance(points[i-1],points[i]));
    return {kind,points,height,width,chain,length:chain.at(-1)};
  }
  function at(line,s){
    const i=line.chain.findIndex(x=>x>=s && x>0);
    return i<1?line.points.at(-1):mix(line.points[i-1],line.points[i],(s-line.chain[i-1])/(line.chain[i]-line.chain[i-1]));
  }
  const rails=[],stations=[],reserved=new Set(), railEdges=new Set();
  for(const fraction of [1/3,2/3]){
    const allowed=n=>!reserved.has(n) && landFraction(n.p)>.03 && landFraction(n.p)<.97;
    const anchors=[-6,-3,0,3,6].map(y=>nearest(guide(fraction,y),allowed));
    const chain=[];
    for(let i=1;i<anchors.length;i++){
      const section=route(anchors[i-1],anchors[i],(_,e)=>allowed(e.to)
        ?e.length*(1+38*(landFraction(e.mid)-fraction)**2):Infinity);
      if(!section.length)throw Error('The surveyed rail anchors must connect');
      // Adjacent anchor spans occasionally retrace a block. Erase that loop before fitting rail.
      for(const n of section){
        const index=chain.indexOf(n);
        if(index>=0)chain.length=index+1;else chain.push(n);
      }
    }
    chain.forEach((n,i)=>{
      reserved.add(n);
      if(i){
        railEdges.add(n.links.find(e=>e.to===chain[i-1]));
        railEdges.add(chain[i-1].links.find(e=>e.to===n));
      }
    });
    const rail=track('skytrain',railAlignment(chain,.30),38,20);
    rails.push(rail);
    stations.push(rail.points[0],rail.points.at(-1));
    for(let s=rails.length===1 ? .85 : 1.85;s<rail.length-.5;s+=2.3){
      const p=at(rail,s);
      if(!water.wet(...p))stations.push(p);
    }
  }
  // Use an existing bridge on the west river. Run to inland arterial junctions on both sides.
  const bridge=hydro.bridges.filter(b=>water.bankInfo(...b.a).r===0)
    .sort((a,b)=>Math.abs(a.a[1])-Math.abs(b.a[1]))[0];
  const landings=[bridge.a,bridge.b], approaches=[],ramps=[];
  const targets=[[water.stripBanks(-1,bridge.a[1]-1)[0]+1.8,bridge.a[1]-1],guide(.94,bridge.b[1]+1)];
  for(let side=0;side<2;side++){
    const sign=side?1:-1, landing=landings[side];
    const entry=nearest([landing[0]+sign*.8,landing[1]],n=>sign*(n.p[0]-landing[0])>.25 && !crossesRiver(landing,n.p));
    const hubScore=n=>distance(n.p,targets[side])+(n.types.has(5)||n.types.has(9)||n.types.has(2)?0:.45);
    const hubs=candidates.filter(n=>!reserved.has(n) && (!side || (landFraction(n.p)>.76 && landFraction(n.p)<1)) &&
      sign*(n.p[0]-landing[0])>1 && !n.types.has(6) && !water.wet(...n.p) && water.bankInfo(...n.p).distance>.3 &&
      n.links.filter(e=>e.length>.48).length>=2).sort((a,b)=>hubScore(a)-hubScore(b));
    function roadCost(here,e){
      const shared=railEdges.has(e)?4:0;
      const dx=e.to.p[0]-here.p[0],dy=e.to.p[1]-here.p[1],theta=water.bankInfo(...e.mid).angle;
      const along=(dx*Math.cos(theta)+dy*Math.sin(theta))/Math.hypot(dx,dy);
      const district=Math.min(...e.types.map(t=>[3,4,5,9].includes(t)?0:(t===2||t===6) ? .9 : t===10 ? .6 : .25));
      return e.length*(1+.9*along*along+district+shared);
    }
    let path,exits,hub;
    for(hub of hubs){
      path=route(entry,hub,roadCost);
      if(path.length<2)continue;
      exits=hub.links.filter(e=>e.to!==path.at(-2) && !e.types.includes(6) && e.length>.48 &&
        !water.wet(...at(track('arterial',e.points,0,0),Math.min(.6,e.length))));
      if(exits.length>=2)break;
    }
    if(!exits || exits.length<2)throw Error('No surveyed hub has two dry ramp exits');
    // Keep the surveyed span straight through both seats, with tangent approach curves on dry land.
    const direction=sign/distance(...landings),run=Math.min(.34,distance(landing,entry.p)*.42);
    const lead=[landing[0]+(bridge.b[0]-bridge.a[0])*direction*run,landing[1]+(bridge.b[1]-bridge.a[1])*direction*run];
    // Cross a rail-occupied block at its middle instead of running both decks along it.
    const alignment=[];
    for(let i=0;i<path.length;i++){
      const first=i;
      while(i+1<path.length && railEdges.has(path[i].links.find(e=>e.to===path[i+1])))i++;
      alignment.push(first===i?path[i].p:mix(path[first].p,path[i].p,.5));
    }
    const approach=fillet([landing,lead,...alignment],.23);
    approaches.push(approach);
    for(let k=0;k<2;k++){
      const exit=exits[k];
      const street=track('arterial',exit.points,0,0);
      const end=at(street,Math.min(street.length,k ? .60 : .53));
      const len=distance(hub.p,end),middle=mix(hub.p,end,.5),offset=k ? .012 : -.012;
      middle[0]-=(end[1]-hub.p[1])/len*offset;middle[1]+=(end[0]-hub.p[0])/len*offset;
      const ramp=track('ramp',fillet([hub.p,middle,end],.2),20,8);
      ramp.endHeight=0;ramps.push(ramp);
    }
  }
  const highway=track('expressway',[...approaches[0].reverse(),...approaches[1]],20,22);
  const crossings=[],pylons=[];
  function intersection(a,b,c,d){
    const x=b[0]-a[0],y=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1],det=cross(x,y,u,v);
    if(Math.abs(det)<1e-12)return;
    const t=cross(c[0]-a[0],c[1]-a[1],u,v)/det,s=cross(c[0]-a[0],c[1]-a[1],x,y)/det;
    if(t>=0 && t<=1 && s>=0 && s<=1)return mix(a,b,t);
  }
  function gap(p,a,b){
    const dx=b[0]-a[0],dy=b[1]-a[1];
    return distance(p,mix(a,b,clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy),0,1)));
  }
  const decks=[highway,...ramps];
  for(const rail of rails){
    for(let i=1;i<rail.points.length;i++)for(let j=1;j<highway.points.length;j++){
      const p=intersection(rail.points[i-1],rail.points[i],highway.points[j-1],highway.points[j]);
      if(p && !crossings.some(c=>distance(c.p,p)<1e-7))crossings.push({p,clearance:rail.height-3-highway.height});
    }
    for(let s=.065;s<rail.length;s+=.13){
      const p=at(rail,s);
      if(!water.wet(...p) && decks.every(d=>d.points.slice(1).every((b,i)=>gap(p,d.points[i],b)>(d.width/2+3)/640)))pylons.push(p);
    }
  }
  const corridors=[];
  for(const line of [...rails,...decks])for(let i=1;i<line.points.length;i++){
    const [a,b]=line.points.slice(i-1,i+1),len=distance(a,b);
    if(len<1e-9)continue;
    const w=line.width/1280,x=w*(b[0]-a[0])/len,y=w*(b[1]-a[1])/len;
    const points=[[a[0]-x+y,a[1]-y-x],[b[0]+x+y,b[1]+y-x],[b[0]+x-y,b[1]+y+x],[a[0]-x-y,a[1]-y+x]];
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    corridors.push({points,minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)});
  }
  function reservations(left,top,right,bottom){
    return corridors.filter(c=>c.maxX>=left && c.minX<=right && c.maxY>=top && c.minY<=bottom);
  }
  return {rails,stations,highway,bridge,ramps,crossings,pylons,reservations};
}
