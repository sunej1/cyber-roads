import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareLot,rectangle,transformRing,volume,finishSpec,validateSpec,lotRng } from '../src/massing/core.js';
import { buildBuildingGeometry } from '../src/massing/geometry.js';

test('an inset lot frame follows the long axis, including concave and narrow lots',()=>{
  const box={center:[0,0],width:30,depth:10,angle:.61};
  const lot={id:'survey',district:2,points:rectangle(box)};
  const {frame}=prepareLot(lot,1);
  assert.ok(Math.abs(frame.width-28)<.01 && Math.abs(frame.depth-8)<.01);
  assert.ok(Math.abs(Math.sin(frame.angle-box.angle))<.001);
  const concave={...lot,points:[[0,0],[18,0],[18,4],[6,4],[6,16],[0,16]]};
  const safe=rectangle(prepareLot(concave,.5).frame);
  const block=volume(safe,0,8);
  assert.deepEqual(validateSpec(concave,finishSpec(concave,[block],[block])),[]);
  assert.equal(prepareLot({...lot,points:[[0,0],[6,0],[6,.4],[0,.4]]}),null);
});
test('caps, exterior normals and triangle counts agree with the spec at both distances',()=>{
  const points=[[-3,-3],[3,-3],[3,3],[-3,3]],lot={id:10,district:0,points};
  const block=volume(points,0,8),loft=volume(points,8,12,transformRing(points,0,0,.02));
  const spec=finishSpec(lot,[block,loft],[volume(points,0,12)]);
  for(const reverse of [true,false]){
    const block=volume(reverse?[...points].reverse():points,0,8);
    const geo=buildBuildingGeometry(finishSpec(lot,[block],[block]));
    const normal=geo.getAttribute('normal'),position=geo.getAttribute('position');
    assert.equal(geo.index.count,36);
    assert.ok(normal.getY(0)<-.99 && normal.getY(4)>.99);
    assert.ok(normal.getX(8)*position.getX(8)+normal.getZ(8)*position.getZ(8)>0);
  }
  assert.equal(buildBuildingGeometry(spec).index.count/3,spec.triangles);
  assert.equal(buildBuildingGeometry(spec,true).index.count/3,12);
  assert.ok(validateSpec(lot,spec).some(e=>e.includes('outside lot')));
});
test('support combines the footprint of multiple grounded columns without double-counting',()=>{
  const frame={center:[0,0],width:10,depth:10,angle:0},full=rectangle(frame);
  const lot={id:'supports',district:5,points:full},roof=volume(full,8,12);
  const col1=volume(rectangle(frame,-.35,0,.12,1),0,8);
  const col2=volume(rectangle(frame,.35,0,.12,1),0,8);
  assert.deepEqual(validateSpec(lot,finishSpec(lot,[col1,col2,roof],[volume(full,0,12)])),[]);
  assert.ok(validateSpec(lot,finishSpec(lot,[col1,col1,roof],[col1])).some(e=>e.includes('support')));
  const rng=lotRng(71,'supports'),first=rng();lotRng(71,'another')();
  assert.equal(first,lotRng(71,'supports')());
  assert.notEqual(first,lotRng(72,'supports')());
});
