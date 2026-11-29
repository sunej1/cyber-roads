import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// The review drawing loads the same classic script directly from disk.
const scripts=['waterways','district-layouts','voronoi-roads'].map(name=>readFileSync(new URL('../design/'+name+'.js',import.meta.url),'utf8'));
const factory=runInNewContext(scripts.join('\n')+';meridianRoadPlan');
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
        if(['quay','promenade'].includes(road.kind))assert.ok(Math.abs(plan.water.bankInfo(...p).distance-.028)<.002);
      }
    }
  }
  for(const kind of ['quay','promenade','bridge'])assert.ok(kinds.has(kind));
  const region=plan.water.region(-2,-7,4,7);
  const widths=region.water.filter(z=>z.kind==='river').map(z=>z.points[1][0]-z.points[0][0]);
  assert.ok(Math.max(...widths)*640>800 && Math.min(...widths)*640<300);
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
    const land=plan.water.dryPlots(plots,c.center,plan.water.region(x-r,y-r,x+r,y+r).reserve);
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
