import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const join=runInNewContext(readFileSync(new URL('../design/arterial-junctions.js',import.meta.url),'utf8')+';arterialJunctions');
const water=runInNewContext(readFileSync(new URL('../design/waterways.js',import.meta.url),'utf8')+
  ';meridianWaterways(()=>.5,()=>.5)');
test('shared arterial chooses tier, pairs opposite ends, and clears shallow and crowded approaches',()=>{
  const side=owner=>{
    const center=owner?[80,-52]:[80,-53],edge=owner?0:1,inner=edge+(owner?.3:-.3);
    const points=owner?[[0,edge],[.5,edge],[1,edge]]:[[1,edge],[.5,edge],[0,edge]];
    const cell={center,shape:{borders:[{owner,points,neighbor:owner?[0,1]:[0,0]}]}};
    const road=(gridId,kind,x,offset=0)=>({gridId,kind,width:.012,a:[x,edge],b:[x+offset,inner]});
    const roads=owner?[road(50,'local',.31),road(14,'collector',.35),road(2,'collector',.54,-.48),road(3,'local',.76)]:
      [road(80,'local',.37),road(1,'local',.81),road(4,'local',.02)];
    return {cell,roads};
  };
  for(const reversed of [false,true]){
    const A=side(true),B=side(false);
    A.roads.push({gridId:90,kind:'local',width:.01,a:[.09,.01],b:[.13,.01]});
    // A break in the source polyline just behind a valid mouth must stay connected.
    A.roads.push({gridId:91,kind:'local',width:.01,a:[.64,0],b:[.64,.012]},
      {gridId:92,kind:'local',width:.01,a:[.64,.012],b:[.64,.2]});
    if(reversed){A.roads.reverse();B.roads.reverse();}
    const a=join(A.cell,A.roads,()=>B,water.drySegments),b=join(B.cell,B.roads,()=>A,water.drySegments);
    assert.ok(!a.roads.some(r=>r.gridId===90));
    const get=(s,id)=>s.roads.find(r=>r.gridId===id).a;
    assert.deepEqual(a.roads.find(r=>r.gridId===91).b,get(a,92));
    assert.equal(get(a,91)[1],0);
    assert.equal(get(a,14)[0],.35);
    assert.ok(Math.abs(get(b,80)[0]-.35)<1e-10);
    assert.equal(get(b,80)[1],1);
    assert.ok(!a.roads.some(r=>[50,2].includes(r.gridId)));
    assert.equal(get(b,1)[1],1);
    assert.ok(!a.roads.some(r=>r.gridId===3) && !b.roads.some(r=>r.gridId===4));
    assert.equal(b.cuts.length,1);
    assert.ok(b.cuts[0].points.reduce((area,p,i,ring)=>area+p[0]*ring[(i+1)%4][1]-p[1]*ring[(i+1)%4][0],0)>0);
    assert.equal(B.roads.find(r=>r.gridId===80).a[0],.37);
  }
});

test('a rejected approach peels back to the grid and a short accepted approach passes the former crossing',()=>{
  const cell={center:[0,0],shape:{borders:[{points:[[0,0],[1,0]],owner:true,neighbor:[0,-1]}]}};
  const road=(id,a,b,kind='local')=>({gridId:id,kind,width:.01,a,b});
  const roads=[
    road(0,[.45,0],[.45,.035],'collector'),road(1,[.45,.035],[.45,.2],'collector'),
    road(2,[.45,.035],[.60,.035]),road(3,[.45,.035],[.29,.035]),
    road(4,[.48,0],[.48,.018]),road(5,[.48,.018],[.48,.24]),
    road(6,[.48,.24],[.30,.24]),road(7,[.48,.24],[.66,.24]),
    road(8,[.30,.24],[.30,.31],'alley')
  ];
  const neighbor={cell:{center:[0,-1]},roads:[]};
  const result=join(cell,roads,()=>neighbor,water.drySegments);
  assert.deepEqual([...result.roads.map(r=>r.gridId)].sort(),[0,1,6,7,8]);
  assert.deepEqual([...result.removedIds].sort(),[2,3,4,5]);
});
