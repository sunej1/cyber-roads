// Survey sections run inland to quay, from the harbor mouth to the head of the tide.
const banks = [
  [[-1030,1290,-218,1110],[-1180,770,-75,690],[-1005,218,-136,240],
    [-1140,-292,-80,-215],[-980,-736,15,-675],[-745,-1240,-80,-1155]],
  [[965,1095,225,1010],[1135,645,178,690],[1045,300,138,360],[1120,-30,106,24],
    [1195,-364,156,-305],[995,-825,154,-750],[835,-1250,86,-1155]],
];

const profiles = [
  // name, design language, public destination, color, local street intervals, setback in metres
  ['Docklands','Maritime industrial','Pilot Steps','#d79761',[.22,.64],[.30,.75],8],
  ['Industrial district','Industrial utilitarian','Shift Exchange','#bd8a64',[.26],[.26,.72],10],
  ['Mass housing district','Brutalism','Assembly Green','#adb68e',[.21,.67],[.25,.75],11],
  ['Japantown','Japanese futurism','Lantern Court','#e994ae',[.17,.32,.59,.71],[.16,.34,.66,.84],3],
  ['Upper-class residential district','Organic futurism','Tide Gardens','#89c790',[.24,.65],[.28,.76],16],
  ['Slums','Improvised','Repair Common','#c39673',[.13,.25,.36,.57,.68,.75],[.14,.29,.39,.64,.82],2],
  ['Chinatown','Chinese urban maximalism','Jade Market','#e78369',[.16,.28,.37,.57,.69],[.16,.32,.67,.84],3],
  ['Technology bazaar','High-tech','Exchange Court','#7ecac3',[.19,.33,.60,.71],[.21,.36,.69,.84],4],
  ['Entertainment district','Commercial maximalism','Festival Terrace','#ca99cf',[.21,.34,.61,.72],[.23,.37,.68,.82],5],
  ['Corporate district','Neo-futurism','Forum Square','#8ebcdb',[.23,.63],[.27,.75],12],
  ['Riverfront Commercial','Riverfront commerce','Ferry Exchange','#e7bd76',[.19,.34,.60,.72,.905],[.22,.37,.67,.82],4],
];

export const districts = profiles.map(([name,style,place,color,localU,localV,setback],i) => ({
  name, style, place, color, setback, bank: i<5?0:1, row: [0,1,2,3,4,0,1,3,4,5,2][i],
  us: [.04,...localU,.46,.82,...(i===10?[.98]:[])].sort((a,b)=>a-b),
  vs: [0,...localV,.5,1].sort((a,b)=>a-b),
}));

const mix = (a,b,t) => a+(b-a)*t;
export function point(d,u,v) {
  const [a,b] = banks[d.bank].slice(d.row,d.row+2);
  const bend = (u<=.04?0:1)*Math.sin(Math.PI*v) * Math.sin(Math.PI*u) * Math.min(1,Math.max(0,(.82-u)/.12));
  const weave = [11,7,6,22,40,24,15,12,16,7,12][districts.indexOf(d)];
  return [
    mix(mix(a[0],a[2],u),mix(b[0],b[2],u),v) + bend*weave*Math.sin(u*9+d.row),
    mix(mix(a[1],a[3],u),mix(b[1],b[3],u),v) + bend*weave*Math.sin(v*8+u*4),
  ].map(n=>Math.round(n*1000)/1000);
}

export function contains(polygon,[x,z]) {
  let inside=false;
  for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const [ax,az]=polygon[i], [bx,bz]=polygon[j];
    if ((az>z)!==(bz>z) && x<(bx-ax)*(z-az)/(bz-az)+ax) inside=!inside;
  }
  return inside;
}
export const districtAt = (x,z) => districts.find(d=>contains(d.outline,[x,z]));
export const ways = [];
export const parcels = [];
export const crossings = [];
export const berths = [];
export const stops = [];
export const dimensions = {
  arterial:16,collector:11,local:7,alley:3.4,expressway:15,ramp:6,walk:5,
  skybridge:4,skytrain:5.6,freight:3,pier:14,stairs:4,
};
const ground=.5;
function connect(kind,a,b,ay=ground,by=ay) {
  const way={kind,a,b,ay,by,width:dimensions[kind]};
  ways.push(way);
  return way;
}
const unique = ns => [...new Set(ns)].sort((a,b)=>a-b);
const center = pts => pts.reduce(([x,z],p)=>[x+p[0]/pts.length,z+p[1]/pts.length],[0,0]);
const midway = (a,b,t=.5)=>[mix(a[0],b[0],t),mix(a[1],b[1],t)];

