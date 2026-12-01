// All setbacks are measured from the shared, smoothed arterial centreline, in 640 m units.
function districtFrontage(cell, water, reserves) {
  const metre=1/640, depth=.021/2+50*metre, spacing=70*metre, scale=1e6;
  const serviceWidth=7*metre, walk=2*metre;
  const integer=p=>({X:Math.round(p[0]*scale),Y:Math.round(p[1]*scale)});
  const coords=p=>[p.X/scale,p.Y/scale];
  const fill=ClipperLib.PolyFillType.pftNonZero;
  const intersect=ClipperLib.ClipType.ctIntersection, difference=ClipperLib.ClipType.ctDifference;
  const path=cell.shape.ring.map(integer);
  function inset(points,depth){
    const op=new ClipperLib.ClipperOffset(2,.12*metre*scale),result=[];
    op.AddPath(points,ClipperLib.JoinType.jtRound,ClipperLib.EndType.etClosedPolygon);
    op.Execute(result,-depth*scale);return result;
  }
  function cut(subject,polygon,operation=intersect){
    const op=new ClipperLib.Clipper(),result=[];
    op.AddPaths(subject,ClipperLib.PolyType.ptSubject,true);
    op.AddPaths(polygon,ClipperLib.PolyType.ptClip,true);
    op.Execute(operation,result,fill,fill);return result;
  }
  const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
  const inside=(p,ring)=>ClipperLib.Clipper.PointInPolygon(integer(p),ring)!==0;
  const rings=inset(path,depth),interior=inset(path,depth+serviceWidth/2+walk);
  // Even a street running parallel to the service road must leave room for both sidewalks.
  const core=inset(path,depth+18*metre);
  if(rings.length!==1 || interior.length!==1 || core.length!==1 || !inside([0,0],core[0]))return null;
  const coreEdges=core[0].map((p,i,loop)=>({a:coords(p),b:coords(loop[(i+1)%loop.length])}));
  const ring=rings[0].map(coords),edges=[];
  let length=0;
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],len=distance(a,b);
    edges.push({a,b,len,start:length});length+=len;
  }
  const separation=(a,b)=>Math.min(Math.abs(a-b),length-Math.abs(a-b));
  function hits(a,b,boundaries=edges){
    const dir=sub(b,a),found=[];
    for(const edge of boundaries){
      const side=sub(edge.b,edge.a),delta=sub(edge.a,a),den=cross(dir,side);
      if(Math.abs(den)<1e-12)continue;
      const t=cross(delta,side)/den,u=cross(delta,dir)/den;
      if(t< -1e-8 || t>1+1e-8 || u< -1e-8 || u>1+1e-8)continue;
      found.push({t:Math.max(0,Math.min(1,t)),s:(edge.start??0)+Math.max(0,Math.min(1,u))*(edge.len??0),
        sine:edge.len?Math.abs(den)/(Math.hypot(...dir)*edge.len):0});
    }
    return found.sort((p,q)=>p.t-q.t).filter((p,i,list)=>!i || Math.abs(p.t-list[i-1].t)>1e-8);
  }
  function usableBlock(poly){return inset(poly.map(integer),15*metre).length>0;}
  const interiorEdges=interior[0].map((v,i,loop)=>[v,loop[(i+1)%loop.length]]);
  function blocks(points){
    if(points.length<3)return [];
    const original=points.map(integer);
    // Blocks inside every boundary half-plane keep their original vertices and subdivision.
    if(interiorEdges.every(([a,b])=>original.every(p=>(b.X-a.X)*(p.Y-a.Y)>=(b.Y-a.Y)*(p.X-a.X))))
      return [{points}];
    const pieces=cut([original],interior);
    return pieces.map(p=>{
      const clipped=Math.abs(Math.abs(ClipperLib.Clipper.Area(p))-Math.abs(ClipperLib.Clipper.Area(original)))>scale*scale*1e-8;
      const points=p.map(coords);
      return {points,open:clipped && !usableBlock(points)};
    });
  }

  const service=cell.type===4?'collector':'local';
  const roads=edges.map(({a,b})=>({a,b,kind:service,width:serviceWidth,frontage:'service'}));
  const entries=[],accessCuts=[];
  const world=p=>[cell.center[0]+p[0],cell.center[1]+p[1]];
  const radius=Math.max(...cell.shape.ring.map(p=>Math.hypot(...p)));
  const [cx,cy]=cell.center,waterCuts=reserves(cell,water.region(cx-radius,cy-radius,cx+radius,cy+radius));
  function dry(a,b){
    let len=0;water.drySegments(world(a),world(b),waterCuts,false,(p,q)=>len+=distance(p,q));
    return len>=distance(a,b)-1e-8;
  }
  for(const border of cell.shape.borders){
    // A single normal off the longest shared segment gives the two districts aligned arterial access.
    const line=border.points;
    let best=1;
    for(let i=2;i<line.length;i++)if(distance(line[i-1],line[i])>distance(line[best-1],line[best]))best=i;
    const a=line[best-1],b=line[best],len=distance(a,b);
    if(len<150*metre)continue;
    const dx=(b[0]-a[0])/len,dy=(b[1]-a[1])/len;
    const p=mix(a,b,.5),end=[p[0]-dy*depth*1.6,p[1]+dx*depth*1.6];
    const hit=hits(p,end)[0];
    if(!hit || hit.sine<.8 || entries.some(s=>separation(s,hit.s)<spacing))continue;
    const q=mix(p,end,hit.t);
    if(!dry(p,q))continue;
    entries.push(hit.s);
    roads.push({a:p,b:q,width:serviceWidth,kind:service,frontage:'access'});
    accessCuts.push(corridor(p,q,serviceWidth));
  }
  function corridor(a,b,width){
    const len=distance(a,b),w=(width/2+walk)/len;
    const dx=(b[1]-a[1])*w,dy=(a[0]-b[0])*w;
    const points=[[a[0]+dx,a[1]+dy],[b[0]+dx,b[1]+dy],[b[0]-dx,b[1]-dy],[a[0]-dx,a[1]-dy]];
    return {points,minX:Math.min(...points.map(v=>v[0])),maxX:Math.max(...points.map(v=>v[0])),
      minY:Math.min(...points.map(v=>v[1])),maxY:Math.max(...points.map(v=>v[1]))};
  }

  function join(layout){
    const candidates=[],extensions=[];
    for(const road of layout.roads){
      const {a,b}=road,len=distance(a,b);
      if(len<1e-8)continue;
      const cuts=hits(a,b,coreEdges),knots=[0,...cuts.map(c=>c.t),1];
      for(let i=1;i<knots.length;i++){
        const lo=knots[i-1],hi=knots[i];
        if(hi-lo<1e-8 || !inside(mix(a,b,(lo+hi)/2),core[0]))continue;
        const piece={...road,a:lo===0?a:mix(a,b,lo),b:hi===1?b:mix(a,b,hi)};
        roads.push(piece);
        for(const [end,t,sign] of [['a',lo,-1],['b',hi,1]]){
          if(!cuts.some(h=>Math.abs(h.t-t)<1e-8))continue;
          const from=piece[end],ray=mix(a,b,t+sign*40*metre/len);
          const hit=hits(from,ray)[0];
          if(!hit || hit.sine<Math.sin(50*Math.PI/180))continue;
          const to=mix(from,ray,hit.t);
          if(dry(from,to))candidates.push({piece,end,from,to,s:hit.s});
        }
      }
    }
    const priority=['spine','boulevard','collector','local','alley','passage'];
    candidates.sort((a,b)=>priority.indexOf(a.piece.kind)-priority.indexOf(b.piece.kind) ||
      a.piece.gridId-b.piece.gridId || a.s-b.s);
    for(const {piece,end,from,to,s} of candidates){
      if(entries.some(entry=>separation(entry,s)<spacing))continue;
      entries.push(s);
      piece[end]=to;
      extensions.push(corridor(from,to,piece.width));
    }
    layout.roads=roads;
    layout.plots=water.dryPlots(layout.plots,[0,0],extensions);
  }

  function plots(){
    const outer=inset(path,.021/2+walk),inner=inset(path,depth-serviceWidth/2-walk);
    const belt=cut(outer,inner,difference);
    const count=Math.max(8,Math.round(length/(72*metre)));
    const rays=Array.from({length:count},(_,i)=>{
      const s=length*i/count,e=edges.find(e=>e.start+e.len>=s);
      const p=mix(e.a,e.b,(s-e.start)/e.len),k=4*radius/Math.hypot(...p);
      return integer([k*p[0],k*p[1]]);
    });
    const result=[];
    for(let i=0;i<count;i++){
      const sector=[integer([0,0]),rays[i],rays[(i+1)%count]];
      for(const p of cut(belt,[sector])){
        const pieces=water.dryPlots([{points:p.map(coords),kind:'lot'}],[0,0],accessCuts);
        for(const piece of pieces)result.push({points:piece.points,kind:usableBlock(piece.points)?'lot':'plaza'});
      }
    }
    return result;
  }
  return {blocks,join,plots};
}
