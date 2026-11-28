import { districts, districtAt, parcels, ways, terrain, railStops } from './estuary-plan.js';
import { samples } from './estuary-flight.js';

const ink={expressway:'#ffc277',ramp:'#dba163',arterial:'#ded5b9',collector:'#afafa2',
  local:'#8a9890',alley:'#788c81',walk:'#a8dec0',skybridge:'#b3efb2',skytrain:'#ef95b8',
  freight:'#e2a17e',pier:'#bd9b7a',stairs:'#acedc1'};
export function drawPlan(canvas,focus=null,guided=false,large=false) {
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const bbox=focus?focus.outline:[[-1350,-1400],[1340,1430]];
  const xs=bbox.map(p=>p[0]),zs=bbox.map(p=>p[1]);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...zs),bottom=Math.max(...zs);
  const scale=Math.min(w/(right-left),h/(bottom-top))*(focus?.84:.94);
  const cx=(left+right)/2,cz=(top+bottom)/2;
  const X=x=>w/2+(x-cx)*scale,Z=z=>h/2+(z-cz)*scale;
  const unit=large?w/canvas.clientWidth:1;
  function path(pts) {
    ctx.beginPath();
    pts.forEach(([x,z],i)=>i?ctx.lineTo(X(x),Z(z)):ctx.moveTo(X(x),Z(z)));
  }
  function fill(pts,color) {path(pts);ctx.closePath();ctx.fillStyle=color;ctx.fill();}
  ctx.fillStyle='#1f4850';ctx.fillRect(0,0,w,h);
  for(const t of terrain) fill(t.points.map(([x,,z])=>[x,z]),'#364a42');
  for(const d of districts) {
    fill(d.outline,'#48524e');fill(d.outline,d.color+'40');
  }
  for(const p of parcels) fill(p.outline,p.publicName?'#8ca17e':p.district.color+'4f');
  ctx.lineCap='round';ctx.lineJoin='round';
  const stacked=[...ways].sort((a,b)=>Math.max(a.ay,a.by)-Math.max(b.ay,b.by));
  for(const r of stacked) {
    ctx.strokeStyle=ink[r.kind];
    ctx.lineWidth=Math.max(r.kind==='skytrain'?1.8*unit:.35*unit,scale*r.width*.88);
    path([r.a,r.b]);ctx.stroke();
  }
  if(guided) {
    path(samples.map(p=>[p.x,p.z]));
    ctx.setLineDash([4*unit,4*unit]);ctx.strokeStyle='#7be3e3';ctx.lineWidth=1.65*unit;ctx.stroke();ctx.setLineDash([]);
  }
  if(large) {
    for(const stop of railStops) {
      ctx.beginPath();ctx.arc(X(stop.position[0]),Z(stop.position[1]),3.2*unit,0,Math.PI*2);
      ctx.fillStyle='#ffe5f0';ctx.fill();
    }
    ctx.textAlign='center';ctx.textBaseline='middle';
    for(const [i,d] of districts.entries()) {
      if(focus && d!==focus) continue;
      const x=X(d.focus[0]),z=Z(d.focus[1]);
      ctx.fillStyle='#15282b';ctx.strokeStyle=d.color;ctx.lineWidth=unit*1.3;
      const r=10.5*unit;ctx.beginPath();ctx.arc(x,z,r,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.font='bold '+11*unit+'px monospace';ctx.fillStyle='#faf6e8';ctx.fillText(i+1,x,z+.5*unit);
    }
    if(focus) {
      for(const site of focus.places) {
        ctx.font='600 '+12*unit+'px sans-serif';ctx.fillStyle='#fff6df';
        ctx.lineWidth=3.5*unit;ctx.strokeStyle='#233830';
        ctx.strokeText(site.publicName,X(site.center[0]),Z(site.center[1])+23*unit);
        ctx.fillText(site.publicName,X(site.center[0]),Z(site.center[1])+23*unit);
      }
    } else {
      ctx.save();ctx.translate(X(2),Z(540));ctx.rotate(-1.40);
      ctx.fillStyle='#c2e4df';ctx.font='italic '+12*unit+'px Georgia';ctx.fillText('Meridian River',0,0);ctx.restore();
      ctx.font='italic '+14*unit+'px Georgia';ctx.fillStyle='#b8d6d3';ctx.fillText('Meridian Harbor',X(0),Z(1240));
    }
    ctx.textAlign='left';ctx.fillStyle='#d2e6dd';ctx.font='bold '+11*unit+'px monospace';
    ctx.fillText('↑ N',12*unit,18*unit);
    const meters=focus?100:300;
    ctx.fillRect(12*unit,h-15*unit,meters*scale,unit);
    ctx.fillText(meters+' m',12*unit,h-25*unit);
  }
  return {X,Z,pick:(x,y)=>districtAt(cx+(x-w/2)/scale,cz+(y-h/2)/scale)};
}

export function installAtlas(openButton,onOpen,onFly) {
  const dialog=document.querySelector('#atlas'),canvas=document.querySelector('#survey');
  const key=document.querySelector('#atlas-key'),detail=document.querySelector('#atlas-detail');
  const all=document.querySelector('#atlas-all'),fly=document.querySelector('#atlas-fly');
  let focus=null,plan;
  function redraw() {
    if(!dialog.open) return;
    const r=canvas.getBoundingClientRect(),ratio=Math.min(devicePixelRatio,2);
    canvas.width=Math.max(1,Math.round(r.width*ratio));canvas.height=Math.max(1,Math.round(r.height*ratio));
    plan=drawPlan(canvas,focus,false,true);
    for(const [i,b] of [...key.children].entries()) b.setAttribute('aria-pressed',String(focus===districts[i]));
    detail.textContent=focus?focus.style+' · '+focus.place:'Select a district to inspect its streets and public spaces.';
    fly.disabled=all.disabled=!focus;
  }
  for(const [i,d] of districts.entries()) {
    const b=document.createElement('button');b.type='button';
    const number=document.createElement('b');number.textContent=i+1;number.style.color=d.color;
    b.append(number,d.name);b.onclick=()=>{focus=d;redraw();};key.append(b);
  }
  canvas.onclick=e=>{
    const r=canvas.getBoundingClientRect();
    focus=plan.pick((e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height)??null;redraw();
  };
  all.onclick=()=>{focus=null;redraw();};
  fly.onclick=()=>{dialog.close();onFly(focus);};
  document.querySelector('#atlas-close').onclick=()=>dialog.close();
  function open() {if(dialog.open) return;onOpen();focus=null;dialog.showModal();redraw();}
  openButton.onclick=open;
  new ResizeObserver(redraw).observe(canvas);
  return open;
}
