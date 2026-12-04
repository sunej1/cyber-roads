import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {generateBuildingSpec} from '../src/massing/styles.js';
import {buildBuildingGeometry} from '../src/massing/geometry.js';
import {buildSlabBridges} from '../src/massing/bridges.js';
import {massingRoof} from '../src/massing/collision.js';
import {TRIANGLE_BUDGET,validateSpec} from '../src/massing/core.js';

const points=[[-24,-11],[24,-11],[24,11],[-24,11]];
const lots=Array.from({length:11},(_,district)=>({id:'fixed/'+district,district,points,density:.82,frontage:points.slice(0,2),waterDirection:[0,-1]}));
const digest=spec=>createHash('sha256').update(JSON.stringify(spec)).digest('hex');
test('every district has an order-independent spec hash and supported, contained near and far geometry',()=>{
  const hashes=lots.map(lot=>digest(generateBuildingSpec(72,lot)));
  for(const lot of [...lots].reverse()){
    const spec=generateBuildingSpec(72,lot);
    assert.equal(digest(spec),hashes[lot.district]);
    assert.deepEqual(validateSpec(lot,spec),[]);
    for(const far of [false,true]){
      const g=buildBuildingGeometry(spec,far);
      assert.ok(g.index.count/3<=TRIANGLE_BUDGET);
      if(!far)assert.equal(g.index.count/3,spec.triangles);
      g.dispose();
    }
  }
});

test('slab bridge meets both supporting facades at a fixed floor and clears reservations',()=>{
  const slabs=[0,1,2].map(i=>{
    const lot={...lots[4],id:'slab/'+i};
    return {row:'row',lot,center:[0,i*36],spec:generateBuildingSpec(72,lot)};
  });
  const links=buildSlabBridges(slabs,[],640);
  assert.equal(links.length,1);
  assert.deepEqual(buildSlabBridges([...slabs].reverse(),[],640),links);
  const link=links[0],span=link.spec.volumes[0];
  assert.equal(span.y0,40);
  const deck=span.footprint.map(p=>p.map((n,k)=>n+link.center[k]));
  for(const [side,ends] of [[0,[0,3]],[1,[1,2]]]){
    const support=slabs.find(s=>s.lot.id===link.supports[side]);
    assert.ok(support.spec.volumes[0].y1>=span.y1);
    const ring=support.spec.volumes[0].footprint;
    for(const index of ends){
      const [x,z]=deck[index].map((n,k)=>n-support.center[k]);
      assert.ok(ring.some(([a,b],i)=>{
        const [c,d]=ring[(i+1)%ring.length];
        return Math.abs((x-a)*(d-b)-(z-b)*(c-a))<1e-6 && (x-a)*(x-c)+(z-b)*(z-d)<1e-7;
      }));
    }
  }
  const [u,v]=link.center.map(n=>n/640),w=.003;
  const zone={points:[[u-w,v-w],[u+w,v-w],[u+w,v+w],[u-w,v+w]],minX:u-w,maxX:u+w,minY:v-w,maxY:v+w};
  assert.equal(buildSlabBridges(slabs,[zone],640).length,0);
  const [x,z]=link.center;
  const blocks=[{x0:x-40,x1:x+40,z0:z-40,z1:z+40,h:span.y1,volumes:[{ring:deck,y0:span.y0,y1:span.y1}]}];
  assert.equal(massingRoof(blocks,x,z,20),0);
  assert.equal(massingRoof(blocks,x,z,41),span.y1);
});
