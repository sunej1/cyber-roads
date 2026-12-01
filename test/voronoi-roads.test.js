import assert from 'node:assert/strict';
import ClipperLib from 'clipper-lib';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// The review drawing loads the same classic script directly from disk.
const scripts=['waterways','district-layouts','arterial-boundaries','frontage','voronoi-roads'].map(name=>readFileSync(new URL('../design/'+name+'.js',import.meta.url),'utf8'));
const factory=runInNewContext(scripts.join('\n')+';meridianRoadPlan',{ClipperLib});
const near=(a,b)=>Math.abs(a-b)<1e-7;
function seam(roads,axis,side){
  return [...new Set(roads.flatMap(({kind,a,b})=>[a,b].filter(p=>near(p[axis],side))
    .map(p=>kind+':'+p[1-axis].toFixed(7))))].sort();
}
test('independently generated square chunks agree across signed-coordinate seams',()=>{
  for(const [seed,i,j] of [[72,0,0],[512,-14,5],[991,37,-41]]){
    const plan=factory(seed), a=plan.groundChunk(i,j);
    for(const axis of [0,1]){
      const b=factory(seed).groundChunk(i+(axis===0?1:0),j+(axis===1?1:0));
      const exits=seam(a,axis,1);
      // A shared edge may fall entirely inside a harbor.
      assert.deepEqual(exits,seam(b,axis,0));
    }
    assert.deepEqual(plan.groundChunk(i,j),a);
  }
});
test('each Voronoi edge has one arterial owner and a compatible neighbor',()=>{
  for(const seed of [3,72,201]){
    const plan=factory(seed);
    for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
      const c=plan.district(i,j);
      const reference=plan.district(i,j,4);
      assert.equal(c.polygon.length,reference.polygon.length);
      for(const [x,y] of c.polygon)assert.ok(reference.polygon.some(([a,b])=>near(a,x) && near(b,y)));
      for(const e of c.edges){
        const n=plan.district(...e.neighbor);
        const back=n.edges.find(k=>k.neighbor[0]===i && k.neighbor[1]===j);
        assert.ok(back);
        assert.notEqual(e.owner,back.owner);
        for(const d of [0,1])assert.ok(near(e.q[d]+c.center[d],back.p[d]+n.center[d]));
        assert.ok(!(c.type===3 && [2,6].includes(n.type)));
      }
    }
  }
});
test('expressway spans preserve position and direction through regional centers',()=>{
  const p=factory(72);
  for(const axis of [0,1])for(let i=-3;i<=3;i++){
    const a=p.expressway(i,-1,axis), b=p.expressway(i+(axis===0?1:0),-1+(axis===1?1:0),axis);
    assert.deepEqual(a[3],b[0]);
    for(const d of [0,1])assert.ok(near(a[3][d]-a[2][d],b[1][d]-b[0][d]));
  }
});
test('each access ramp joins its elevated route to a ground collector',()=>{
  const plan=factory(29);
  for(const axis of [0,1])for(const i of [-2,0,3]){
    const curves=plan.ramps(i,-1,axis);
    curves.forEach((curve,index)=>{
      const ahead=index===1;
      const span=plan.expressway(i-(!ahead && axis===0?1:0),-1-(!ahead && axis===1?1:0),axis);
      const t=ahead?.24:.76;
      for(const d of [0,1]){
        const v=span.map(p=>p[d]);
        const start=(1-t)**3*v[0]+3*(1-t)**2*t*v[1]+3*(1-t)*t*t*v[2]+t**3*v[3];
        assert.ok(near(curve[0][d],start));
      }
      const [x,y]=curve[3], cx=Math.floor(x),cy=Math.floor(y);
      const roads=plan.groundChunk(cx,cy);
      assert.ok(roads.some(s=>['collector','spine','boulevard'].includes(s.kind) && [s.a,s.b].some(p=>near(p[0]+cx,x)&&near(p[1]+cy,y))));
    });
  }
});
test('only bridge decks occupy water; quay and promenade follow the banks',()=>{
  const plan=factory(72), kinds=new Set();
  for(let x=-1;x<=2;x++)for(let y=-3;y<=2;y++){
    for(const road of plan.groundChunk(x,y)){
      kinds.add(road.kind);
      for(const t of [.1,.5,.9]){
        const p=[x+road.a[0]*(1-t)+road.b[0]*t,y+road.a[1]*(1-t)+road.b[1]*t];
        if(road.kind!=='bridge')assert.equal(plan.water.wet(...p),null,road.kind+' at '+p);
        if(road.kind==='quay')assert.ok(Math.abs(plan.water.bankInfo(...p).distance-.028)<.002);
        if(road.kind==='promenade' && Math.abs(plan.water.bankInfo(...p).distance-.028)>=.002){
          const canals=plan.water.region(p[0]-.03,p[1]-.03,p[0]+.03,p[1]+.03).canals;
          assert.ok(canals.some(c=>c.banks.some(({a,b})=>{
            const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));
            return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)<1e-7;
          })));
        }
      }
    }
  }
  for(const kind of ['quay','promenade','bridge'])assert.ok(kinds.has(kind));
  const region=plan.water.region(-2,-7,4,7);
  const widths=region.water.filter(z=>z.kind==='river').map(z=>z.points[1][0]-z.points[0][0]);
  assert.ok(Math.max(...widths)*640>800 && Math.min(...widths)*640>500);
  for(const z of region.water.filter(z=>z.kind==='canal')){
    const width=(z.points[3][1]-z.points[0][1])*640;
    assert.ok(width>4 && width<9);
  }
  assert.ok(region.bridges.length>5);
  for(const {a,b} of region.bridges){
    assert.equal(plan.water.wet(...a),null);assert.equal(plan.water.wet(...b),null);
    assert.equal(plan.water.wet((a[0]+b[0])/2,(a[1]+b[1])/2),'river');
  }
});
test('all district layouts supply the requested streets and parcel reservations on dry land',()=>{
  const plan=factory(72), kinds=new Map();
  for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
    const c=plan.district(i,j);
    if(!c.focus)continue;
    const {roads,plots}=plan.layout(c);
    const set=kinds.get(c.type)??new Set();kinds.set(c.type,set);
    roads.forEach(r=>set.add(r.kind));
    if(c.type===3)assert.ok(roads.every(r=>r.kind==='local'||r.kind==='alley'));
    if(c.type===4)assert.ok(roads.every(r=>r.kind==='collector'));
    const [x,y]=c.center,r=Math.max(...c.polygon.map(p=>Math.hypot(...p)));
    const land=plan.water.dryPlots(plots,c.center,plan.reserves(c,plan.water.region(x-r,y-r,x+r,y+r)));
    for(const plot of land){
      const center=plot.points.reduce((a,p)=>[a[0]+p[0]/plot.points.length,a[1]+p[1]/plot.points.length],[0,0]);
      assert.equal(plan.water.wet(...center),null);
      set.add(plot.kind);
    }
  }
  const required=[['alley','boulevard','lot'],['spine','alley','lot'],['plaza','lot'],['alley','lot'],
    ['collector','slab'],['lot'],['park','plaza','lot'],['boulevard','plaza','lot'],['passage','hub','lot'],['lot'],['lot']];
  required.forEach((list,type)=>list.forEach(kind=>assert.ok(kinds.get(type)?.has(kind),type+' lacks '+kind)));
});
test('wide rivers continue through streaming boundaries; lateral canals open into a river and finish on land',()=>{
  for(const seed of [3,29,72,201]){
    const w=factory(seed).water;
    for(const offset of [-40,0,50]){
      const survey=w.region(-6,offset-2,7,offset+2);
      for(const z of survey.water.filter(z=>z.kind==='river')){
        const [a,b,c,d]=z.points;
        assert.ok((b[0]-a[0])*640>500);
        const next=w.region(c[0]-.01,c[1],c[0]+.01,c[1]+.125);
        assert.ok(next.water.some(s=>s.kind==='river' && s.points[0][0]===d[0] && s.points[0][1]===d[1] && s.points[1][0]===c[0]));
      }
      assert.ok(survey.canals.length>0);
      for(const canal of survey.canals){
        const [x,y]=canal.mouth,[u,v]=canal.tip,sign=Math.sign(u-x);
        assert.equal(w.wet(x-sign*.02,y-sign*.02*canal.slope),'river');
        for(const t of [.01,.25,.5,.75,.99])assert.equal(w.wet(x+(u-x)*t,y+(v-y)*t),'canal');
        assert.equal(w.wet(u+sign*.025,v+sign*.025*canal.slope),null);
        const endPatch=w.region(u-.01,v-.01,u+.01,v+.01);
        assert.ok(endPatch.canals.some(c=>c.mouth[0]===x && c.tip[0]===u));
      }
    }
  }
});
test('specialist districts require the right bank and other districts can retain either waterfront',()=>{
  const plan=factory(72),seen=new Set();
  for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++){
    const c=plan.district(i,j),[x,y]=c.center;
    if(!c.focus)continue;
    const local=p=>[p[0]-x,p[1]-y];
    const inside=p=>c.edges.every(({p:a,q:b})=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>=-1e-8);
    const patch=plan.water.region(x-1.2,y-1.2,x+1.2,y+1.2);
    for(const [kind,lines] of [['river',patch.quays],['canal',patch.canalBanks]]){
      const contact=lines.some(l=>[0,.25,.5,.75,1].some(t=>inside(local(l.shoreA.map((n,k)=>n+(l.shoreB[k]-n)*t)))));
      if(contact)seen.add((c.type<9?'ordinary':String(c.type))+'-'+kind);
    }
    if(c.type===9)assert.equal(c.frontageKind,'river');
    if(c.type===10){
      seen.add('commercial-selected-'+c.frontageKind);
      assert.equal(plan.water.wet(...c.focus),null);
    }
  }
  for(const k of ['9-river','ordinary-river','ordinary-canal','commercial-selected-canal','commercial-selected-river'])assert.ok(seen.has(k),k);
});

