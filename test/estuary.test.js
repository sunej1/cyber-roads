import assert from 'node:assert/strict';
import { test } from 'node:test';
import { berths, contains, crossings, districtAt, districts, parcels, point, railStops, terrain, terrainHeight, ways } from '../src/estuary-plan.js';
import { advanceFlight, newFlight, samples, surveyFlight } from '../src/estuary-flight.js';

function key(p,y) { return [...p,y].map(n=>n.toFixed(3)).join(','); }
function network(segments) {
  const graph=new Map();
  for(const {a,b,ay,by} of segments) {
    const ends=[key(a,ay),key(b,by)];
    for(const [from,to] of [ends,[...ends].reverse()]) {
      if(!graph.has(from)) graph.set(from,new Set());
      graph.get(from).add(to);
    }
  }
  return graph;
}
function reachable(graph,start) {
  const reached=new Set(),queue=[start];
  while(queue.length) {
    const p=queue.pop();
    if(reached.has(p)) continue;
    reached.add(p);
    queue.push(...graph.get(p));
  }
  return reached;
}
const mid=(a,b)=>a.map((n,i)=>(n+b[i])/2);

test('all eleven district street networks, alleys and public quays reach an elevated trunk',()=>{
  assert.equal(new Set(districts.map(d=>d.name)).size,11);
  const drive=ways.filter(w=>['arterial','collector','local','alley','expressway','ramp'].includes(w.kind));
  const start=ways.find(w=>w.kind==='expressway');
  const graph=network(drive),reached=reachable(graph,key(start.a,start.ay));
  assert.equal(reached.size,graph.size);
  const publicGraph=network(ways.filter(w=>!['skytrain','freight'].includes(w.kind)));
  const publicNodes=reachable(publicGraph,key(start.a,start.ay));
  assert.equal(publicNodes.size,publicGraph.size);
  for(const d of districts) {
    for(const kind of ['arterial','collector','local','alley']) {
      assert.ok(drive.some(w=>w.kind===kind && contains(d.outline,mid(w.a,w.b)) && reached.has(key(w.a,w.ay))),d.name+' '+kind);
    }
    for(const site of d.places) assert.ok(publicNodes.has(key(site.center,.5)));
  }
  for(const w of ways.filter(w=>w.kind==='alley')) {
    for(const p of [w.a,w.b]) assert.ok(publicGraph.get(key(p,.5)).size>=2);
  }
  for(const w of ways.filter(w=>w.kind==='ramp')) {
    assert.ok(Math.abs(w.by-w.ay)/Math.hypot(w.b[0]-w.a[0],w.b[1]-w.a[1])<.14);
  }
  assert.ok(!districts[4].outline.some(p=>contains(districts[5].outline,p)));
});

test('vacant parcels have positive usable widths, consistent winding and clear street frontages',()=>{
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  for(const lot of parcels) {
    const ps=lot.outline;
    assert.ok(contains(ps,lot.center));
    for(let i=0;i<4;i++) {
      const a=ps[i],b=ps[(i+1)%4],c=ps[(i+2)%4];
      assert.ok(lot.district.bank===0?cross(a,b,c)<0:cross(a,b,c)>0);
      assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])>=4);
      for(const w of ways) {
        if(w.ay>1 || w.by>1 || ['walk','stairs'].includes(w.kind)) continue;
        assert.ok(!(cross(a,b,w.a)*cross(a,b,w.b)<0 && cross(w.a,w.b,a)*cross(w.a,w.b,b)<0),
          lot.district.name+' parcel intruded by '+w.kind);
      }
    }
  }
});

test('a continuous inland river reaches the harbor, with three road bridges, a belt bridge, a rail crossing and working berths',()=>{
  const onLand=(x,z)=>districtAt(x,z) || terrain.some(t=>contains(t.points.map(p=>[p[0],p[2]]),[x,z]));
  for(let z=-3800;z<=1320;z+=15) {
    let dry=0,open=0;
    for(let x=-1500;x<=1500;x+=15) {
      if(onLand(x,z)) dry++;
      else open++;
    }
    assert.ok(open>=3,'river closed at '+z);
    if(z<1000) assert.ok(dry>90,'missing riverbanks at '+z);
  }
  assert.deepEqual(crossings.map(w=>w.kind),['arterial','arterial','arterial','expressway','skytrain']);
  for(const w of crossings) {
    const [x,z]=mid(w.a,w.b);
    assert.ok(!onLand(x,z));
    assert.ok(Math.min(w.ay,w.by)>=8);
  }
  assert.equal(berths.length,4);
  const freight=network(ways.filter(w=>w.kind==='freight'));
  assert.equal(reachable(freight,freight.keys().next().value).size,freight.size);
  for(const w of berths) {
    assert.equal(districtAt(...w.a),districts[0]);
    assert.ok(!onLand(...w.b));
  }
  const riverfront=districts[10];
  assert.ok(parcels.filter(p=>p.district===riverfront && contains(
    [point(riverfront,.905,0),point(riverfront,1,0),point(riverfront,1,1),point(riverfront,.905,1)],p.center)).length>=4);
  const access=network(ways.filter(w=>w.kind!=='skytrain'&&w.kind!=='freight'));
  const shore=reachable(access,key(point(riverfront,.98,.5),.5));
  assert.ok(shore.has(key(crossings[1].b,8)));
  for(const stop of railStops) assert.ok(shore.has(key(stop.platform,26)));
});

test('stationary inspection starts reach every named district and the guided flight completes a continuous circuit',()=>{
  for(const d of districts) {
    const f=surveyFlight(d);
    assert.equal(f.speed,0);
    assert.equal(districtAt(f.position.x,f.position.z),d);
  }
  for(const i of [0,10]) {
    const f=surveyFlight(districts[i]),[x,z]=point(districts[i],1,.58);
    const dx=x-f.position.x,dz=z-f.position.z;
    assert.ok((Math.sin(f.yaw)*dx-Math.cos(f.yaw)*dz)/Math.hypot(dx,dz)>.95);
  }
  assert.equal(new Set(samples.map(p=>districtAt(p.x,p.z)).filter(Boolean)).size,11);
  const f=newFlight(),old=f.position.clone(),input=new Set();
  let previous=0;
  for(let i=0;i<16000;i++) {
    old.copy(f.position);advanceFlight(f,input,true,1/60);
    assert.ok(f.position.distanceTo(old)<1.1 && f.position.y>35);
    if(f.station<previous) return;
    previous=f.station;
  }
  assert.fail('guide did not return to harbor');
});

test('manual flight clears terrain in the upper watershed',()=>{
  const f=newFlight(),x=-4100,z=-3900;
  assert.ok(terrainHeight(x,z)>35);
  f.position.set(x,terrainHeight(x,z)+14,z);
  for(let i=0;i<600;i++) {
    advanceFlight(f,new Set(['sink','throttle']),false,1/60);
    assert.ok(f.position.y>=terrainHeight(f.position.x,f.position.z)+12);
  }
});
