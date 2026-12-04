import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ClipperLib from 'clipper-lib';

const layout=runInNewContext(['arterial-wedges','district-layouts'].map(name=>
  readFileSync(new URL('../design/'+name+'.js',import.meta.url),'utf8')).join('\n')+';districtLayout',{ClipperLib});
test('both blocks reclaim the footprint of a canceled approach up to the next street',()=>{
  const half=.55,polygon=[[-half,-half],[half,-half],[half,half],[-half,half]];
  const edges=polygon.map((p,i)=>({p,q:polygon[(i+1)%polygon.length]}));
  const cell={polygon,edges,center:[0,0],type:0,angle:0,i:0,j:0};
  function make(removed){
    const clip=(p,q)=>[p,q].map(a=>a.map(n=>Math.max(-half,Math.min(half,n))));
    return layout(cell,(u,v)=>[u,v],()=>.5,clip,false,removed);
  }
  const before=make();
  const approach=before.roads.find(r=>r.a[0]===.5 && r.a[1]===.125 && r.b[0]===half);
  assert.ok(approach);
  const after=make(new Set([approach.gridId]));
  const covers=(plots,x,y)=>plots.some(({points})=>points.every((p,i)=>{
    const q=points[(i+1)%points.length];return (q[0]-p[0])*(y-p[1])-(q[1]-p[1])*(x-p[0])>=-1e-9;
  }));
  for(const y of [.124,.126]){
    assert.equal(covers(before.plots,.52,y),false);
    assert.ok(covers(after.plots,.52,y));
    assert.equal(covers(after.plots,.5,y),false);  // The crossing street remains open.
    assert.equal(covers(after.plots,half-.005,y),false); // The arterial remains open.
    assert.equal(covers(after.plots,.47,y),false); // The retained continuation keeps its setback.
  }
});