for (const [i,d] of districts.entries()) {
  const pt=(u,v)=>point(d,u,v);
  d.outline=[pt(0,0),pt(1,0),pt(1,1),pt(0,1)];
  const last=d.row===banks[d.bank].length-2;
  const interchange=[0,2,4].includes(d.row);
  const slipStops=interchange ? unique([...d.vs,.15,.85]) : d.vs;
  const neighborAt=row=>districts.find(n=>n.bank===d.bank && n.row===row);
  const irregular=i===4||i===5;
  // The Slums' lanes fork and dogleg at successive terraces. Garden lanes form two
  // long crescents which return to the boulevard; their outer arcs leave a park verge.
  const node=(u,v)=>{
    if(!irregular || u===.04 || u===.46 || u===.82 || v===0 || v===1) return pt(u,v);
    if(i===4) return pt(u+(u<.46?.14:-.115)*Math.sin(v*Math.PI)**2,v);
    const row=d.vs.indexOf(v),col=d.us.indexOf(u);
    return pt(u+.022*Math.sin(row*2+col*3),v+.051*Math.sin(col*2.5+row));
  };
  // Both sides of a district boundary use the same junctions, including T-junctions.
  for (const v of d.vs) {
    if (v===1 && !last) continue;
    const neighbor=v===0 && d.row>0 ? neighborAt(d.row-1) : null;
    const us=unique([...d.us,...(neighbor?.us??[])]);
    const kind=v===.5?'arterial':v===0||v===1?'collector':'local';
    for (let j=1;j<us.length;j++) {
      // Leave cross-street offsets at T junctions instead of four-way intersections.
      if(i===5 && v!==0 && v!==1 && v!==.5 && (j+d.vs.indexOf(v))%3===0) continue;
      if(i===4 && v!==0 && v!==1 && v!==.5 && us[j]<.46) continue;
      if(i===10 && v===.5 && us[j]>.82) continue;
      connect(i===10 && us[j]>.82?'walk':kind,node(us[j-1],v),node(us[j],v));
    }
  }
  for (let j=0;j<d.us.length;j++) {
    const u=d.us[j];
    const vs=u===.04 ? slipStops : d.vs;
    if(i===10 && u===.98) continue;
    for (let k=1;k<vs.length;k++) {
      const kind=u===.46?'arterial':u===.82||u===.04?'collector':'local';
      const a=node(u,vs[k-1]),b=node(u,vs[k]);
      if(i===4 && (u===.24 || u===.65) && (k===1 || k===vs.length-1)) {
        const outer=k===1 ? node(.46,0) : node(.46,1);
        connect('local',k===1?outer:a,k===1?b:outer);
      } else connect(kind,a,b);
    }
  }
  for (let j=1;j<d.us.length;j++) for (let k=1;k<d.vs.length;k++) {
    const u0=d.us[j-1],u1=d.us[j],v0=d.vs[k-1],v1=d.vs[k];
    const corners=[node(u0,v0),node(u1,v0),node(u1,v1),node(u0,v1)];
    if(i===4 && (v0===0||v1===1) && (u0===.24||u1===.24||u0===.65||u1===.65)) continue;
    if(i===5 && v0!==0 && v0!==.5 && (j+k-1)%3===0) {
      // A diagonal foot lane forks off the surviving T-junction and follows the
      // terrace corner. Reserve its triangular junction garden from development.
      connect('alley',corners[0],corners[2]);
      continue;
    }
    const plaza=v0===.5 && (u1===.82 || u1===.46);
    const publicName=plaza ? (u1===.82 ? d.place : ['Customs Walk','Union Yard','Play Court','Station Garden','Orchard Walk','Tool Market','Tea Square','Maker Steps','Ticket Square','Civic Lawn','Quay Arcade'][i]) : null;
    // A service alley bisects alternating blocks and opens on both flanking streets.
    const depth=Math.min(Math.hypot(corners[0][0]-corners[3][0],corners[0][1]-corners[3][1]),
      Math.hypot(corners[1][0]-corners[2][0],corners[1][1]-corners[2][1]));
    const bisect=!irregular && !plaza && depth>4*d.setback+38 && (j+k+i)%3===0;
    const parts=[corners];
    if (bisect) {
      const l=midway(corners[0],corners[3]),r=midway(corners[1],corners[2]);
      connect('alley',l,r);
      parts.splice(0,1,[corners[0],corners[1],r,l],[l,r,corners[2],corners[3]]);
    }
    for (const block of parts) {
      const c=center(block);
      // Offset each side perpendicular to its street, preserving coherent parallel frontages.
      const offset=block.map((p,n)=>{
        const q=block[(n+1)%4];
        const dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz);
        const toward=Math.sign((c[0]-p[0])*(-dz)+(c[1]-p[1])*dx);
        const inset=8.2+(plaza?1:d.setback);
        return {p:[p[0]-toward*dz/len*inset,p[1]+toward*dx/len*inset],dx,dz};
      });
      const outline=offset.map((b,n)=>{
        const a=offset[(n+3)%4], t=((b.p[0]-a.p[0])*b.dz-(b.p[1]-a.p[1])*b.dx)/(a.dx*b.dz-a.dz*b.dx);
        return [a.p[0]+t*a.dx,a.p[1]+t*a.dz];
      });
      // An offset can pass its opposite edge while all vertices still lie inside.
      const collapsed=outline.some((p,n)=>{
        const q=outline[(n+1)%4], edge=offset[n];
        return ((q[0]-p[0])*edge.dx+(q[1]-p[1])*edge.dz)/Math.hypot(edge.dx,edge.dz)<4;
      });
      if (collapsed || outline.some(p=>!contains(block,p)) || !contains(outline,c)) continue;
      parcels.push({district:d,outline,center:c,publicName});
    }
  }

  // The inland expressway has shared interchanges at alternating districts.
  for (const v of [0,.5]) {
    if (v===0 && d.row===0) continue;
    connect('expressway',pt(.012,v),pt(.012,v+.5),16,16);
  }
  if(interchange) {
    connect('ramp',pt(.04,.15),pt(.012,.5),ground,16);
    connect('ramp',pt(.012,.5),pt(.04,.85),16,ground);
  }
  const dock=i===0;
  const berthStations=[.20,.40,.60,.8];
  const accessV=d.vs[1];
  const shoreVs=dock?[0,.20,.40,.5,.60,.8,1]:i===10?d.vs:[0,accessV,.5,1];
  for (let k=1;k<shoreVs.length;k++) {
    connect(dock?'collector':'walk',pt(.98,shoreVs[k-1]),pt(.98,shoreVs[k]));
  }
  for (const v of (i===10?[]:last?[0,1]:[0])) connect(dock?'collector':'walk',pt(.82,v),pt(.98,v));
  if(!dock && i!==10) connect('walk',pt(.82,accessV),pt(.98,accessV));
  if (dock) {
    for (const v of berthStations) {
      const toe=pt(.98,v),tip=pt(1.13,v+.04);
      berths.push(connect('pier',toe,tip));
      connect('freight',pt(.965,v-.055),toe,.87);
      connect('freight',toe,midway(toe,tip,.94),.87);
    }
  }

  if (i===0 || i===1) {
    const vs=i===0?[...berthStations.map(v=>v-.055),1]:[0,.73];
    for(let k=1;k<vs.length;k++) connect('freight',pt(.965,vs[k-1]),pt(.965,vs[k]),.87);
  }

  d.places=parcels.filter(p=>p.district===d && p.publicName);
  d.focus=d.places.find(p=>p.publicName===d.place).center;
  for(const site of d.places) {
    const junction=site===d.places[0]?node(.46,.5):node(.82,.5);
    connect('walk',junction,site.center);
  }
  if (i===4) connect('alley',node(.04,0),node(.24,.28));
  if ([3,4,8,9].includes(i)) {
    const [garden,plaza]=d.places;
    // A through-deck links two public squares, with access from each ground surface.
    connect('skybridge',garden.center,plaza.center,8);
    for (const site of d.places) {
      const foot=midway(site.center,site.outline[0],.88);
      connect('walk',site.center,foot);
      connect('stairs',foot,site.center,ground,8);
    }
    const station=midway(plaza.center,plaza.outline[2],.69);
    stops.push({district:d,position:station});
  }
}