test('the study dogleg becomes one four-way junction and its original layout is recoverable',()=>{
  const original=factory(72,false),smooth=factory(72);
  const c=original.district(-2,-1),edge=c.edges.find(e=>e.neighbor[0]===-1 && e.neighbor[1]===0);
  const [a,b]=[edge.p,edge.q].map(p=>p.map((v,k)=>v+c.center[k]));
  const mid=a.map((v,k)=>(v+b[k])/2);
  function degree(plan,p){
    const x=Math.floor(p[0]),y=Math.floor(p[1]);
    return plan.groundChunk(x,y).filter(s=>s.kind==='arterial' &&
      [s.a,s.b].some(v=>near(x+v[0],p[0]) && near(y+v[1],p[1]))).length;
  }
  assert.equal(degree(original,a),3);
  assert.equal(degree(original,b),3);
  assert.equal(degree(original,mid),0);
  assert.equal(degree(smooth,mid),4);
});

test('with frontage off, rounded boundaries reconnect the original streets and protect parcels',()=>{
  const plan=factory(72,true,false);
  const key=p=>p.map(v=>v.toFixed(7)).join(',');
  const counts=new Map();
  let contacts=0;
  for(let i=-3;i<=0;i++)for(let j=-2;j<=1;j++){
    const cell=plan.district(i,j),{shape,center}=cell,layout=plan.layout(cell);
    const originalCorner=p=>cell.polygon.some(q=>near(p[0],q[0]) && near(p[1],q[1]));
    for(const {p,q,owner} of shape.segments){
      const world=v=>key(v.map((n,k)=>n+center[k]));
      const id=[world(p),world(q)].sort().join('/');
      const owners=counts.get(id)??[];
      owners.push(owner);counts.set(id,owners);
      const dx=q[0]-p[0],dy=q[1]-p[1],length=Math.hypot(dx,dy);
      const gap=v=>{
        const t=Math.max(0,Math.min(1,((v[0]-p[0])*dx+(v[1]-p[1])*dy)/(length*length)));
        return Math.hypot(v[0]-p[0]-t*dx,v[1]-p[1]-t*dy);
      };
      if(length<.035 && !originalCorner(p) && !originalCorner(q))
        contacts+=layout.roads.filter(r=>gap(r.a)<1e-8 || gap(r.b)<1e-8).length;
      assert.ok(layout.plots.every(plot=>plot.points.every(v=>gap(v)>=.021/2-1e-8)));
    }
  }
  for(const owners of counts.values())if(owners.length>1)assert.deepEqual([...owners].sort(),[false,true]);
  const middle=plan.district(-2,-1);
  for(const {p,q} of middle.shape.segments){
    const id=[p,q].map(v=>key(v.map((n,k)=>n+middle.center[k]))).sort().join('/');
    assert.equal(counts.get(id).length,2);
  }
  assert.ok(contacts>0);
});

