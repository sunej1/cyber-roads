import * as THREE from 'three';
import { batch, box, beam, line, texture } from './scene-parts.js';
import { asphalt } from './ground-materials.js';
import gravelUrl from './assets/ground/gravel-color.jpg';
import { districts, point, parcels, ways, railPath, railStops, berths, terrain, crossings, terrainHeight } from './estuary-plan.js';
import { randomFor } from './flight-controls.js';
import { waterSlope } from './water-surface.js';

const mix=THREE.MathUtils.lerp;
const stone=new THREE.MeshStandardMaterial({roughness:.88});
const paint=new THREE.MeshBasicMaterial();
const q=new THREE.Quaternion(),e=new THREE.Euler();
function sign(scene,text,x,y,z,color) {
  const map=texture(1024,128,ctx=>{
    ctx.fillStyle='#102629'; ctx.fillRect(0,0,1024,128);
    ctx.fillStyle=color; ctx.fillRect(0,0,12,128);
    ctx.font='bold 55px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillStyle='#fffbec'; ctx.fillText(text,512,64,960);
  });
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map,toneMapped:false}));
  sprite.position.set(x,y,z);
  sprite.scale.set(Math.min(101,24+text.length*2.7),8,1);
  scene.add(sprite);
  return sprite;
}

export function createEstuary(scene) {
  const structure=[],roadways=[], stripes=[],lamps=[],trees=[], signs=[];
  const sky=texture(32,512,ctx=>{
    const g=ctx.createLinearGradient(0,0,0,512);
    for(const [t,c] of [[0,'#789da9'],[.35,'#a9c4ca'],[.51,'#e4d6b7'],[.60,'#a0b4b2'],[1,'#425658']]) g.addColorStop(t,c);
    ctx.fillStyle=g;ctx.fillRect(0,0,32,512);
  });
  sky.mapping=THREE.EquirectangularReflectionMapping;
  scene.background=sky;
  const pos=[],colors=[],uv=[];
  function polygon(points,color) {
    const tint=new THREE.Color(color);
    for(const i of [0,1,2,0,2,3]) {
      pos.push(...points[i]); colors.push(tint.r,tint.g,tint.b); uv.push(points[i][0]/15,points[i][2]/15);
    }
  }
  const flat=(pts,y,color)=>polygon(pts.map(([x,z])=>[x,y,z]),color);
  for(const patch of terrain) polygon(patch.points,patch.color);
  const random=randomFor(641);
  // Woodland follows the unsurveyed floodplain and gives the river an inland horizon.
  for(let i=0;i<1550;i++) {
    const x=(random()-.5)*5700,z=1120-random()*5700,y=terrainHeight(x,z);
    if(y<3 || Math.sin(x*.006)+Math.cos(z*.009)<-.5) continue;
    const h=4+random()*5;
    trees.push([x,y+h*.70,z,h*.48,h*.71,h*.46,random()*5,random()<.5?'#617e69':'#6f876c']);
  }
  for(const [i,d] of districts.entries()) {
    flat(d.outline,0,['#a5a29a','#98988b','#a0a597','#b8aba5','#8eaa89','#aca191','#b6a296','#adb4a8','#b3a4aa','#a7b4b6','#b9af94'][i]);
    const [a,b]=[point(d,1,0),point(d,1,1)];
    line(structure,a[0],-1.9,a[1],b[0],b[1],1.9,4.4,'#576764');
    const pt=(u,v)=>point(d,u,v);
    const mark=(a,b,width,color,y=.32)=>line(structure,a[0],y,a[1],b[0],b[1],width,.12,color);
    if(i===0 || i===1) {
      // Hatch open loading aprons beside the rail, leaving the tracks and berth access clear.
      for(let k=0;k<3;k++) {
        const v=.065+k*.31, outline=[pt(.85,v),pt(.94,v),pt(.94,v+.20),pt(.85,v+.20)];
        flat(outline,.21,'#97948a');
        for(let j=0;j<4;j++) mark(outline[j],outline[(j+1)%4],.7,'#d4b77a');
        for(let j=1;j<7;j++) mark(pt(.85,v+j*.027),pt(.88,v+j*.027+.045),.53,'#dfc486');
      }
    } else if(i!==10) {
      // Public tide gardens occupy the reserve between the quay and inland streets.
      for(const v of [.09,.31,.58,.81]) {
        const end=v+.12;
        const bank=[pt(.85,v),pt(.94,v+.025),pt(.955,end),pt(.868,end+.025)];
        flat(bank,.16,i===5?'#9a9c7d':'#90a982');
        for(let j=0;j<5;j++) {
          const t=v+.018*j,[x,z]=pt(.912+.016*Math.sin(j),t+.036);
          trees.push([x,4,z,2.1,3,2.4,j,'#68886c']);
          structure.push([x,1.6,z,.5,3.2,.5,0,'#736f60']);
        }
      }
    } else {
      // A paved embankment with paired seating terraces runs the full commercial frontage.
      flat([pt(.971,0),pt(.998,0),pt(.998,1),pt(.971,1)],.23,'#d3c5a8');
      for(const v of [.09,.26,.41,.73,.9]) {
        const [x,z]=pt(.993,v),[u,w]=pt(.993,v+.047);
        line(structure,x,.82,z,u,w,2.2,.94,'#c6ae8d');
        line(structure,x,1.33,z,u,w,2.35,.16,'#af8966');
      }
    }
    // Cast the district's wayfinding marker above its named public destination.
    signs.push(sign(scene,d.name,d.focus[0],32,d.focus[1],d.color));
  }
  for(const [i,p] of parcels.entries()) {
    const green=p.district===districts[4]||p.district===districts[2];
    const color=p.publicName?(green?'#98ad7b':'#ccbe9f'):
      new THREE.Color(green?'#88a17c':p.district.color).lerp(new THREE.Color('#989c90'),.60+(i%4)*.065);
    flat(p.outline,.18,color);
    if(p.publicName) {
      const [a,b,c,d]=p.outline;
      const inner=(s,t)=>[mix(mix(a[0],b[0],s),mix(d[0],c[0],s),t),mix(mix(a[1],b[1],s),mix(d[1],c[1],s),t)];
      const stroke=(a,b,w,color)=>line(structure,a[0],.37,a[1],b[0],b[1],w,.13,color);
      if(p.district===districts[2]) {
        for (const t of [.17,.5,.83]) stroke(inner(.15,t),inner(.85,t),.4,'#eee5d1');
        for (const v of [.15,.85]) stroke(inner(v,.17),inner(v,.83),.4,'#eee5d1');
      } else if([districts[5],districts[6],districts[7],districts[10]].includes(p.district)) {
        for(const t of [.18,.39,.60,.81]) {
          stroke(inner(.13,t),inner(.36,t),.35,'#e8dbc0');
          stroke(inner(.13,t),inner(.13,t+.09),.35,'#e8dbc0');
          stroke(inner(.64,t),inner(.87,t),.35,'#e8dbc0');
        }
      } else {
        for(const t of [.15,.85]) {
          stroke(inner(t,.15),inner(t,.85),1.3,'#e2d6bd');
          stroke(inner(.15,t),inner(.85,t),1.3,'#e2d6bd');
        }
      }
    }
    for(let j=0;j<4;j++) {
      const a=p.outline[j],b=p.outline[(j+1)%4];
      line(structure,a[0],.29,a[1],b[0],b[1],p.publicName?.8:.48,.17,p.publicName?'#e2d9c0':'#c6c2ae');
      if(p.publicName||green) {
        const n=Math.floor(Math.hypot(b[0]-a[0],b[1]-a[1])/21);
        for(let k=1;k<n;k++) {
          const x=mix(mix(a[0],b[0],k/n),p.center[0],.12),z=mix(mix(a[1],b[1],k/n),p.center[1],.12);
          trees.push([x,4.7,z,2.3,2.8,2.4,k,'#698868']);
          structure.push([x,1.9,z,.5,3.8,.5,0,'#655e50']);
        }
      }
    }
  }
  const surface=new THREE.BufferGeometry();
  surface.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  surface.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  surface.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  surface.computeVertexNormals();
  const aggregate=new THREE.TextureLoader().load(gravelUrl);
  aggregate.wrapS=aggregate.wrapT=THREE.RepeatWrapping; aggregate.colorSpace=THREE.SRGBColorSpace;
  const soil=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,map:aggregate});
  // Keep surveyed lot colors visible at city scale while retaining close ground grain.
  soil.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
    'diffuseColor.rgb *= .65 + .75 * texture2D(map, vMapUv).rgb;');};
  scene.add(new THREE.Mesh(surface,soil));

  for(const way of ways) {
    const {kind,a,b,ay,by,width}=way;
    const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
    const elev=Math.max(ay,by)>2;
    const road=['arterial','collector','local','alley','ramp','expressway'].includes(kind);
    const rail=kind==='skytrain'||kind==='freight';
    const thick=kind==='expressway'?1.5:kind==='skytrain'?1.25:elev?.72:.28;
    function strip(items,offset,w,h,y,color,start=0,end=1) {
      const f=(start+end)/2;
      const rotation=q.setFromEuler(e.set(-Math.atan2(by-ay,len),yaw,0,'YXZ')).clone();
      items.push([a[0]+dx*f+dz/len*offset,mix(ay,by,f)+y,a[1]+dz*f-dx/len*offset,
        w,h,Math.hypot(len,by-ay)*(end-start),rotation,color]);
    }
    if(road) {
      strip(structure,0,width+(elev?1.3:kind==='alley'?.8:3.5),thick,-thick/2,'#aaa99c');
      strip(roadways,0,width,.13,.035,kind==='alley'?'#a3a294':'#eeeeea');
      if(kind==='arterial'||kind==='expressway'||kind==='ramp'||kind==='collector') {
        for(const side of [-1,1]) strip(stripes,side*(width/2-.45),.16,.05,.15,'#d7d2b2');
        for(let m=5;m<len-4;m+=12) strip(stripes,0,.20,.05,.15,'#efd7a4',m/len,Math.min(len-3,m+4)/len);
      }
    } else {
      strip(structure,0,width,thick,-thick/2,rail?'#555d59':kind==='pier'?'#aa957a':'#ccc7ac');
    }
    if(rail) {
      for(const side of [-1,1]) strip(structure,side*(kind==='freight'?.72:1.03),.15,.18,.10,'#a9bdc1');
      for(let m=1;m<len;m+=3.4) strip(structure,0,3,.15,.04,(kind==='freight'?'#77675a':'#849397'),(m-.22)/len,(m+.22)/len);
    }
    if(crossings.includes(way)) {
      // Clear the river navigation opening with steel through-trusses on bank bearings.
      const panels=Math.ceil(len/18),height=kind==='expressway'?7.5:kind==='skytrain'?4.8:5.2;
      for(const side of [-1,1]) {
        const off=side*(width/2+.55),color=kind==='skytrain'?'#976f77':kind==='expressway'?'#68817d':'#998369';
        strip(structure,off,.58,.64,height,color);
        for(let k=0;k<panels;k++) {
          const f=k/panels,g=(k+1)/panels,ox=dz/len*off,oz=-dx/len*off;
          beam(structure,a[0]+dx*f+ox,ay+(k%2?height:.4),a[1]+dz*f+oz,
            a[0]+dx*g+ox,by+(k%2?.4:height),a[1]+dz*g+oz,.37,.37,color);
        }
      }
    }
    if(elev) {
      for(let m=18;m<len;m+=42) {
        const f=m/len,h=mix(ay,by,f);
        if(h<3 || crossings.includes(way)) continue;
        structure.push([a[0]+dx*f,(h-4)/2,a[1]+dz*f,kind==='expressway'?2.4:1.3,h+4,2.1,yaw,'#717c77']);
      }
      if(!rail) for(const side of [-1,1]) {
        strip(structure,side*width/2,.28,.85,.35,'#a6b4af');
        strip(stripes,side*width/2,.19,.12,.83,kind==='skybridge'?'#9ee6d0':'#ded7b8');
      }
    }
    if(kind==='stairs') {
      const steps=Math.max(2,Math.ceil(Math.abs(by-ay)/.24));
      for(let j=0;j<steps;j++) {
        const f=(j+.5)/steps;
        structure.push([a[0]+dx*f,mix(ay,by,f)+.1,a[1]+dz*f,width,.23,len/steps+.04,yaw,'#d3ccb5']);
      }
    }
    if(kind==='arterial'||kind==='walk'||kind==='expressway') {
      for(let m=16;m<len-4;m+=38) {
        const t=m/len,x=a[0]+dx*t+dz/len*(width/2+.7),z=a[1]+dz*t-dx/len*(width/2+.7),h=mix(ay,by,t);
        structure.push([x,h+2.5,z,.19,5,.19,0,'#657b77']);
        lamps.push([x,h+5.1,z,.56,.35,.56,0,'#ffedb0']);
      }
    }
  }

  // Open cargo derricks pivot above the berths; the crane legs leave rail clearance.
  for(const {a,b} of berths) {
    const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),ux=dx/len,uz=dz/len;
    const x=a[0]+dx*.28,z=a[1]+dz*.28;
    for(const side of [-1,1]) {
      const x0=x+uz*5*side,z0=z-ux*5*side;
      beam(structure,x0,.6,z0,x,17,z,1.15,1.15,'#ca9263');
    }
    beam(structure,x,15,z,x+ux*19,21,z+uz*19,1.1,1.1,'#d9a264');
    beam(structure,x-ux*4,21,z-uz*4,x,15,z,.8,.8,'#b99263');
    beam(structure,x-ux*4,21,z-uz*4,x+ux*19,21,z+uz*19,.65,.65,'#d7af72');
    beam(structure,x+ux*18,21,z+uz*18,x+ux*18,8,z+uz*18,.13,.13,'#545856');
    for(let m=6;m<len;m+=10) for(const side of [-1,1])
      structure.push([a[0]+ux*m+uz*7*side,-1.4,a[1]+uz*m-ux*7*side,.9,6,1.3,0,'#5b5650']);
  }
  for(const stop of railStops) {
    const [x,z]=stop.platform;
    structure.push([x,25.5,z,5.2,1,24,stop.yaw,'#bec7b8']);
    stripes.push([x,26.04,z,.36,.07,23,stop.yaw,'#f5cd72']);
  }
  batch(scene,box,stone,structure);
  batch(scene,box,asphalt,roadways);
  batch(scene,box,paint,stripes);
  batch(scene,box,paint,lamps);
  batch(scene,new THREE.IcosahedronGeometry(1,1),stone,trees);
  const train=new THREE.Group();
  batch(train,box,stone,[[0,0,0,3.2,2.6,16,0,'#d5dcce'],[0,.38,0,3.32,.88,14.9,0,'#426075']]);
  batch(train,box,paint,[[0,.04,8.04,2.5,.17,.06,0,'#ffe8a0'],[0,.04,-8.04,2.5,.17,.06,0,'#ffbf83']]);
  scene.add(train);
  const legs=railPath.slice(1).map((b,i)=>{
    const a=railPath[i],dx=b[0]-a[0],dz=b[1]-a[1];
    return {a,b,travel:Math.hypot(dx,dz)/21,yaw:Math.atan2(dx,dz),wait:railStops.some(s=>s.position===b)?4:0};
  });
  const back=[...legs].reverse().map(l=>({...l,a:l.b,b:l.a,yaw:l.yaw+Math.PI,wait:railStops.some(s=>s.position===l.a)?4:0}));
  const trip=legs.concat(back),period=trip.reduce((n,l)=>n+l.travel+l.wait,0);
  const water=new THREE.Mesh(new THREE.PlaneGeometry(30000,30000),new THREE.ShaderMaterial({
    uniforms:{t:{value:0}}, vertexShader:`varying vec3 wp; void main(){vec4 p=modelMatrix*vec4(position,1.); wp=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`uniform float t; varying vec3 wp; ${waterSlope}
      void main(){vec2 ripple=waterSlope(wp.xz,t); vec3 n=normalize(vec3(ripple.x,1.,ripple.y));
      vec3 v=normalize(cameraPosition-wp); float fres=pow(1.-max(0.,dot(v,n)),3.);
      float sun=pow(max(0.,dot(reflect(-v,n),normalize(vec3(-.4,.34,-.75)))),35.);
      vec3 c=mix(vec3(.045,.15,.17),vec3(.40,.52,.53),fres)+sun*vec3(.85,.59,.32);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }));
  water.rotation.x=-Math.PI/2; water.position.y=-3; scene.add(water);
  return function update(time,position) {
    water.material.uniforms.t.value=time;
    let t=time%period;
    for(const l of trip) {
      if(t>l.travel+l.wait) {t-=l.travel+l.wait;continue;}
      const f=Math.min(1,t/l.travel);
      train.position.set(mix(l.a[0],l.b[0],f),26.7,mix(l.a[1],l.b[1],f));
      train.rotation.y=l.yaw;break;
    }
    for(const s of signs) s.visible=s.position.distanceToSquared(position)<480**2;
  };
}
