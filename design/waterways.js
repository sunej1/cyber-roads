// All coordinates use the road plan's 640 m unit. Banks and roads share these sampled sections.
function meridianWaterways(hash, noise) {
  const riverPitch=6.4, canalPitch=2.35, step=.125, quayOffset=.028;
  const lerp=(a,b,t)=>a+(b-a)*t;
  const sections=new Map();
  function section(r,y) {
    const key=r+','+y;
    if(sections.has(key))return sections.get(key);
    const phase=hash(r,0,70)*2*Math.PI;
    const x=r*riverPitch+.9+.65*Math.sin(.98*y+phase)+.85*(noise(r,y*.30,71)-.5)
      +.18*Math.sin(2.1*y+phase);
    // A broad perennial trunk throughout. Harbor reaches vary over kilometers.
    const half=.45+.45*noise(r,y*.20,72)+.07*noise(r,y*.57,75);
    const banks=[x-half*(.95+.19*noise(r,y*.9,73)),x+half*(.95+.19*noise(r,y*.9,74))];
    if(sections.size>2048)sections.clear();
    sections.set(key,banks);return banks;
  }
  function quaySample(r,k,side) {
    const y=k*step, x=section(r,y)[side];
    const before=(x-section(r,y-step)[side])/step, after=(section(r,y+step)[side]-x)/step;
    // Offset the two adjacent bank segments and intersect their parallels at the join.
    const sign=side?1:-1;
    const intercept=s=>x+sign*quayOffset*Math.hypot(1,s);
    const dy=Math.abs(before-after)<1e-8?0:(intercept(after)-intercept(before))/(before-after);
    return [intercept(before)+before*dy,y+dy];
  }
  // Each strip between two rivers owns one finite lateral cut per row. Opposite
  // banks pick their own mouth stations, so a canal never reads as a through-river.
  const branches=new Map(),canalSetback=.016;
  function branch(gap,row) {
    const key=gap+','+row;
    if(branches.has(key))return branches.get(key);
    const east=hash(gap,row,80)<.5,sign=east?1:-1,r=east?gap:gap+1;
    const y=Math.round((row*canalPitch+.52+1.10*hash(gap,row,81))/step)*step;
    const x=section(r,y)[east?1:0], landAcross=section(east?r+1:r-1,y)[east?0:1];
    const length=Math.min(.82+1.22*hash(gap,row,82),Math.abs(landAcross-x)*.45);
    const slope=(hash(gap,row,83)-.5)*.34;
    const half=(.0035+.003*hash(gap,row,86))*Math.hypot(1,slope);
    const mouth=[x,y],tip=[x+sign*length,y+sign*length*slope];
    // Overlap the parent river slightly to keep both corners of the mouth open.
    const start=x-sign*.04,left=Math.min(start,tip[0]),right=Math.max(start,tip[0]);
    const lineY=u=>y+(u-x)*slope;
    function ribbon(h,extension=0){
      const a=east?left:left-extension,b=east?right+extension:right;
      return polygon('canal',[[a,lineY(a)-h],[b,lineY(b)-h],[b,lineY(b)+h],[a,lineY(a)+h]]);
    }
    const water=ribbon(half),reserve=ribbon(half+canalSetback*Math.hypot(1,slope),canalSetback);
    const banks=[[0,1],[2,3],[east?1:3,east?2:0]].map(([a,b])=>({a:reserve.points[a],b:reserve.points[b],shoreA:water.points[a],shoreB:water.points[b]}));
    const result={river:r,mouth,tip,slope,half,water,reserve,banks};
    if(branches.size>512)branches.clear();
    branches.set(key,result);return result;
  }
  function polygon(kind,points) {
    return {kind,points,minX:Math.min(...points.map(p=>p[0])),maxX:Math.max(...points.map(p=>p[0])),
      minY:Math.min(...points.map(p=>p[1])),maxY:Math.max(...points.map(p=>p[1]))};
  }
  const touches=(z,l,t,r,b)=>z.minX<=r && z.maxX>=l && z.minY<=b && z.maxY>=t;
  function bankInfo(x,y) {
    const r=Math.round((x-.9)/riverPitch),k=Math.floor(y/step),t=y/step-k;
    const a=section(r,k*step),b=section(r,(k+1)*step);
    const left=lerp(a[0],b[0],t),right=lerp(a[1],b[1],t);
    const side=x<(left+right)*.5?0:1, slope=(b[side]-a[side])/step;
    const offset=side?x-right:left-x;
    let distance=offset/Math.hypot(1,slope),angle=Math.atan2(1,slope);
    // Offset corners can sit above the next sample in y. Measure against the actual
    // nearby segments rather than extending the segment directly below the query.
    if(Math.abs(offset)<.09){
      let nearest=Infinity;
      for(let n=k-1;n<=k+1;n++){
        const x0=section(r,n*step)[side],dx=section(r,(n+1)*step)[side]-x0;
        const dy=y-n*step,u=Math.max(0,Math.min(1,((x-x0)*dx+dy*step)/(dx*dx+step*step)));
        const d=Math.hypot(x-x0-u*dx,dy-u*step);
        if(d<nearest){nearest=d;angle=Math.atan2(step,dx);}
      }
      distance=Math.sign(offset)*nearest;
    }
    return {r,side,distance,angle};
  }
  function wet(x,y) {
    if(bankInfo(x,y).distance<=0) return 'river';
    const row=Math.floor(y/canalPitch),gap=Math.floor((x-.9)/riverPitch);
    for(let g=gap-1;g<=gap+1;g++){
      const c=branch(g,row);
      if(touches(c.water,x,y,x,y) && Math.abs(y-c.mouth[1]-(x-c.mouth[0])*c.slope)<=c.half)return 'canal';
    }
    return null;
  }
  function region(l,t,r,b) {
    const water=[],reserve=[],quays=[],bridges=[],canalBanks=[],canalReserve=[],canals=[];
    for(let id=Math.ceil((l-3.5)/riverPitch);id<=Math.floor((r+2)/riverPitch);id++) {
      for(let k=Math.floor(t/step)-1;k<=Math.ceil(b/step);k++){
        const y=k*step,yn=y+step,a=section(id,y),n=section(id,yn);
        const w=polygon('river',[[a[0],y],[a[1],y],[n[1],yn],[n[0],yn]]);
        if(touches(w,l,t,r,b))water.push(w);
        const q=[quaySample(id,k,0),quaySample(id,k,1),quaySample(id,k+1,1),quaySample(id,k+1,0)];
        const strip=polygon('river',q);
        if(!touches(strip,l,t,r,b))continue;
        reserve.push(strip);
        for(const [a,b] of [[0,3],[1,2]])quays.push({a:q[a],b:q[b],shoreA:w.points[a],shoreB:w.points[b]});
        // Crossing stations are shared by both banks and repeat roughly every 960 m.
        const seat=(k-Math.floor(hash(id,0,84)*12))%12===0;
        if(seat && !wet(...q[0]) && !wet(...q[1]))bridges.push({a:q[0],b:q[1]});
      }
    }
    for(let row=Math.floor(t/canalPitch);row<=Math.floor(b/canalPitch);row++){
      for(let gap=Math.floor((l-.9)/riverPitch)-1;gap<=Math.floor((r-.9)/riverPitch)+1;gap++){
        const c=branch(gap,row);
        if(!touches(c.reserve,l,t,r,b))continue;
        canals.push(c);canalReserve.push(c.reserve);canalBanks.push(...c.banks);
        if(touches(c.water,l,t,r,b)){water.push(c.water);reserve.push(c.water);}
      }
    }
    return {water,reserve,quays,bridges,canalBanks,canalReserve,canals};
  }
  function interval(a,b,points) {
    let lo=0,hi=1;
    for(let k=0;k<points.length;k++){
      const p=points[k],q=points[(k+1)%points.length];
      const cross=v=>(q[0]-p[0])*(v[1]-p[1])-(q[1]-p[1])*(v[0]-p[0]);
      const u=cross(a),v=cross(b);
      if(u<0 && v<0)return null;
      if(u<0)lo=Math.max(lo,u/(u-v));
      if(v<0)hi=Math.min(hi,u/(u-v));
    }
    return hi-lo>1e-9?[lo,hi]:null;
  }
  // Remove wet intervals. A road authorized to cross a canal gets a bridge for that interval.
  function drySegments(a,b,zones,canBridge,emit) {
    const l=Math.min(a[0],b[0]),r=Math.max(a[0],b[0]),t=Math.min(a[1],b[1]),bot=Math.max(a[1],b[1]);
    const cuts=[];
    for(const zone of zones)if(touches(zone,l,t,r,bot)){
      const range=interval(a,b,zone.points);
      if(range)cuts.push({range,kind:zone.kind});
    }
    if(!cuts.length){emit(a,b,false);return;}
    const knots=[0,1,...cuts.flatMap(c=>c.range)].sort((a,b)=>a-b);
    const pt=u=>[lerp(a[0],b[0],u),lerp(a[1],b[1],u)];
    for(let k=1;k<knots.length;k++){
      const lo=knots[k-1],hi=knots[k];if(hi-lo<1e-9)continue;
      const mid=(lo+hi)/2,inside=cuts.filter(c=>c.range[0]<mid && c.range[1]>mid);
      if(!inside.length || (canBridge && (canBridge==='all' || inside.every(c=>c.kind==='canal'))))emit(pt(lo),pt(hi),inside.length>0);
    }
  }
  function dryPlots(plots,center,zones) {
    // Subtract each convex ribbon section; the surviving strips contain only dry ground.
    const result=[];
    for(const plot of plots){
      let pieces=[plot.points.map(p=>[p[0]+center[0],p[1]+center[1]])];
      for(const zone of zones){
        const next=[];
        for(const piece of pieces){
          if(piece.every(p=>p[0]<zone.minX)||piece.every(p=>p[0]>zone.maxX)
            ||piece.every(p=>p[1]<zone.minY)||piece.every(p=>p[1]>zone.maxY)){next.push(piece);continue;}
          let inside=piece;
          const outside=[];
          for(let k=0;k<zone.points.length && inside.length;k++){
            const a=zone.points[k],b=zone.points[(k+1)%zone.points.length];
            const side=p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
            const left=[],right=[];
            for(let j=0;j<inside.length;j++){
              const p=inside[j],q=inside[(j+1)%inside.length],dp=side(p),dq=side(q);
              (dp>=0?left:right).push(p);
              if((dp>=0)!==(dq>=0)){
                const t=dp/(dp-dq),v=[lerp(p[0],q[0],t),lerp(p[1],q[1],t)];
                left.push(v);right.push(v);
              }
            }
            if(right.length>=3)outside.push(right);
            inside=left;
          }
          // A near miss should not leave artificial subdivisions along the clipping planes.
          if(inside.length<3)next.push(piece);else next.push(...outside);
        }
        pieces=next;
      }
      for(const points of pieces){
        const [x,y]=points[0];
        const area=points.reduce((sum,p,i)=>{
          const q=points[(i+1)%points.length];
          return sum+(p[0]-x)*(q[1]-y)-(q[0]-x)*(p[1]-y);
        },0);
        if(area>1e-10)result.push({kind:plot.kind,points});
      }
    }
    return result;
  }
  function stripBanks(strip,y){
    const k=Math.floor(y/step),t=y/step-k;
    return [1,0].map((side,i)=>lerp(section(strip+i,k*step)[side],section(strip+i,(k+1)*step)[side],t));
  }
  return {riverPitch,region,wet,bankInfo,stripBanks,drySegments,dryPlots};
}