test('frontage keeps shallow and crowded grid ends away and repurposes narrow edge blocks',()=>{
  const makeFrontage=runInNewContext(scripts[3]+';districtFrontage',{ClipperLib});
  const ring=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const cell={center:[0,0],type:2,shape:{ring,borders:ring.map((a,i)=>({points:[a,ring[(i+1)%4]]}))}};
  const y=1-(.021/2+50/640);
  const grid=[
    {gridId:2,a:[.36,.66],b:[.36,1]},
    {gridId:1,a:[.30,.66],b:[.30,1]},
    {gridId:3,a:[-.85,.69],b:[-.25,1]},
    {gridId:4,a:[-.30,.66],b:[-.30,1]},
  ].map(r=>({...r,kind:'local',width:.01}));
  const make=()=>makeFrontage(cell,factory(72).water,()=>[]);
  for(const order of [grid,[...grid].reverse()]){
    const plan=make(),layout={roads:order,plots:[]};
    plan.join(layout);
    assert.equal(layout.roads.filter(r=>r.frontage==='access').length,4);
    const street=id=>layout.roads.find(r=>r.gridId===id);
    for(const id of [1,4])assert.ok(near(street(id).b[1],y));
    for(const id of [2,3])assert.ok(street(id).b[1]<=y-18/640+1e-6);
    const block=bottom=>plan.blocks([[-.4,bottom],[.4,bottom],[.4,1],[-.4,1]]);
    assert.equal(block(y-.025)[0].open,true);
    assert.equal(block(y-.12)[0].open,false);
    assert.ok(plan.plots().some(p=>p.kind==='lot'));
  }
});

