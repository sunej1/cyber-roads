import test from 'node:test';
import assert from 'node:assert/strict';
import {buildStreets,neighborhood} from '../src/street-surfaces.js';
import {streetHeight,curbRise} from '../src/street-profile.js';
const road=(a,b,kind='collector')=>({a,b,kind,width:.08});
function tile(x,ground,water=[]){
  return buildStreets(x,0,100,neighborhood(x,0,100,ground),water);
}
// Probe the triangles sent to WebGL, including holes, painted markings and sloped curb cuts.
function sample(mesh,x,z){
  const hits=new Map(),p=mesh.position;
  for(const [start,count,material] of mesh.groups)for(let i=start;i<start+count;i+=3){
    const [a,b,c]=Array.from(mesh.index.subarray(i,i+3),n=>n*3);
    const ux=p[b]-p[a],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vz=p[c+2]-p[a+2];
    const det=ux*vz-uz*vx;if(Math.abs(det)<1e-7)continue;
    const dx=x-p[a],dz=z-p[a+2],u=(dx*vz-dz*vx)/det,v=(ux*dz-uz*dx)/det;
    if(u>=-1e-6 && v>=-1e-6 && u+v<=1+1e-6)hits.set(material,p[a+1]*(1-u-v)+p[b+1]*u+p[c+1]*v);
  }
  return hits;
}
const near=(a,b)=>Math.abs(a-b)<.001;
test('a T joins the middle of a through road with open asphalt and raised, ramped sidewalks',()=>{
  const mesh=tile(0,(x,z)=>x||z?[]:[road([0,.5],[1,.5]),road([.5,.2],[.5,.5])]);
  for(const [x,z] of [[50,50],[50,47],[47,47],[53,50]]){
    const hits=sample(mesh,x,z);assert.deepEqual([...hits.keys()],[0]);assert.ok(near(hits.get(0),streetHeight));
  }
  assert.ok(near(sample(mesh,25,55).get(1),streetHeight+curbRise));
  assert.ok(near(sample(mesh,25,54.1).get(2),streetHeight+curbRise));
  // The fourth arm is absent. Its sidewalk stays continuous.
  assert.ok(near(sample(mesh,50,55).get(1),streetHeight+curbRise));
  const d=50+4+2.1+1.3;
  assert.ok(sample(mesh,d,50).has(4));
  const lip=sample(mesh,d,54.02).get(2),back=sample(mesh,d,55.6).get(2);
  assert.ok(lip<streetHeight+.03 && back>lip+.10);
  assert.ok(sample(mesh,21,50).has(3));
});
test('a junction on a tile seam has matching road, sidewalk, and crossing geometry on both sides',()=>{
  const ground=(x,z)=>{
    if(z || x<0 || x>1)return [];
    return x?[road([0,.5],[1,.5]),road([0,.5],[.6,.97])]:[road([0,.5],[1,.5])];
  };
  const west=tile(0,ground),east=tile(1,ground);
  for(let z=36.1;z<65;z+=.2){
    const l=sample(west,99.999,z),r=sample(east,.001,z);
    assert.deepEqual([...l.keys()],[...r.keys()]);
    for(const [k,y] of l)assert.ok(near(y,r.get(k)));
  }
});
test('pedestrian paths meet a raised sidewalk and only bridge surfaces can cross water',()=>{
  const wet=[{points:[[.42,0],[.58,0],[.58,1],[.42,1]]}];
  const mesh=tile(0,(x,z)=>x||z?[]:[road([0,.25],[1,.25]),road([0,.75],[1,.75],'bridge'),
    road([.2,.25],[.2,.55],'passage')],wet);
  assert.equal(sample(mesh,50,25).size,0);assert.equal(sample(mesh,50,30).size,0);
  assert.ok(sample(mesh,50,75).has(0));assert.ok(sample(mesh,50,80).has(1));
  assert.ok(sample(mesh,20,37).has(1));assert.deepEqual([...sample(mesh,20,25).keys()].filter(k=>k!==3),[0]);
});

test('supports leave a ground crossing clear and attach to the elevated deck',async()=>{
  const {clearStreetFixtures,blocksFlight}=await import('../src/regional-infrastructure.js');
  const streets=neighborhood(0,0,100,(x,z)=>x||z?[]:[road([0,.5],[1,.5]),road([.5,0],[.5,1])]);
  const tile={lamps:[[50,0,50,0]],braces:[],supports:[[50,18,50,2,0]],stations:[],signs:[],spans:[]};
  clearStreetFixtures(tile,streets,0,0,100,{wet:()=>false},{highways:[],ramps:[]});
  assert.equal(tile.lamps.length,0);assert.equal(tile.supports.length,2);
  for(const [x,h,z] of tile.supports){
    assert.ok(Math.abs(x-50)>8 && Math.abs(z-50)>8);
    assert.ok(blocksFlight(tile,x,5,z));
    assert.ok(tile.braces.some(b=>b.a[0]===x && b.a[2]===z && b.b[0]===50 && b.b[2]===50));
  }
  assert.equal(blocksFlight(tile,50,5,50),false);
});
