import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInfrastructure, blocksFlight } from '../src/regional-infrastructure.js';

test('adjacent flight tiles agree on sloping deck seams and preserve vertical flight clearance',()=>{
  const ramp={kind:'ramp',points:[[-.5,.2],[.5,.2]],width:8,height:20,endHeight:0,chain:[0,1],length:1};
  const rail={kind:'skytrain',points:[[-.5,.3],[.5,.3]],width:20,height:38,chain:[0,1],length:1,id:'0/0/0'};
  const view={highways:[],ramps:[ramp],rails:[rail],pylons:[[.2,.3]],stations:[]};
  const build=x=>buildInfrastructure(x,0,view,[],{wet:()=>false},640);
  const west=build(-1),east=build(0),left=west.spans[0].b,right=east.spans[0].a;
  assert.equal(left[0],640);assert.equal(right[0],0);assert.deepEqual(left.slice(1),right.slice(1));
  assert.ok(Math.abs(right[1]-10.215)<1e-7);
  assert.ok(Math.abs(east.spans[0].b[1]-.08)<1e-7);
  assert.equal(blocksFlight(east,320,5,128),false);
  assert.ok(blocksFlight(east,0,10,128));
  assert.ok(!blocksFlight(east,0,25,128));
  assert.ok(blocksFlight(east,128,12,192)); // Support under the guideway.
  assert.ok(!blocksFlight(east,70,20,192)); // Clear flight underneath it.
  assert.ok(blocksFlight(east,70,40,192));
  assert.equal(east.trains.length,1);
});

test('river towers, crossbeams and stays continue through independently built flight tiles',()=>{
  const bridge={a:[-.5,.6],b:[1.5,.6]},line={kind:'expressway',width:22,height:20,bridge,
    points:[bridge.a,bridge.b],chain:[0,2],length:2};
  const view={highways:[line],ramps:[],rails:[],pylons:[],stations:[]};
  const make=x=>buildInfrastructure(x,0,view,[],{wet:()=>true},640);
  const middle=make(0),bank=make(-1);
  assert.ok(middle.braces.some(b=>b.kind==='stay'));assert.equal(middle.supports.length,0);
  assert.ok(bank.braces.some(b=>b.kind==='tower'));
  assert.equal(bank.signs.length,1);
  const [sx,sy,sz,yaw]=bank.signs[0];
  assert.ok(blocksFlight(bank,sx+5*Math.cos(yaw),sy+7.5,sz-5*Math.sin(yaw)));
  assert.ok(!blocksFlight(bank,sx+5*Math.cos(yaw),sy+15,sz-5*Math.sin(yaw)));
  const tower=bank.braces.find(b=>b.kind==='tower');
  assert.ok(blocksFlight(bank,tower.a[0],60,tower.a[2]));
  assert.ok(!blocksFlight(bank,320,55,.6*640));
});

test('street fixtures meet across split arterials and station lift clearances follow placement',()=>{
  const rail={kind:'skytrain',points:[[-1,.45],[2,.45]],width:20,height:38,chain:[0,3],length:3,id:'0/0/0'};
  const view={highways:[],rails:[rail],ramps:[],stations:[[.5,.45]],pylons:[]};
  const road=(a,b)=>({kind:'arterial',width:.021,a:[a,.7],b:[b,.7]});
  const dry={wet:()=>false};
  const west=buildInfrastructure(-1,0,view,[road(0,1)],dry,640);
  const east=buildInfrastructure(0,0,view,[road(0,.5),road(.5,1)],dry,640);
  const x=west.lamps.map(p=>p[0]-640).concat(east.lamps.map(p=>p[0]));
  assert.deepEqual(x,Array.from({length:20},(_,i)=>(i-10)*64));
  const [u,h,v]=east.lamps[0];
  assert.ok(blocksFlight(east,u,h+7,v));
  const [sx,sz,yaw,lift]=east.stations[0];
  assert.ok(lift);
  const lx=sx+Math.cos(yaw)*12.2,lz=sz-Math.sin(yaw)*12.2;
  assert.ok(blocksFlight(east,lx,18,lz));
  const wet=buildInfrastructure(0,0,view,[],{wet:()=>true},640);
  assert.equal(wet.stations[0][3],false);
  assert.ok(!blocksFlight(wet,lx,18,lz));
});