test('each central rail corridor crosses the bridge-led expressway with dry ramps and tower setbacks',()=>{
  const makeTransit=runInNewContext(readFileSync(new URL('../design/elevated-study.js',import.meta.url),'utf8')+';meridianTransitStudy');
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function gap(p,a,b){
    const dx=b[0]-a[0],dy=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));
    return distance(p,[a[0]+t*dx,a[1]+t*dy]);
  }
  for(const smoothing of [false,true]){
    const plan=factory(72,smoothing);
    const network=makeTransit(plan),{rails,stations,highways:[highway],bridge,ramps}=network.section(0,0);
    const {crossings:allCrossings,pylons,reservations}=network.region(-6,-6,8,6);
    const crossings=allCrossings.filter(c=>c.highway===highway.id && c.p[0]>bridge.b[0]);
    const water=plan.water.region(-8,-9,11,9),rivers=water.water.filter(z=>z.kind==='river');
    assert.equal(rails.length,2);
    assert.equal(crossings.length,2);
    assert.equal(ramps.length,4);
    assert.ok(water.bridges.some(b=>distance(b.a,bridge.a)<1e-8 && distance(b.b,bridge.b)<1e-8));
    const span=highway.points.findIndex(p=>distance(p,bridge.a)<1e-8);
    assert.ok(span>0 && distance(highway.points[span+1],bridge.b)<1e-8);
    for(const [index,line] of [...rails,highway].entries()){
      line.points.slice(1).forEach((b,i)=>{
        if(line===highway && i===span)return;
        const a=line.points[i],length=distance(a,b);
        let dry=0;
        plan.water.drySegments(a,b,rivers,false,(u,v)=>dry+=distance(u,v));
        assert.ok(near(dry,length),'unexpected river crossing');
        if(index<2 && i>0){
          const p=line.points[i-1],det=Math.abs((a[0]-p[0])*(b[1]-p[1])-(a[1]-p[1])*(b[0]-p[0]));
          if(det>1e-12)assert.ok(distance(p,a)*length*distance(p,b)/(2*det)>=.3-1e-7,'tight rail curve');
        }
      });
      if(index<2)assert.equal(crossings.filter(c=>line.points.slice(1).some((b,i)=>gap(c.p,line.points[i],b)<1e-7)).length,1);
    }
    for(const {p,clearance} of crossings){
      assert.equal(clearance,15);
      const cuts=reservations(p[0],p[1],p[0],p[1]);
      const d=.0001,plot={kind:'lot',points:[[-d,-d],[d,-d],[d,d],[-d,d]]};
      assert.equal(plan.water.dryPlots([plot],p,cuts).length,0);
    }
    assert.ok(stations.length>4 && pylons.length>50);
    for(const p of stations.concat(pylons))assert.equal(plan.water.wet(...p),null);
    for(const p of pylons)for(const l of [highway,...ramps])
      assert.ok(l.points.slice(1).every((b,i)=>gap(p,l.points[i],b)>(l.width/2+3)/640));
    for(const [i,r] of ramps.entries()){
      assert.ok(distance(r.points[0],highway.points[i<2?0:highway.points.length-1])<1e-8);
      assert.ok((r.height-r.endHeight)/(640*r.length)<.07);
      const p=r.points.at(-1),x=Math.floor(p[0]),y=Math.floor(p[1]),local=[p[0]-x,p[1]-y];
      assert.ok(plan.groundChunk(x,y).some(s=>s.kind==='arterial' && gap(local,s.a,s.b)<1e-7),'ramp foot misses ground street');
    }
  }
});

