// Map units are coarse grid cells, each 640 m across. Geometry is local to the requested view.
function meridianRoadPlan(seed, smoothArterials=true) {
  const names = ['Japantown', 'Chinatown', 'Corporate district', 'Slums', 'Mass housing',
    'Industrial district', 'Upper-class Residential', 'Entertainment', 'Technology bazaar', 'Docklands', 'Riverfront Commercial'];
  // Warp amplitudes in cell units. The working waterfront uses surveyed straight rows.
  const bend=[.036,.022,0,.24,0,.003,.07,0,.034,0,0];
  function hash(x,y,salt) {
    let h=seed ^ Math.imul(x,0x9e3779b1) ^ Math.imul(y,0x85ebca77) ^ Math.imul(salt,0x27d4eb2d);
    h=Math.imul(h^(h>>>16),0x21f0aaad);
    h=Math.imul(h^(h>>>15),0x735a2d97);
    return ((h^(h>>>15))>>>0)/4294967296;
  }
  function noise(x,y,salt) {
    const a=Math.floor(x),b=Math.floor(y), smooth=t=>t*t*(3-2*t);
    const u=smooth(x-a),v=smooth(y-b);
    return ((1-u)*hash(a,b,salt)+u*hash(a+1,b,salt))*(1-v)
      +((1-u)*hash(a,b+1,salt)+u*hash(a+1,b+1,salt))*v;
  }
  function site(i,j) {return [i+.2+.6*hash(i,j,1),j+.2+.6*hash(i,j,2)];}
  const water=meridianWaterways(hash,noise);
  const cores=new Map();
  function core(i,j) {
    const key=i+','+j;
    if(cores.has(key))return cores.get(key);
    const start=Math.floor(hash(i,j,3)*16);
    let fallback,best=-Infinity;
    for(let n=0;n<16;n++){
      const index=(start+5*n)%16, c=[4*i+index%4,4*j+Math.floor(index/4)];
      const p=site(...c),d=water.bankInfo(...p).distance;
      if(!water.wet(...p) && d>.82){fallback=c;break;}
      if(!water.wet(...p) && d>best){fallback=c;best=d;}
    }
    if(cores.size>256)cores.clear();
    cores.set(key,fallback);return fallback;
  }
  function baseType(i,j) {
    const c=core(Math.floor(i/4),Math.floor(j/4));
    if(i===c[0] && j===c[1]) return [2,7,8][Math.floor(hash(i,j,5)*3)];
    return Math.floor(hash(i,j,6)*9);
  }
  function density(x,y) {
    let nearest=Infinity;
    const a=Math.floor(x/4), b=Math.floor(y/4);
    for(let i=a-1;i<=a+1;i++) for(let j=b-1;j<=b+1;j++) {
      const p=site(...core(i,j));
      nearest=Math.min(nearest,Math.hypot(x-p[0],y-p[1]));
    }
    return .22+.3*noise(x/4,y/4,7)+.48*Math.max(0,1-nearest/3.1)**2;
  }
  const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  const rawCells=new Map();
  function rawCell(i,j,halo=2) {
    const key=i+','+j;
    if(halo===2 && rawCells.has(key))return rawCells.get(key);
    const center=site(i,j), candidates=[];
    let polygon=[[-2,-2],[2,-2],[2,2],[-2,2]];
    // The farthest point from its home-square site is .8 sqrt(2). A Voronoi neighbor
    // must be within twice that radius. Sites three grid indices apart are >= 2.4 apart.
    for(let a=i-halo;a<=i+halo;a++) for(let b=j-halo;b<=j+halo;b++){
      if(a===i && b===j) continue;
      const p=site(a,b), dx=p[0]-center[0], dy=p[1]-center[1], half=(dx*dx+dy*dy)/2;
      candidates.push({a,b,dx,dy,half});
      const next=[];
      for(let k=0;k<polygon.length;k++){
        const p=polygon[k], q=polygon[(k+1)%polygon.length];
        const d=p[0]*dx+p[1]*dy-half, e=q[0]*dx+q[1]*dy-half;
        if(d<=0) next.push(p);
        if((d<0 && e>0)||(d>0 && e<0)) next.push(mix(p,q,d/(d-e)));
      }
      polygon=next;
    }
    const edges=polygon.map((p,k)=>{
      const q=polygon[(k+1)%polygon.length], mid=mix(p,q,.5);
      const gap=c=>Math.abs(mid[0]*c.dx+mid[1]*c.dy-c.half);
      const n=candidates.reduce((best,c)=>gap(c)<gap(best)?c:best);
      return {p,q,neighbor:[n.a,n.b],owner:i<n.a || (i===n.a && j<n.b)};
    });
    const result={i,j,center,polygon,edges};
    if(halo===2){
      if(rawCells.size>=1024)rawCells.clear();
      rawCells.set(key,result);
    }
    return result;
  }
  const smoothed=smoothArterials && arterialBoundaries(rawCell);
  function district(i,j,halo=2) {
    const raw=rawCell(i,j,halo),{center,polygon,edges}=raw;
    const shape=smoothed ? smoothed(raw) : null;
    let type=baseType(i,j);
    if(type===3 && edges.some(e=>[2,6].includes(baseType(...e.neighbor))))type=massHousing;
    const orientation=noise(center[0]/3,center[1]/3,8);
    let angle=(orientation<.38?0:orientation<.62?1:2)*Math.PI/6,focus=center;
    const radius=Math.max(...polygon.map(p=>Math.hypot(...p)));
    const patch=water.region(center[0]-radius,center[1]-radius,center[0]+radius,center[1]+radius);
    function frontage(lines){
      const local=p=>[p[0]-center[0],p[1]-center[1]];
      let best=null;
      for(const q of lines){
        const shore=clip(local(q.shoreA),local(q.shoreB),edges);
        const span=clip(local(q.a),local(q.b),edges);
        if(!shore || !span)continue;
        const length=Math.hypot(shore[1][0]-shore[0][0],shore[1][1]-shore[0][1]);
        const mid=mix(span[0],span[1],.5),point=[center[0]+mid[0],center[1]+mid[1]];
        if(length<.001 || (best && length<=best.length) || water.wet(...point))continue;
        best={length,point,angle:Math.atan2(q.b[1]-q.a[1],q.b[0]-q.a[0])};
      }
      return best;
    }
    const river=frontage(patch.quays), canal=frontage(patch.canalBanks),roll=hash(i,j,85);
    let frontageKind=null;
    if(river && roll<.29){type=9;frontageKind='river';}
    else if((river || canal) && roll>.56){
      type=10;frontageKind=river && (!canal || hash(i,j,87)<.5)?'river':'canal';
    }
    if(frontageKind){
      const front=frontageKind==='river'?river:canal;
      focus=front.point;angle=front.angle;
    }
    if(water.wet(...focus)){
      focus=polygon.map(p=>[center[0]+p[0]*.96,center[1]+p[1]*.96]).find(p=>!water.wet(...p))??null;
    }
    return {i,j,center,focus,frontageKind,polygon,edges,shape,type,name:names[type],density:density(...center),angle};
  }
  const massHousing=4;
  function clip(a,b,edges) {
    let lo=0,hi=1;
    for(const {p,q} of edges){
      const cross=r=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
      const u=cross(a),v=cross(b);
      if(u<0 && v<0) return null;
      if(u<0) lo=Math.max(lo,u/(u-v));
      if(v<0) hi=Math.min(hi,u/(u-v));
    }
    return lo<hi?[mix(a,b,lo),mix(a,b,hi)]:null;
  }
  function gridProjection(cell) {
    const amplitude=bend[cell.type],cs=Math.cos(cell.angle),sn=Math.sin(cell.angle);
    const segments=cell.shape?.segments??cell.edges;
    const normals=segments.map(({p,q})=>{
      const len=Math.hypot(q[0]-p[0],q[1]-p[1]);
      return {p,x:(p[1]-q[1])/len,y:(q[0]-p[0])/len};
    });
    return (u,v,jitterU,jitterV,pitch)=>{
      const x=u*cs-v*sn,y=u*sn+v*cs;
      if(!amplitude)return [x,y];
      // A full straight grid span at the boundary keeps interpolated crossings on the lattice.
      let clearance=Infinity;
      for(const n of normals)clearance=Math.min(clearance,(x-n.p[0])*n.x+(y-n.p[1])*n.y);
      const t=Math.max(0,Math.min(1,(clearance-pitch)/.25)),fade=t*t*(3-2*t);
      const wx=x+cell.center[0],wy=y+cell.center[1];
      const a=fade*(jitterU+2*amplitude*(noise(wx*2,wy*2,10)-.5));
      const b=fade*(jitterV+2*amplitude*(noise(wx*2,wy*2,11)-.5));
      return [x+a*cs-b*sn,y+a*sn+b*cs];
    };
  }
  const approaches=new Map();
  function grid(cell,roadsOnly,removedIds){
    const shape=cell.shape;
    const layout=districtLayout(shape?{...cell,polygon:shape.hull,edges:shape.hullEdges}:cell,
      gridProjection(cell),hash,clip,roadsOnly,removedIds);
    if(shape?.pockets.length){
      layout.roads=layout.roads.flatMap(road=>{
        const pieces=[];
        water.drySegments(road.a,road.b,shape.pockets,false,(a,b)=>pieces.push({...road,a,b}));
        return pieces;
      });
    }
    return layout;
  }
  function remember(cell,roads){
    if(approaches.size>=192)approaches.clear();
    const entry={cell:{center:cell.center},roads};
    approaches.set(cell.i+','+cell.j,entry);
    return entry;
  }
  function readNeighbor(i,j){
    const entry=approaches.get(i+','+j);
    if(entry)return entry;
    const cell=district(i,j);
    return remember(cell,grid(cell,true).roads);
  }
  function junctions(cell){
    if(cell.junctions)return cell.junctions;
    let entry=approaches.get(cell.i+','+cell.j);
    if(!entry)entry=remember(cell,grid(cell,true).roads);
    return cell.junctions=arterialJunctions(cell,entry.roads,readNeighbor,water.drySegments);
  }
  function layout(cell){
    if(cell.layout)return cell.layout;
    const joined=junctions(cell),layout=grid(cell,false,joined.removedIds);
    layout.roads=joined.roads;
    if(joined.cuts.length)layout.plots=water.dryPlots(layout.plots,[0,0],joined.cuts);
    return cell.layout=layout;
  }
  function streets(cell){return junctions(cell).roads;}
  function reserves(cell,patch){
    return cell.type===10 && patch.canalReserve.length
      ?patch.reserve.filter(z=>z.kind==='river').concat(patch.canalReserve):patch.reserve;
  }
  function groundChunk(x,y,readCell=district) {
    const corners=[[0,0],[1,0],[1,1],[0,1]], result=[];
    const sides=corners.map((p,k)=>({p,q:corners[(k+1)%4]}));
    const patch=water.region(x,y,x+1,y+1);
    function add(kind,a,b,width){
      const line=clip([a[0]-x,a[1]-y],[b[0]-x,b[1]-y],sides);
      if(line && Math.hypot(line[0][0]-line[1][0],line[0][1]-line[1][1])>1e-9)
        result.push({kind,a:line[0],b:line[1],width});
    }
    // Include the maximum junction displacement beyond the raw Voronoi covering radius.
    const reach=.8*Math.SQRT2+(smoothed ? .2 : 0), halo=smoothed?2:1;
    for(let i=x-halo;i<=x+halo;i++) for(let j=y-halo;j<=y+halo;j++) {
      const [sx,sy]=site(i,j);
      if(Math.hypot(Math.max(x-sx,0,sx-x-1),Math.max(y-sy,0,sy-y-1))>reach)continue;
      const cell=readCell(i,j), ox=cell.center[0]-x,oy=cell.center[1]-y;
      const boundary=cell.shape?.ring??cell.polygon;
      const outside=boundary.every(p=>p[0]+ox<0)||boundary.every(p=>p[0]+ox>1)
        ||boundary.every(p=>p[1]+oy<0)||boundary.every(p=>p[1]+oy>1);
      if(outside) continue;
      const zones=reserves(cell,patch);
      function store(kind,p,q,width) {
        const a=[p[0]+cell.center[0],p[1]+cell.center[1]], b=[q[0]+cell.center[0],q[1]+cell.center[1]];
        if(Math.max(a[0],b[0])<x || Math.min(a[0],b[0])>x+1 || Math.max(a[1],b[1])<y || Math.min(a[1],b[1])>y+1)return;
        const crossing=['arterial','collector','spine','boulevard'].includes(kind);
        water.drySegments(a,b,zones,crossing,(a,b,bridge)=>add(bridge?'bridge':kind,a,b,width));
      }
      for(const r of streets(cell))store(r.kind,r.a,r.b,r.width);
      for(const e of cell.shape?.segments??cell.edges)if(e.owner)store('arterial',e.p,e.q);
      function bankRoad(q,kind,masks){
        const line=clip([q.a[0]-cell.center[0],q.a[1]-cell.center[1]],[q.b[0]-cell.center[0],q.b[1]-cell.center[1]],cell.shape?.hullEdges??cell.edges);
        if(!line) return;
        water.drySegments(...line,cell.shape?.pockets??[],false,(p,q)=>{
          const [a,b]=[p,q].map(v=>[v[0]+cell.center[0],v[1]+cell.center[1]]);
          water.drySegments(a,b,masks,true,(a,b,bridge)=>add(bridge?'bridge':kind,a,b));
        });
      }
      const riverRoad=cell.type===9?'quay':cell.type===10?'promenade':cell.type===4?'collector':'local';
      for(const q of patch.quays)bankRoad(q,riverRoad,patch.water);
      if(cell.type===10)for(const q of patch.canalBanks)bankRoad(q,'promenade',patch.reserve);
    }
    for(const bridge of patch.bridges)add('bridge',bridge.a,bridge.b);
    return result;
  }
  function expressway(i,j,axis) {
    const point=n=>site(...core(i+(axis===0?n:0),j+(axis===1?n:0)));
    const [p,a,b,q]=[-1,0,1,2].map(point);
    // Neighboring spans share endpoint and tangent even when loaded in reverse order.
    return [a,[a[0]+(b[0]-p[0])/6,a[1]+(b[1]-p[1])/6],
      [b[0]-(q[0]-a[0])/6,b[1]-(q[1]-a[1])/6],b];
  }
  function ramps(i,j,axis) {
    const cell=district(...core(i,j)), candidates=streets(cell).filter(s=>s.kind==='collector'||s.kind==='boulevard'||s.kind==='spine');
    if(!candidates.length)return [];
    return [-1,1].map(side=>{
      const t=side<0?.76:.24;
      const [a,b,c,d]=expressway(i-(side<0 && axis===0?1:0),j-(side<0 && axis===1?1:0),axis);
      const v=mix(mix(a,b,t),mix(b,c,t),t),w=mix(mix(b,c,t),mix(c,d,t),t);
      const start=mix(v,w,t);
      const target=[cell.center[0]+(axis===0?side*.15:0),cell.center[1]+(axis===1?side*.15:0)];
      let end,dx,dy,best=Infinity;
      for(const s of candidates){
        const p=[s.a[0]+cell.center[0],s.a[1]+cell.center[1]];
        const distance=Math.hypot(target[0]-p[0],target[1]-p[1]);
        if(distance>=best || water.wet(...p) || water.bankInfo(...p).distance<.05)continue;
        end=p;dx=s.b[0]-s.a[0];dy=s.b[1]-s.a[1];best=distance;
      }
      if(!end)return null;
      const h=.27*Math.hypot(end[0]-start[0],end[1]-start[1]);
      const sign=(start[0]-end[0])*dx+(start[1]-end[1])*dy>=0?1:-1;
      const handle=h/Math.hypot(dx,dy)*sign;
      const run=side*h/Math.hypot(w[0]-v[0],w[1]-v[1]);
      return [start,[start[0]-(w[0]-v[0])*run,start[1]-(w[1]-v[1])*run],
        [end[0]+dx*handle,end[1]+dy*handle],end];
    }).filter(Boolean);
  }
  return {district,layout,streets,reserves,groundChunk,expressway,ramps,site,density,water,names};
}
