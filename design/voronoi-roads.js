// Map units are coarse grid cells, each 640 m across. Geometry is local to the requested view.
function meridianRoadPlan(seed) {
  const names = ['Japantown', 'Chinatown', 'Corporate district', 'Slums', 'Mass housing',
    'Industrial district', 'Upper-class Residential', 'Entertainment', 'Technology bazaar', 'Docklands', 'Riverfront Commercial'];
  // Interior street pitch and lateral bend in cell units; access lanes sit between streets.
  const pitch = [.122,.116,.15,.10,.17,.22,.132,.139,.109,.205,.14];
  const bend = [.07,.095,.013,.19,.039,.025,.16,.06,.12,.025,.07];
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
  function core(i,j) {
    return [i*4+1+Math.floor(hash(i,j,3)*2),j*4+1+Math.floor(hash(i,j,4)*2)];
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
  function district(i,j,halo=2) {
    const center=site(i,j), candidates=[];
    let polygon=[[-2,-2],[2,-2],[2,2],[-2,2]], type=baseType(i,j);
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
      if(type===3 && [2,6].includes(baseType(n.a,n.b))) type=massHousing;
      return {p,q,neighbor:[n.a,n.b],owner:i<n.a || (i===n.a && j<n.b)};
    });
    return {i,j,center,polygon,edges,type,name:names[type],density:density(...center),angle:Math.PI*hash(i,j,8)};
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
  const streetPitch=c=>pitch[c.type]*(1.18-.46*c.density);
  function gridProjection(cell) {
    const amplitude=bend[cell.type],phase=hash(cell.i,cell.j,9)*Math.PI*2;
    const cs=Math.cos(cell.angle),sn=Math.sin(cell.angle);
    return (u,v)=>{
      // Both street families use the same smooth warp, preserving their junctions.
      u+=2*amplitude*(noise(cell.center[0],v*2+phase,10)-.5);
      v+=2*amplitude*(noise(u*2+phase,cell.center[1],11)-.5);
      return [u*cs-v*sn,u*sn+v*cs];
    };
  }
  function streets(cell) {
    const {i,j,type,edges}=cell, spacing=streetPitch(cell),amplitude=bend[type];
    if(type===6) return ridgeStreets(cell,spacing);
    const position=gridProjection(cell), roads=[];
    const radius=Math.ceil((Math.max(...cell.polygon.map(p=>Math.hypot(...p)))+2*amplitude)/spacing)+1;
    for(let axis=0;axis<2;axis++) for(let k=-radius;k<=radius;k++){
      const kind=k%4===0?'collector':(axis===1 && (k%2!==0))?'alley':'local';
      // A service lane crosses one block, with both mouths on actual streets.
      for(let m=-radius;m<radius;m++){
        if(kind==='alley' && ((m+k)%3!==0 || type===5 && m%2!==0)) continue;
        const line=[];
        for(let step=0;step<=4;step++){
          const t=(m+step/4)*spacing, fixed=k*spacing;
          line.push(axis===0?position(fixed,t):position(t,fixed));
        }
        for(let h=1;h<line.length;h++){
          const s=clip(line[h-1],line[h],edges);
          if(s) roads.push({kind,a:s[0],b:s[1]});
        }
      }
    }
    return roads;
  }
  function ridgeStreets(cell,spacing) {
    // Put the foot of the ridge on an arterial long enough for two crescent junctions.
    const length=e=>Math.hypot(e.q[0]-e.p[0],e.q[1]-e.p[1]);
    const longest=Math.max(...cell.edges.map(length));
    const choices=cell.edges.filter(e=>length(e)>.8*longest);
    const edge=choices[Math.floor(hash(cell.i,cell.j,8)*choices.length)];
    const origin=mix(edge.p,edge.q,.5),dx=(edge.q[0]-edge.p[0])/length(edge),dy=(edge.q[1]-edge.p[1])/length(edge);
    const pitch=Math.min(spacing,length(edge)*.22);
    const limit=Math.max(...cell.polygon.map(p=>Math.hypot(p[0]-origin[0],p[1]-origin[1])))*1.4;
    const roads=[];
    function point(r,theta) {
      const along=r*Math.cos(theta),up=.76*r*Math.sin(theta);
      return [origin[0]+dx*along-dy*up,origin[1]+dy*along+dx*up];
    }
    function add(kind,a,b) {
      const line=clip(a,b,cell.edges);
      if(line) roads.push({kind,a:line[0],b:line[1]});
    }
    // Smaller crescents return to the same avenue; outer streets meet adjoining arterials.
    const divisions=32;
    for(let ring=1;ring*pitch<=limit+pitch;ring++){
      for(let k=0;k<divisions;k++){
        const t=k*Math.PI/divisions, t2=(k+1)*Math.PI/divisions;
        const r=ring*pitch;
        add(ring%3===2?'collector':'local',point(r,t),point(r,t2));
        const stride=ring<3?8:ring<6?4:2;
        if(k>0 && k%stride===0) add(k===16?'collector':k%4===0?'local':'alley',point(r-pitch,t),point(r,t));
      }
    }
    return roads;
  }
  function groundChunk(x,y,readCell=district) {
    const corners=[[0,0],[1,0],[1,1],[0,1]], result=[];
    const sides=corners.map((p,k)=>({p,q:corners[(k+1)%4]}));
    // For this jitter bound any point inside a square has its closest site in its 3x3 neighborhood.
    for(let i=x-1;i<=x+1;i++) for(let j=y-1;j<=y+1;j++) {
      const cell=readCell(i,j), ox=cell.center[0]-x,oy=cell.center[1]-y;
      const outside=cell.polygon.every(p=>p[0]+ox<0)||cell.polygon.every(p=>p[0]+ox>1)
        ||cell.polygon.every(p=>p[1]+oy<0)||cell.polygon.every(p=>p[1]+oy>1);
      if(outside) continue;
      function store(kind,p,q) {
        const line=clip([p[0]+ox,p[1]+oy],[q[0]+ox,q[1]+oy],sides);
        if(line)result.push({kind,a:line[0],b:line[1]});
      }
      cell.streets??=streets(cell);
      for(const r of cell.streets)store(r.kind,r.a,r.b);
      for(const e of cell.edges)if(e.owner)store('arterial',e.p,e.q);
    }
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
    const cell=district(...core(i,j)), project=gridProjection(cell),spacing=streetPitch(cell);
    return [-1,1].map(side=>{
      const t=side<0?.76:.24;
      const [a,b,c,d]=expressway(i-(side<0 && axis===0?1:0),j-(side<0 && axis===1?1:0),axis);
      const v=mix(mix(a,b,t),mix(b,c,t),t),w=mix(mix(b,c,t),mix(c,d,t),t);
      const start=mix(v,w,t);
      const ground=n=>{const p=axis===0?project(n,0):project(0,n);return [cell.center[0]+p[0],cell.center[1]+p[1]];};
      // Land on a collector junction. In a narrow cell, use the central collector crossing.
      const g=ground(side*spacing);
      const rel=[g[0]-cell.center[0],g[1]-cell.center[1]];
      const n=clip(rel,rel,cell.edges)?side*spacing:0;
      const end=ground(n),next=ground(n+.001),dx=next[0]-end[0],dy=next[1]-end[1];
      const h=.27*Math.hypot(end[0]-start[0],end[1]-start[1]);
      const sign=(start[0]-end[0])*dx+(start[1]-end[1])*dy>=0?1:-1;
      const handle=h/Math.hypot(dx,dy)*sign;
      const run=side*h/Math.hypot(w[0]-v[0],w[1]-v[1]);
      return [start,[start[0]-(w[0]-v[0])*run,start[1]-(w[1]-v[1])*run],
        [end[0]+dx*handle,end[1]+dy*handle],end];
    });
  }
  return {district,streets,groundChunk,expressway,ramps,site,density};
}