// Three road bridges climb from quay level; the northern belt viaduct crosses upstream.
for (const [west,east] of [[districts[1],districts[6]],[districts[2],districts[10]],[districts[3],districts[8]]]) {
  const a=point(west,1,.5),b=point(east,1,.5);
  connect('arterial',point(west,.82,.5),a,ground,8);
  crossings.push(connect('arterial',a,b,8));
  if(east===districts[10]) {
    // The bridge descends straight onto the pedestrian-priority ferry square.
    const landing=point(east,.98,.5);
    crossings.at(-1).b=landing;
    connect('stairs',landing,point(east,.98,.67),8,ground);
    connect('arterial',landing,point(east,.905,.5),8,4);
    connect('arterial',point(east,.905,.5),point(east,.82,.5),4,ground);
  } else connect('arterial',b,point(east,.82,.5),8,ground);
}
const northWest=point(districts[4],1,1),northEast=point(districts[9],1,1);
connect('expressway',point(districts[4],.012,1),northWest,16);
crossings.push(connect('expressway',northWest,northEast,16));
connect('expressway',northEast,point(districts[9],.012,1),16);
export const railStops=[stops[0],stops[1],stops[3],stops[2]];
// Cross perpendicular to the tideway between the two northern station gardens.
export const railPath=[railStops[0].position,railStops[1].position,point(districts[4],.94,.62),
  point(districts[9],.94,.62),railStops[2].position,railStops[3].position];
