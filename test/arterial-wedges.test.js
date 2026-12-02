import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import ClipperLib from 'clipper-lib';

const prepare=runInNewContext(readFileSync(new URL('../design/arterial-wedges.js',import.meta.url),'utf8')+
  ';prepareArterialWedges',{ClipperLib});
test('arterial wedges preserve the interior, flatten acute tips and retire narrow edge blocks',()=>{
  const wedge=prepare({polygon:[[-1,-1],[1,-1],[1,1],[-1,1]]});
  const inside=[[0,0],[.01,0],[.01,.25],[0,.25]];
  assert.equal(wedge(inside)[0].points,inside);
  const thin=wedge([[.97,0],[1.1,0],[1.1,.7],[.97,.7]]);
  assert.equal(thin.length,1);assert.equal(thin[0].open,true);
  const parts=wedge([[.69,0],[1.04,0],[1.04,.095],[.69,.095]]);
  assert.ok(parts.every(p=>!p.open));
  const flatiron=wedge([[.68,-.08],[1.08,0.03],[1.08,.10],[.68,.10]]);
  for(const {points} of flatiron)assert.ok(points.every(p=>p[0]<=1-.021/2+1e-8));
  const sharp=wedge([[.65,-.7],[1.25,.8],[1.1,.95],[.50,-.55]]);
  const tip=sharp.find(p=>p.open),lot=sharp.find(p=>!p.open);
  assert.ok(tip && lot);
  const front=tip.points.filter(p=>lot.points.some(v=>Math.hypot(p[0]-v[0],p[1]-v[1])<1e-7));
  assert.equal(front.length,2);
  assert.ok(Math.abs(Math.hypot(front[0][0]-front[1][0],front[0][1]-front[1][1])*640-15)<.01);
});

test('inward arterial bends keep both lobes of a split block and the road between them clear',()=>{
  const wedge=prepare({shape:{ring:[[-1,-1],[1,-1],[1,1],[.1,1],[.1,0],[-.1,0],[-.1,1],[-1,1]]}});
  const parts=wedge([[-.6,.25],[.6,.25],[.6,.65],[-.6,.65]]);
  assert.equal(parts.length,2);
  assert.ok(parts.some(p=>p.points.every(v=>v[0]>=.1+.021/2-1e-8)));
  assert.ok(parts.some(p=>p.points.every(v=>v[0]<=-.1-.021/2+1e-8)));
  assert.ok(parts.every(p=>!p.open));
});
