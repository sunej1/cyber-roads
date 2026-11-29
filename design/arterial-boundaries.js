// The three incident site IDs identify a junction in every independently generated chunk.
function arterialBoundaries(rawCell) {
  const nodes=new Map();
  const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const mix=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const direction=(a,b)=>{const d=distance(a,b);return d ? [(b[0]-a[0])/d,(b[1]-a[1])/d] : [0,0];};
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
  function junction(sites) {
    sites=sites.slice().sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
    const key=sites.join('/');
    if(nodes.has(key))return nodes.get(key);
    const arms=[];
    let point;
    for(const [i,j,k] of [[0,1,2],[0,2,1],[1,2,0]]){
      const cell=rawCell(...sites[i]),edges=cell.edges;
      const index=edges.findIndex(e=>String(e.neighbor)===String(sites[j]));
      const before=edges[(index+edges.length-1)%edges.length],after=edges[(index+1)%edges.length];
      const atStart=String(before.neighbor)===String(sites[k]);
      const world=p=>[p[0]+cell.center[0],p[1]+cell.center[1]];
      point??=world(atStart?edges[index].p:edges[index].q);
      const end=world(atStart?edges[index].q:edges[index].p);
      arms.push({pair:[sites[i],sites[j]].join('/'),length:distance(point,end),dir:direction(point,end),
        next:[sites[i],sites[j],atStart?after.neighbor:before.neighbor]});
    }
    const node={point,arms,shortest:arms.reduce((a,b)=>a.length<=b.length?a:b)};
    if(nodes.size>=4096)nodes.clear();
    nodes.set(key,node);
    return node;
  }
  function position(node) {
    if(node.position)return node.position;
    const link=node.shortest;
    if(link.length<.2){
      const far=junction(link.next);
      if(far.shortest.pair===link.pair){
        // Opposing outer arms and two substantial turns distinguish a dogleg from a short city block.
        const dogleg=node.arms.some(a=>a!==link && Math.abs(dot(a.dir,link.dir))<.90 &&
          far.arms.some(b=>b!==far.shortest && dot(a.dir,b.dir)<-.93 && Math.abs(dot(b.dir,link.dir))<.90));
        if(dogleg){
          const mid=mix(node.point,far.point,.5);
          node.collapsed=far.collapsed=true;
          return node.position=far.position=mid;
        }
      }
    }
    return node.position=node.point;
  }
  function paths(node) {
    if(node.paths)return node.paths;
    const v=position(node), paths=new Map(node.arms.map(a=>[a.pair,[v]]));
    if(!node.collapsed){
      const ends=node.arms.map(a=>position(junction(a.next)));
      const dirs=ends.map(p=>direction(v,p));
      let pair=[0,1];
      for(const [i,j] of [[0,2],[1,2]])if(dot(dirs[i],dirs[j])<dot(dirs[pair[0]],dirs[pair[1]]))pair=[i,j];
      const [a,b]=pair, cosine=Math.max(-1,Math.min(1,-dot(dirs[a],dirs[b])));
      // A nominal 80 m bend, shortened where two neighboring fillets share a short block.
      const trim=Math.min(.125*Math.tan(Math.acos(cosine)/2),.35*distance(v,ends[a]),.35*distance(v,ends[b]));
      if(trim>1e-5){
        const tip=i=>mix(v,ends[i],trim/distance(v,ends[i]));
        const p=tip(a),q=tip(b),steps=Math.max(2,2*Math.ceil(trim/.032));
        const curve=Array.from({length:steps+1},(_,i)=>{
          const t=i/steps;
          return mix(mix(p,v,t),mix(v,q,t),t);
        });
        const half=steps/2;
        paths.set(node.arms[a].pair,curve.slice(0,half+1).reverse());
        paths.set(node.arms[b].pair,curve.slice(half));
        paths.set(node.arms[3-a-b].pair,[curve[half]]);
      }
    }
    return node.paths=paths;
  }

  function zone(points){
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    return {points,minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)};
  }
  return cell=>{
    const home=[cell.i,cell.j],edges=cell.edges,segments=[],borders=[];
    const corners=edges.map((e,i)=>paths(junction([home,e.neighbor,edges[(i+edges.length-1)%edges.length].neighbor])));
    const local=p=>[p[0]-cell.center[0],p[1]-cell.center[1]];
    edges.forEach((e,i)=>{
      const pair=(e.owner?[home,e.neighbor]:[e.neighbor,home]).join('/');
      const line=corners[i].get(pair).concat(corners[(i+1)%edges.length].get(pair).slice().reverse()).map(local);
      borders.push({points:line,neighbor:e.neighbor,owner:e.owner});
      for(let j=1;j<line.length;j++)if(distance(line[j-1],line[j])>1e-10)segments.push({p:line[j-1],q:line[j],owner:e.owner});
    });
    const ring=segments.map(e=>e.p), hull=ring.slice(),pockets=[];
    // Fill each concave ear to recover a convex clipping envelope. Subtract the same triangles after layout.
    for(let i=0,checked=0;checked<hull.length && hull.length>3;){
      const a=hull[(i+hull.length-1)%hull.length],b=hull[i],c=hull[(i+1)%hull.length];
      const turn=cross(a,b,c);
      if(turn<=1e-14 && !hull.some(p=>p!==a && p!==b && p!==c &&
        cross(a,c,p)>0 && cross(c,b,p)>0 && cross(b,a,p)>0)){
        if(turn<0)pockets.push(zone([a,c,b]));
        hull.splice(i,1);i=(i+hull.length-1)%hull.length;checked=0;
      }else{i=(i+1)%hull.length;checked++;}
    }
    const hullEdges=hull.map((p,i)=>({p,q:hull[(i+1)%hull.length]}));
    const parcelCuts=pockets.slice();
    for(const {p,q} of segments){
      const [dx,dy]=direction(p,q),w=.021/2;
      // Square caps overlap adjacent segments so the entire arterial width stays clear at bends.
      const corner=(v,along,across)=>[v[0]+w*(along*dx-across*dy),v[1]+w*(along*dy+across*dx)];
      parcelCuts.push(zone([corner(p,-1,-1),corner(q,1,-1),corner(q,1,1),corner(p,-1,1)]));
    }
    return {ring,segments,borders,hull,hullEdges,pockets,parcelCuts};
  };
}
