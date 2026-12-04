// Coordinates and full road widths are in the study's 640 m cell units.
function districtLayout(cell, project, hash, clip, roadsOnly=false, removedIds) {
  // Street pitches in 40 m modules, then typical lot frontage and local street width in cell units.
  const profiles = [
    [2, 2, .032, .009], [1, 2, .026, .006],
    [4, 4, .12, .019], [2, 3, .036, .007],
    [4, 6, .10, .017], [6, 6, .18, .022],
    [3, 3, .065, .011], [3, 3, .070, .016],
    [3, 3, .048, .010], [3, 6, .19, .015],
    [2, 4, .083, .011],
  ];
  const { type, edges } = cell;
  const [uPitch, vPitch, frontage, localWidth] = profiles[type];
  const module=40/640;
  const du=uPitch*module, dv=vPitch*module;
  const wedgeBlocks=roadsOnly?null:prepareArterialWedges(cell);
  const roads = [], plots = [];
  const seed = Math.floor(hash(cell.i, cell.j, 101) * 4294967296);
  const random = (x, y, salt) => hash(x, y, seed ^ salt);
  const mix = (a, b, t) => [a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t];
  const dot = (p, x, y) => p[0]*x + p[1]*y;

  // The inverse rotation bounds the scan to this cell plus the projection's displacement.
  const cs = Math.cos(cell.angle), sn = Math.sin(cell.angle);
  const centerU=dot(cell.center,cs,sn),centerV=dot(cell.center,-sn,cs);
  // The nearest lattice intersection anchors district landmarks such as Chinatown's spine.
  const phaseU=Math.round(centerU/du)*du-centerU,phaseV=Math.round(centerV/dv)*dv-centerV;
  const us = cell.polygon.map(p => dot(p, cs, sn)-phaseU);
  const vs = cell.polygon.map(p => dot(p, -sn, cs)-phaseV);
  const margin = type === 3 ? .42 : .25;
  const x0 = Math.floor((Math.min(...us)-margin)/du), x1 = Math.ceil((Math.max(...us)+margin)/du);
  const y0 = Math.floor((Math.min(...vs)-margin)/dv), y1 = Math.ceil((Math.max(...vs)+margin)/dv);
  const stride = 2*(x1-x0)+1, nodes = new Array(stride*(2*(y1-y0)+1));
  function node(x, y) {
    const k = (y-2*y0)*stride + x-2*x0;
    if (nodes[k]) return nodes[k];
    const u = x*du/2+phaseU, v = y*dv/2+phaseV;
    let jitterU=0,jitterV=0;
    if (type === 3) {
      // Uneven row widths and staggered junctions compound the supplied organic bend.
      jitterU = du * (.20*(random(x, 0, 1)-.5) + .14*(random(x, y, 2)-.5));
      jitterV = dv * (.20*(random(0, y, 3)-.5) + .14*(random(x, y, 4)-.5));
    }
    return nodes[k] = project(u,v,jitterU,jitterV,Math.max(du,dv));
  }
  const bounds = edges.map(({p,q}) => {
    const nx = p[1]-q[1], ny = q[0]-p[0];
    return [nx, ny, dot(p,nx,ny)];
  });
  // Clip a convex polygon to n.p >= h; return its original vertices when wholly inside.
  function half(poly, nx, ny, h) {
    let inside = 0;
    for (const p of poly) if (dot(p,nx,ny) >= h) inside++;
    if (inside === poly.length) return poly;
    if (!inside) return [];
    const out = [];
    let a = poly[poly.length-1], da = dot(a,nx,ny)-h;
    for (const b of poly) {
      const db = dot(b,nx,ny)-h;
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) out.push(mix(a,b,da/(da-db)));
      if (db >= 0) out.push(b);
      a = b; da = db;
    }
    return out;
  }
  function store(kind, points, row) {
    if (points.length < 3) return;
    let area = 0;
    for (let i=1; i+1<points.length; i++) {
      const a=points[0], b=points[i], c=points[i+1];
      area += (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
    }
    if (area > 1e-9) plots.push(row===undefined?{kind,points}:{kind,points,row});
  }
  function street(axis, k) {
    if (type === 4) return 'collector';
    if (type === 3) return 'local';
    if (type === 1 && axis === 0 && k === 0) return 'spine';
    if (type === 0 && axis === 1 && k % 6 === 0) return 'boulevard';
    if (k % 3 === 0) return 'collector';
    if (type === 1 && axis === 0) return 'alley';
    return 'local';
  }
  function slumSides(axis,x,y,kind) {
    const along=axis===0?y:x, across=axis===0?x:y;
    if(type!==3 || across%3===0 || Math.abs(along)%2!==axis || random(x,y,19+axis)>.58)return [kind,kind];
    return random(x,y,21+axis)<.5 ? [null,kind] : [kind,null];
  }
  function width(kind) {
    switch (kind) {
      case 'collector': return 1.5*localWidth;
      case 'spine': return .033;
      case 'boulevard': return .024;
      case 'alley': return .004;
      case 'passage': return .003;
      default: return localWidth;
    }
  }
  function inside(p) {
    return bounds.every(([nx,ny,h]) => dot(p,nx,ny) >= h);
  }
  const pending=[],removedSides=new Map();
  function clearedSide(p,q){
    for(const [a,b] of [[p,q],[q,p]]){
      const ends=removedSides.get(a);
      if(!ends)continue;
      if(ends.has(b))return true;
      const dx=b[0]-a[0],dy=b[1]-a[1],squared=dx*dx+dy*dy;
      for(const end of ends){
        const x=end[0]-a[0],y=end[1]-a[1],along=x*dx+y*dy;
        if(along<=0 || Math.abs(dx*y-dy*x)>1e-10)continue;
        // A block side can cover two grid segments, or just half of one.
        if(along>=squared || removedSides.get(end)?.has(b))return true;
      }
    }
    return false;
  }
  let gridId;
  function road(kind, a, b) {
    const id=gridId++;
    if(!roadsOnly && removedIds?.has(id)){
      for(const [p,q] of [[a,b],[b,a]]){
        if(!removedSides.has(p))removedSides.set(p,new Set());
        removedSides.get(p).add(q);
      }
    }
    const keepA=inside(a), keepB=inside(b);
    if (keepA && keepB) {
      roads.push({kind,a,b,width:width(kind),gridId:id});
      return;
    }
    const s = clip(a,b,edges);
    if (!s || Math.hypot(s[1][0]-s[0][0],s[1][1]-s[0][1]) < 1e-8) return;
    // The supplied clip interpolates even uncut endpoints. Retain shared junctions exactly.
    roads.push({kind, gridId:id, a:keepA ? a : s[0], b:keepB ? b : s[1], width:width(kind)});
  }
  function span(poly, nx, ny) {
    let lo = Infinity, hi = -Infinity;
    for (const p of poly) {
      const d = dot(p,nx,ny);
      lo = Math.min(lo,d); hi = Math.max(hi,d);
    }
    return [lo, hi];
  }
  function strips(poly, nx, ny, target, x, y, salt) {
    const [lo,hi] = span(poly,nx,ny);
    const count = Math.max(1,Math.round((hi-lo)/target));
    let rest = poly;
    for (let k=1; k<count; k++) {
      const jitter = (random(x,y,salt+k)-.5)*(type === 3 ? .8 : .36);
      const h = lo+(hi-lo)*(k+jitter)/count;
      store('lot',half(rest,-nx,-ny,-h));
      rest = half(rest,nx,ny,h);
    }
    store('lot',rest);
  }

  for (let y=y0; y<y1; y++) for (let x=x0; x<x1; x++) {
    gridId=16*((y-y0)*(x1-x0)+x-x0);
    const X=2*x, Y=2*y;
    const a=node(X,Y), b=node(X+2,Y), c=node(X+2,Y+2), d=node(X,Y+2);
    const south=street(1,y), north=street(1,y+1), west=street(0,x), east=street(0,x+1);
    const quarters = type === 3 || type === 8;
    const splitSides = quarters || type === 0;
    const left = splitSides && node(X,Y+1), right = splitSides && node(X+2,Y+1);
    const lower = quarters && node(X+1,Y), upper = quarters && node(X+1,Y+2);
    const middle = quarters && node(X+1,Y+1);
    const corners = [a,b,c,d];
    const samples = quarters ? [a,b,c,d,left,right,lower,upper,middle] :
      splitSides ? [a,b,c,d,left,right] : corners;
    const boundary = bounds.filter(([nx,ny,h]) => samples.some(p => dot(p,nx,ny)<h));
    if (boundary.some(([nx,ny,h]) => samples.every(p => dot(p,nx,ny)<h))) continue;

    // South and west own the through streets. Both sides of a junction use the same node.
    const S=slumSides(1,x,y,south), N=slumSides(1,x,y+1,north);
    const W=slumSides(0,x,y,west), E=slumSides(0,x+1,y,east);
    if (quarters) { if(S[0])road(south,a,lower); if(S[1])road(south,lower,b); }
    else road(south,a,b);
    if (splitSides) { if(W[0])road(west,a,left); if(W[1])road(west,left,d); }
    else road(west,a,d);
    const cuts = [];
    if ([2,6,7,8].includes(type)) {
      for (let k=0; k<4; k++) {
        const i=x+Number(k===1 || k===2), j=y+Number(k>=2);
        const central = i===0 && j===0;
        if (!central && !((type===2 || type===7) && i%2===0 && j%2===0)) continue;
        const p=corners[k], opposite=corners[(k+2)%4];
        const dx=opposite[0]-p[0], dy=opposite[1]-p[1], len=Math.hypot(dx,dy);
        const nx=dx/len, ny=dy/len;
        const size=type===8 ? .063 : type===6 ? .046 : .055;
        cuts.push([nx,ny,dot(p,nx,ny)+size]);
      }
    }

    // Each face lists its bounding streets in winding order. Parcel cuts are made inside
    // the resulting road setbacks, including the diagonal frontage of triangular blocks.
    function parcels(face, sides, salt) {
      if(roadsOnly)return;
      // The next grid block owns the north and east streets of this face.
      if(removedIds?.size)pending.push(()=>finishFace(face,sides,salt));
      else finishFace(face,sides,salt);
    }
    function finishFace(face,sides,salt){
      let poly=face;
      for (let k=0; k<face.length; k++) {
        const p=face[k], q=face[(k+1)%face.length];
        const nx=p[1]-q[1], ny=q[0]-p[0];
        const reclaimed=sides[k] && removedSides.size && clearedSide(p,q);
        const setback=reclaimed?0:.0015+(sides[k] ? width(sides[k])/2 : 0);
        poly=half(poly,nx,ny,dot(p,nx,ny)+setback*Math.hypot(nx,ny));
      }
      for(const block of wedgeBlocks(poly)){
        if(block.open)store('plaza',block.points);
        else subdivide(block.points,salt);
      }
    }
    function subdivide(poly,salt){
      for (const [nx,ny,h] of cuts) {
        store(type===8 ? 'hub' : 'plaza',half(poly,-nx,-ny,-h));
        poly=half(poly,nx,ny,h);
      }
      if (poly.length<3) return;
      if (type===6 && !cuts.length && random(x,y,12)<.22) {
        const center=[0,0];
        for (const p of poly) { center[0]+=p[0]/poly.length; center[1]+=p[1]/poly.length; }
        const court=poly.map(p => mix(center,p,.43));
        store('park',court);
        for (let k=0; k<poly.length; k++) {
          const n=(k+1)%poly.length;
          store('lot',[poly[k],poly[n],court[n],court[k]]);
        }
        return;
      }
      const alongV = type===4 || type===9 || type===10 || (type===3 && random(x,y,salt)<.45);
      const end=alongV ? d : b;
      const dx=end[0]-a[0], dy=end[1]-a[1], len=Math.hypot(dx,dy);
      const nx=dx/len, ny=dy/len;
      if (type===4) {
        // Reserve long, parallel buildings with open ground between adjacent footprints.
        const [lo,hi]=span(poly,nx,ny), [left,right]=span(poly,-ny,nx);
        const count=Math.max(1,Math.round((hi-lo)/.089));
        const pad=(right-left)*.12;
        poly=half(half(poly,-ny,nx,left+pad),ny,-nx,-right+pad);
        for (let k=0; k<count; k++) {
          const mid=lo+(hi-lo)*(k+.5)/count, r=Math.min(.018,(hi-lo)/count*.23);
          store('slab',half(half(poly,nx,ny,mid-r),-nx,-ny,-mid-r),x+','+y);
        }
      } else if (type===1 || type===6 || type===2) {
        const [lo,hi]=span(poly,-ny,nx);
        if (hi-lo > frontage*1.6) {
          const h=(lo+hi)/2;
          strips(half(poly,-ny,nx,h),nx,ny,frontage,x,y,salt);
          strips(half(poly,ny,-nx,-h),nx,ny,frontage,x,y,salt+31);
        } else strips(poly,nx,ny,frontage,x,y,salt);
      } else strips(poly,nx,ny,frontage,x,y,salt);
    }

    if (quarters) {
      const tech=type===8, lane=tech ? 'passage' : 'alley';
      const deadLeft=random(x,y,15)<.5;
      const l=tech || deadLeft ? lane : null, r=tech || !deadLeft ? lane : null;
      if (l) road(l,left,middle);
      if (r) road(r,middle,right);
      const cross=tech ? lane : null;
      if (cross) { road(cross,lower,middle); road(cross,middle,upper); }
      parcels([a,lower,middle,left],[S[0],cross,l,W[0]],40);
      parcels([lower,b,right,middle],[S[1],E[0],r,cross],50);
      parcels([middle,right,c,upper],[r,E[1],N[1],cross],60);
      parcels([left,middle,upper,d],[l,cross,N[0],W[1]],70);
    } else if (type===0) {
      const lane=random(x,y,16)<.8 ? 'alley' : null;
      if (lane) road(lane,left,right);
      parcels([a,b,right,left],[south,east,lane,west],40);
      parcels([left,right,c,d],[lane,east,north,west],50);
    } else if (type===7 && (x+y+1)%2===0) {
      road('boulevard',b,d);
      parcels([a,b,d],[south,'boulevard',west],40);
      parcels([b,c,d],[east,north,'boulevard'],50);
    } else parcels(corners,[south,east,north,west],40);
  }
  for(const finish of pending)finish();
  return {roads,plots};
}
