// Chainage is measured from the owner's first vertex, even when a neighbor streams first.
function arterialJunctions(cell, roads, readNeighbor, clipOutside) {
  const metre=1/640, spacing=60*metre, snap=15*metre, minBlock=40*metre, minSine=Math.sin(35*Math.PI/180);
  const priority={spine:0,boulevard:1,collector:2,local:3,alley:4,passage:5};
  const edits=new Map(),cuts=[],guards=[],guardsByWidth=new Map();
  const mouthPoints=new Set(),openings=new Map(),nodeKey=p=>Math.round(p[0]*1e8)+','+Math.round(p[1]*1e8);
  const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const graphs=new Map(),sideArms=new Set(),continuations=new Map();
  function graph(source){
    if(graphs.has(source))return graphs.get(source);
    const nodes=new Map();
    for(const road of source)for(const [p,far] of [[road.a,road.b],[road.b,road.a]]){
      const key=nodeKey(p);
      if(!nodes.has(key))nodes.set(key,[]);
      nodes.get(key).push({road,far});
    }
    graphs.set(source,nodes);
    return nodes;
  }
  // Keep the avenue connection and carry it through the first short block.
  // Side streets there stop at their preceding junction instead of forming a second crossing.
  function approachPath(c,point,keep=false){
    let run=distance(point,c.q),road=c.road,at=c.road[c.end==='a'?'b':'a'];
    let from=c.road[c.end];
    while(run<minBlock-1e-8){
      const links=graph(c.source).get(nodeKey(at));
      if(links.length===1)return true;
      let next,straightest=-Infinity;
      const dx=at[0]-from[0],dy=at[1]-from[1],length=Math.hypot(dx,dy);
      for(const link of links){
        if(link.road===road)continue;
        const step=distance(at,link.far);
        if(step<1e-9)continue;
        const dot=((link.far[0]-at[0])*dx+(link.far[1]-at[1])*dy)/(length*step);
        if(dot>straightest){straightest=dot;next=link;}
      }
      if(!next || (links.length>2 && straightest<.65))return false;
      if(keep && links.length>2){
        const key=nodeKey(at),best=continuations.get(key);
        if(!best || priority[c.road.kind]<priority[best.entry.kind] ||
          (c.road.kind===best.entry.kind && c.road.gridId<best.entry.gridId))
          continuations.set(key,{links,incoming:road,outgoing:next.road,entry:c.road});
      }
      run+=distance(at,next.far);from=at;at=next.far;road=next.road;
    }
    return true;
  }
  function contacts(lines,source,owner,origin){
    const found=[];
    for(const road of source){
      for(const end of ['a','b']){
        const other=end==='a'?'b':'a';
        const p=[road[end][0]+origin[0],road[end][1]+origin[1]];
        const q=[road[other][0]+origin[0],road[other][1]+origin[1]];
        for(const line of lines){
          const x=p[0]-line.a[0],y=p[1]-line.a[1];
          const t=x*line.dx+y*line.dy;
          if(t< -1e-8 || t>line.length+1e-8 || Math.abs(x*line.dy-y*line.dx)>1e-8)continue;
          const s=line.start+Math.max(0,Math.min(t,line.length));
          found.push({road,source,end,q,p,owner,line,s:Math.round(s*1e9)/1e9});
          break;
        }
      }
    }
    return found;
  }
  function approach(c,p,line){
    const dx=c.q[0]-p[0],dy=c.q[1]-p[1],len=Math.hypot(dx,dy);
    return len ? (c.owner?1:-1)*(line.dx*dy-line.dy*dx)/len : 0;
  }
  const borders=cell.shape?.borders??cell.edges.map(e=>({...e,points:[e.p,e.q]}));
  for(const border of borders){
    let length=0;
    const points=border.owner?border.points:[...border.points].reverse();
    const lines=[];
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],len=distance(a,b);
      if(len<1e-10)continue;
      lines.push({a,length:len,start:length,dx:(b[0]-a[0])/len,dy:(b[1]-a[1])/len});
      length+=len;
    }
    if(!length)continue;
    const local=contacts(lines,roads,border.owner,[0,0]);
    const all=local.slice();
    if(local.length){
      const neighbor=readNeighbor(...border.neighbor);
      const offset=neighbor.cell.center.map((n,i)=>n-cell.center[i]);
      all.push(...contacts(lines,neighbor.roads,!border.owner,offset));
    }
    // The arterial junction at either end counts toward intersection spacing.
    const candidates=all.filter(c=>c.s>=minBlock && length-c.s>=minBlock &&
      approach(c,c.p,c.line)>=minSine-1e-8 && approachPath(c,c.p));
    candidates.sort((a,b)=>priority[a.road.kind]-priority[b.road.kind] || a.road.gridId-b.road.gridId ||
      Number(b.owner)-Number(a.owner) || a.s-b.s || a.end.localeCompare(b.end));
    const accepted=new Map(),sites=[];
    for(const c of candidates){
      if(accepted.has(c) || sites.some(s=>Math.abs(s-c.s)<spacing-1e-8))continue;
      sites.push(c.s);accepted.set(c,c.p);
      let partner;
      for(const d of candidates){
        if(d.owner===c.owner || accepted.has(d) || Math.abs(d.s-c.s)>snap+1e-8)continue;
        if(approach(d,c.p,c.line)<minSine-1e-8 || !approachPath(d,c.p))continue;
        if(!partner || Math.abs(d.s-c.s)<Math.abs(partner.s-c.s)-1e-8)partner=d;
      }
      if(partner)accepted.set(partner,c.p);
    }
    guards.push(...lines.map(line=>({line,border})));
    function gap(p){
      let best=Infinity;
      for(const {a,dx,dy,length} of lines){
        const x=p[0]-a[0],y=p[1]-a[1],t=Math.max(0,Math.min(length,x*dx+y*dy));
        best=Math.min(best,Math.hypot(x-t*dx,y-t*dy));
      }
      return best;
    }
    for(const c of local.filter(c=>accepted.has(c))){
      approachPath(c,accepted.get(c),true);
      mouthPoints.add(nodeKey(accepted.get(c)));
      let road=c.road,far=road[c.end==='a'?'b':'a'];
      for(;;){
        if(!openings.has(road))openings.set(road,new Set());
        openings.get(road).add(border);
        const depth=gap(far);
        if(depth>.021/2+road.width/2+6*metre)break;
        // A short final segment may need its next connected segment to reach the interior.
        let next,best=depth+1e-8;
        for(const link of graph(roads).get(nodeKey(far))??[]){
          const d=gap(link.far);
          if(d>best && !openings.get(link.road)?.has(border)){best=d;next=link;}
        }
        if(!next)break;
        road=next.road;far=next.far;
      }
    }
    for(const c of local){
      let ends=edits.get(c.road);
      if(!ends){ends={};edits.set(c.road,ends);}
      ends[c.end]=accepted.get(c)??null;
    }
  }
  function clearanceZones(width){
    if(guardsByWidth.has(width))return guardsByWidth.get(width);
    const zones=[],radius=.021/2+width/2+5*metre;
    for(const {line,border} of guards){
      const {a,dx,dy,length}=line;
      const corner=(s,k)=>[a[0]+dx*s-dy*k*radius,a[1]+dy*s+dx*k*radius];
      const points=[corner(-radius,-1),corner(length+radius,-1),corner(length+radius,1),corner(-radius,1)];
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      zones.push({border,points,minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)});
    }
    guardsByWidth.set(width,zones);
    return zones;
  }
  for(const {links,incoming,outgoing} of continuations.values())
    for(const {road} of links)if(road!==incoming && road!==outgoing)sideArms.add(road);
  const result=[];
  function add(road,a,b){
    const allowed=openings.get(road),zones=clearanceZones(road.width);
    clipOutside(a,b,allowed?zones.filter(z=>!allowed.has(z.border)):zones,false,(p,q)=>{
      if(distance(p,q)>1e-8)result.push({...road,a:p,b:q});
    });
  }
  for(const road of roads){
    if(sideArms.has(road))continue;
    const edit=edits.get(road);
    if(!edit){add(road,road.a,road.b);continue;}
    if(edit.a===null || edit.b===null)continue;
    const a=edit.a??road.a,b=edit.b??road.b;
    add(road,a,b);
    if(distance(a,road.a)>1e-8 || distance(b,road.b)>1e-8){
      const width=(road.width/2+2*metre)/distance(a,b);
      const x=(b[1]-a[1])*width,y=(a[0]-b[0])*width;
      const points=[[a[0]+x,a[1]+y],[b[0]+x,b[1]+y],[b[0]-x,b[1]-y],[a[0]-x,a[1]-y]];
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      cuts.push({points,minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)});
    }
  }
  // Peel only branches orphaned by the boundary edit. Original interior lane ends survive.
  const nodes=graph(result),original=graph(roads),removed=new Set(),queue=[];
  function dangling(k,links){
    if(links.length===1 && !mouthPoints.has(k) && original.get(k)?.length!==1)queue.push(k);
  }
  for(const [k,links] of nodes)dangling(k,links);
  while(queue.length){
    const links=nodes.get(queue.pop());
    if(links.length!==1)continue;
    const {road,far}=links.pop(),key=nodeKey(far),others=nodes.get(key);
    removed.add(road);
    others.splice(others.findIndex(link=>link.road===road),1);
    dangling(key,others);
  }
  const retained=result.filter(r=>!removed.has(r));
  const liveIds=new Set(retained.map(r=>r.gridId));
  return {roads:retained,cuts,removedIds:new Set(roads.filter(r=>!liveIds.has(r.gridId)).map(r=>r.gridId))};
}
