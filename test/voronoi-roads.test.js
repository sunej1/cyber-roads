import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// The review drawing loads the same classic script directly from disk.
const factory=runInNewContext(readFileSync(new URL('../design/voronoi-roads.js',import.meta.url),'utf8')+';meridianRoadPlan');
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
      assert.ok(exits.length>0);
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
      assert.ok(roads.some(s=>s.kind==='collector' && [s.a,s.b].some(p=>near(p[0]+cx,x)&&near(p[1]+cy,y))));
    });
  }
});
