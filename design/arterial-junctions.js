// Chainage is measured from the owner's first vertex, even when a neighbor streams first.
function arterialJunctions(cell, roads, readNeighbor, clipOutside) {
  const metre=1/640, spacing=60*metre, snap=15*metre, minSine=Math.sin(35*Math.PI/180);
  const priority={spine:0,boulevard:1,collector:2,local:3,alley:4,passage:5};
  const edits=new Map(),cuts=[],guards=[],guardsByWidth=new Map();
  const mouthPoints=new Set(),openings=new Map(),nodeKey=p=>Math.round(p[0]*1e8)+','+Math.round(p[1]*1e8);
  let connected;
  const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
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
          found.push({road,end,q,p,owner,line,s:Math.round(s*1e9)/1e9});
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
    // Reserve the arterial junction itself; two adjacent borders each own half its clearance.
    const candidates=all.filter(c=>c.s>=spacing/2 && length-c.s>=spacing/2 && approach(c,c.p,c.line)>=minSine-1e-8);
    candidates.sort((a,b)=>priority[a.road.kind]-priority[b.road.kind] || a.road.gridId-b.road.gridId ||
      Number(b.owner)-Number(a.owner) || a.s-b.s || a.end.localeCompare(b.end));
    const accepted=new Map(),sites=[];
    for(const c of candidates){
      if(accepted.has(c) || sites.some(s=>Math.abs(s-c.s)<spacing-1e-8))continue;
      sites.push(c.s);accepted.set(c,c.p);
      let partner;
      for(const d of candidates){
        if(d.owner===c.owner || accepted.has(d) || Math.abs(d.s-c.s)>snap+1e-8)continue;
        if(approach(d,c.p,c.line)<minSine-1e-8)continue;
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
      mouthPoints.add(nodeKey(accepted.get(c)));
      let road=c.road,far=road[c.end==='a'?'b':'a'];
      for(;;){
        if(!openings.has(road))openings.set(road,new Set());
        openings.get(road).add(border);
        const depth=gap(far);
        if(depth>.021/2+road.width/2+6*metre)break;
        // A short final segment may need its next connected segment to reach the interior.
        if(!connected){
          connected=new Map();
          for(const r of roads)for(const [p,q] of [[r.a,r.b],[r.b,r.a]]){
            const key=nodeKey(p);
            if(!connected.has(key))connected.set(key,[]);
            connected.get(key).push({road:r,far:q});
          }
        }
        let next,best=depth+1e-8;
        for(const link of connected.get(nodeKey(far))??[]){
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
      if(accepted.has(c))ends[c.end]={point:accepted.get(c)};
      else{
        const sine=Math.abs(approach(c,c.p,c.line));
        // Stop both sidewalks clear of the arterial, including on shallow approaches.
        ends[c.end]={retreat:(.021/2+c.road.width/2+6*metre)/Math.max(.01,sine)};
      }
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
  const result=[];
  function add(road,a,b){
    const allowed=openings.get(road),zones=clearanceZones(road.width);
    clipOutside(a,b,allowed?zones.filter(z=>!allowed.has(z.border)):zones,false,(p,q)=>{
      if(distance(p,q)>1e-8)result.push({...road,a:p,b:q});
    });
  }
  for(const road of roads){
    const edit=edits.get(road);
    if(!edit){add(road,road.a,road.b);continue;}
    const len=distance(road.a,road.b),lo=(edit.a?.retreat??0)/len,hi=1-(edit.b?.retreat??0)/len;
    if(hi-lo<1e-8)continue;
    const at=t=>road.a.map((v,i)=>v+t*(road.b[i]-v));
    const a=edit.a?.point??(lo?at(lo):road.a),b=edit.b?.point??(hi===1?road.b:at(hi));
    add(road,a,b);
    if((edit.a?.point && distance(a,road.a)>1e-8) || (edit.b?.point && distance(b,road.b)>1e-8)){
      const width=(road.width/2+2*metre)/distance(a,b);
      const x=(b[1]-a[1])*width,y=(a[0]-b[0])*width;
      const points=[[a[0]+x,a[1]+y],[b[0]+x,b[1]+y],[b[0]-x,b[1]-y],[a[0]-x,a[1]-y]];
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      cuts.push({points,minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)});
    }
  }
  // A short remnant between two cuts cannot serve as a street by itself.
  const degrees=new Map();
  for(const r of result)for(const p of [r.a,r.b]){
    const k=nodeKey(p);degrees.set(k,(degrees.get(k)??0)+1);
  }
  return {roads:result.filter(r=>distance(r.a,r.b)>=5*metre ||
    degrees.get(nodeKey(r.a))>1 || degrees.get(nodeKey(r.b))>1 ||
    [r.a,r.b].some(p=>mouthPoints.has(nodeKey(p)))),cuts};
}