test('distant river strips have continuous rail in either load order and independently discoverable expressways',()=>{
  const makeTransit=runInNewContext(readFileSync(new URL('../design/elevated-study.js',import.meta.url),'utf8')+';meridianTransitStudy');
  for(const [strip,row] of [[-18,-11],[145,87]]){
    const plan=factory(72),network=makeTransit(plan),cold=makeTransit(factory(72));
    const y=row*12,sections=[row-1,row,row+1].map(r=>network.section(strip,r));
    const roads=sections.flatMap(s=>s.highways);
    assert.ok(roads.length>=1);
    assert.equal(new Set(roads.map(h=>h.id)).size,roads.length);
    for(const road of roads){
      const p=road.points[Math.floor(road.points.length/2)];
      const view=cold.region(p[0]-.01,p[1]-.01,p[0]+.01,p[1]+.01);
      assert.deepEqual(view.highways.find(h=>h.id===road.id)?.points,road.points);
      assert.ok(view.reservations(...p,...p).length>0);
    }
    for(let index=0;index<2;index++){
      for(let k=1;k<sections.length;k++){
        const before=sections[k-1].rails[index].points,after=sections[k].rails[index].points;
        assert.deepEqual(before.at(-1),after[0]);
        assert.ok(near(before.at(-2)[0],after[1][0]) && near(after[0][0],after[1][0]));
        assert.ok(before.at(-2)[1]<after[0][1] && after[1][1]>after[0][1]);
      }
      const line=sections[1].rails[index];
      for(const [x,y] of line.points){
        const [a,b]=plan.water.stripBanks(strip,y),middle=(a+b)/2;
        assert.ok(index===0?x>a && x<middle:x>middle && x<b);
      }
      assert.deepEqual(cold.section(strip,row).rails[index].points,line.points);
    }
    const adjacent=network.section(strip+1,row);
    assert.ok(adjacent.rails[0].points[0][0]>sections[1].rails[1].points[0][0]);
    const p=sections[1].rails[0].points[0];
    assert.equal(p[1],y-6);
    const seam=cold.region(p[0]-.05,p[1]-.05,p[0]+.05,p[1]+.05);
    assert.ok([sections[0],sections[1]].every(s=>seam.rails.some(l=>l.id===s.rails[0].id)));
  }
});
