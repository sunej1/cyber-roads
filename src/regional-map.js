import { colors, destinations, districtAt, unit } from './regional-plan.js';
import { routeSamples } from './regional-flight.js';
import { requestRegion } from './regional-stream.js';

function survey(cx,cz,w,h,span){
  const scale=w/span;
  return {X:x=>(x-cx)*scale+w/2,Z:z=>(z-cz)*scale+h/2,
    world:(x,y)=>[cx+(x-w/2)/scale,cz+(y-h/2)/scale],
    bounds:[(cx-span/2)/unit,(cz-h/scale/2)/unit,(cx+span/2)/unit,(cz+h/scale/2)/unit]};
}
function drawRoute(ctx,projection){
  ctx.save();ctx.beginPath();
  routeSamples.forEach((p,i)=>i?ctx.lineTo(projection.X(p.x),projection.Z(p.z)):ctx.moveTo(projection.X(p.x),projection.Z(p.z)));
  ctx.strokeStyle='#10585e';ctx.lineWidth=3;ctx.stroke();ctx.setLineDash([4,4]);ctx.strokeStyle='#abf8eb';ctx.lineWidth=1.7;ctx.stroke();ctx.restore();
}
export function navigation(canvas){
  const ctx=canvas.getContext('2d');
  let lastKey,backing,projection;
  return (flight,guided)=>{
    const {x,z}=flight.position,cx=(Math.floor(x/unit)+.5)*unit,cz=(Math.floor(z/unit)+.5)*unit;
    const key=cx+','+cz;
    if(lastKey!==key){
      lastKey=key;
      const p=survey(cx,cz,canvas.width,canvas.height,unit*4);
      requestRegion('minimap',{type:'map',width:canvas.width,height:canvas.height,bounds:p.bounds},1.2,data=>{
        backing?.close();backing=data.bitmap;projection=p;
      });
    }
    if(!backing)return;
    ctx.drawImage(backing,0,0);if(guided)drawRoute(ctx,projection);
    ctx.save();ctx.translate(projection.X(x),projection.Z(z));ctx.rotate(flight.yaw);
    ctx.beginPath();ctx.moveTo(0,-8);ctx.lineTo(5,6);ctx.lineTo(0,3);ctx.lineTo(-5,6);ctx.closePath();
    ctx.fillStyle='#fff9e8';ctx.fill();ctx.lineWidth=1.8;ctx.strokeStyle='#132126';ctx.stroke();ctx.restore();
  };
}
export function installAtlas(openButton,onOpen,onFly,position){
  const get=id=>document.getElementById(id),dialog=get('atlas'),canvas=get('survey'),key=get('atlas-key'),detail=get('atlas-detail');
  const all=get('atlas-all'),fly=get('atlas-fly'),ctx=canvas.getContext('2d');
  let points=[],focus,projection,origin;
  function redraw(){
    if(!dialog.open)return;
    const rect=canvas.getBoundingClientRect(),ratio=Math.min(devicePixelRatio,2);
    canvas.width=Math.max(1,Math.round(rect.width*ratio));canvas.height=Math.max(1,Math.round(rect.height*ratio));
    const w=canvas.width,h=canvas.height;
    const visible=points.filter(Boolean),xs=visible.map(c=>c.focus[0]*unit),zs=visible.map(c=>c.focus[1]*unit);
    const center=focus?focus.focus.map(n=>n*unit):origin;
    const span=focus?Math.max(1200,1200*w/h):
      2.3*Math.max(2300,...xs.map(n=>Math.abs(n-center[0])),...zs.map(n=>Math.abs(n-center[1])*w/h));
    const p=survey(...center,w,h,span);
    projection=p;
    ctx.fillStyle='#364a42';ctx.fillRect(0,0,w,h);
    requestRegion('atlas',{type:'map',width:w,height:h,bounds:p.bounds},-.5,({bitmap})=>{
      ctx.drawImage(bitmap,0,0);bitmap.close();
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold '+12*ratio+'px system-ui';
      for(const c of focus?[focus]:visible){
        const u=p.X(c.focus[0]*unit),v=p.Z(c.focus[1]*unit);
        ctx.beginPath();ctx.arc(u,v,11*ratio,0,2*Math.PI);ctx.fillStyle='#263f3e';ctx.fill();ctx.strokeStyle='#e8e6cf';ctx.stroke();
        ctx.fillStyle='#fff7de';ctx.fillText(String(c.type+1),u,v);
      }
      const f=position();ctx.fillStyle='#67efe5';ctx.beginPath();ctx.arc(p.X(f.x),p.Z(f.z),3.6*ratio,0,2*Math.PI);ctx.fill();
    });
    [...key.children].forEach(b=>b.setAttribute('aria-pressed',String(focus?.type===Number(b.dataset.type))));
    detail.textContent=focus?focus.name+' · '+(focus.frontageKind?focus.frontageKind+' frontage':'inland street plan'):'Select a nearby district to inspect its streets or fly there.';
    fly.disabled=all.disabled=!focus;
  }
  canvas.onclick=e=>{
    if(!projection)return;
    const r=canvas.getBoundingClientRect(),p=projection.world((e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height);
    const c=districtAt(...p);if(c?.focus){focus=c;redraw();}
  };
  all.onclick=()=>{focus=null;redraw();};
  fly.onclick=()=>{if(focus){dialog.close();onFly(focus);}};
  get('atlas-close').onclick=()=>dialog.close();
  function open(){
    if(dialog.open)return;
    onOpen();const f=position();origin=[f.x,f.z];points=destinations(...origin);focus=null;key.replaceChildren();
    for(const c of points.filter(Boolean)){
      const b=document.createElement('button');b.type='button';b.dataset.type=c.type;
      const n=document.createElement('b');n.textContent=c.type+1;n.style.color=colors[c.type];b.append(n,c.name);
      b.onclick=()=>{focus=c;redraw();};key.append(b);
    }
    dialog.showModal();redraw();
  }
  openButton.onclick=open;new ResizeObserver(redraw).observe(canvas);return open;
}