for (let k=1;k<railPath.length;k++) {
  const span=connect('skytrain',railPath[k-1],railPath[k],25);
  if(k===3) crossings.push(span);
}

for (const stop of railStops) {
  const index=railPath.indexOf(stop.position);
  const next=railPath[index<2?1-index:9-index];
  const [x,z]=stop.position, dx=next[0]-x,dz=next[1]-z,len=Math.hypot(dx,dz);
  const normal=[-dz/len,dx/len], plaza=stop.district.focus;
  const side=Math.sign((plaza[0]-x)*normal[0]+(plaza[1]-z)*normal[1]);
  stop.platform=[x+normal[0]*side*5.8,z+normal[1]*side*5.8];
  stop.yaw=Math.atan2(dx,dz);
  connect('stairs',plaza,stop.platform,8,26);
}

// Split roadside T-junctions at alley mouths so topology matches the paved surface.
const mouths=ways.filter(w=>w.kind==='alley').flatMap(w=>[w.a,w.b]);
for (let k=ways.length-1;k>=0;k--) {
  const w=ways[k];
  if (!['local','collector','arterial','walk'].includes(w.kind)||w.ay!==ground||w.by!==ground) continue;
  const dx=w.b[0]-w.a[0],dz=w.b[1]-w.a[1],len=Math.hypot(dx,dz);
  const cuts=mouths.map(p=>({p,t:((p[0]-w.a[0])*dx+(p[1]-w.a[1])*dz)/(len*len)}))
    .filter(({p,t})=>t>.00001 && t<.99999 && Math.abs((p[0]-w.a[0])*dz-(p[1]-w.a[1])*dx)<.003*len)
    .sort((a,b)=>a.t-b.t);
  if (!cuts.length) continue;
  const nodes=[w.a,...cuts.map(c=>c.p),w.b];
  ways.splice(k,1);
  for (let j=1;j<nodes.length;j++) if (Math.hypot(nodes[j][0]-nodes[j-1][0],nodes[j][1]-nodes[j-1][1])>.01)
    connect(w.kind,nodes[j-1],nodes[j]);
}

// Outside the street survey, the mudflats turn inland. Both river banks
// continue to the same northern watershed, with a channel between them.
export const terrain=[];
function land(points,color) { terrain.push({points,color}); }
for (let bank=0;bank<2;bank++) {
  const side=bank===0?-1:1, sections=banks[bank];
  const inland=sections.map(([x,z],i)=>[[x,0,z],[x+side*240,10+i*2,z+60],[side*6400,115,z+560]]);
  for(let k=1;k<inland.length;k++) for(let j=1;j<3;j++)
    land([inland[k-1][j-1],inland[k-1][j],inland[k][j],inland[k][j-1]],j===1?'#66725d':'#637563');
  const [x,z,sx,sz]=sections.at(-1);
  const valley=[
    [[sx,0,sz],[x,0,z],inland.at(-1)[1],inland.at(-1)[2]],
    ...[[-220,-1630,86],[-390,-2080,73],[-170,-2650,61],[190,-3400,50],
      [410,-4550,44],[230,-6200,36],[-140,-9200,30]].map(([mid,z,r],i)=>
      [[mid+side*r,0,z],[mid+side*(r+240),12+i*7,z-25],[mid+side*1160,63+i*18,z-180],[side*6400,170+i*39,z+240]]),
  ];
  for(let k=1;k<valley.length;k++) for(let j=1;j<4;j++)
    land([valley[k-1][j-1],valley[k-1][j],valley[k][j],valley[k][j-1]],j===1?'#79836a':j===2?'#697c65':'#617767');
}

export function terrainHeight(x,z) {
  for (const {points} of terrain) {
    const a=points[0];
    for(const [b,c] of [[points[1],points[2]],[points[2],points[3]]]) {
      const bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2],det=bx*cz-bz*cx;
      const u=((x-a[0])*cz-(z-a[2])*cx)/det,v=(bx*(z-a[2])-bz*(x-a[0]))/det;
      if(u>=0 && v>=0 && u+v<=1) return a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
    }
  }
  return 0;
}
