import * as THREE from 'three';
import { texture,box,batch,beam } from './scene-parts.js';
import { blocksFlight } from './regional-infrastructure.js';
import gravelUrl from './assets/ground/gravel-color.jpg';
import { waterSlope } from './water-surface.js';
import { unit } from './regional-plan.js';
import { requestRegion,cancelRegion } from './regional-stream.js';

const floor=new THREE.PlaneGeometry(unit,unit).rotateX(-Math.PI/2);
const concrete=new THREE.MeshStandardMaterial({roughness:.9});
const paint=new THREE.MeshBasicMaterial();
function grain(){
  const size=64,data=new Uint8Array(size*size*4);
  let seed=41;
  for(let i=0;i<data.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data.fill(193+Math.floor(seed/4294967296*62),i,i+3);data[i+3]=255;
  }
  const map=new THREE.DataTexture(data,size,size);map.wrapS=map.wrapT=THREE.RepeatWrapping;map.generateMipmaps=true;
  map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.needsUpdate=true;return map;
}
const grainMap=grain();
const aggregate=new THREE.TextureLoader().load(gravelUrl);
aggregate.wrapS=aggregate.wrapT=THREE.RepeatWrapping;aggregate.anisotropy=4;
const deckMaterial=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,map:grainMap,roughness:.88});
function deckMesh(spans){
  const position=[],color=[],uv=[];
  const tones=new Map();
  function ribbon(a,b,left,right,y0,y1,tint){
    if(!tones.has(tint))tones.set(tint,new THREE.Color(tint));
    const c=tones.get(tint);
    for(const [p,s,h] of [[a,left,y0],[b,right,y1],[b,left,y0],[a,left,y0],[a,right,y1],[b,right,y1]]){
      position.push(p[0]+p[3]*s,p[1]+h,p[2]+p[4]*s);color.push(c.r,c.g,c.b);uv.push(s/3,p[5]/3);
    }
  }
  for(const {a,b,kind,width} of spans){
    const rail=kind==='skytrain',bridge=kind==='bridge',w=width/2,depth=rail?3:bridge?1.5:1.4;
    ribbon(a,b,-w,w,0,0,rail?'#899996':'#545d60');
    ribbon(a,b,-w,w,-depth,-depth,'#687275');
    for(const sign of [-1,1]){
      const edge=sign*w;
      ribbon(a,b,edge,edge,-depth,0,'#879293');
      ribbon(a,b,edge-sign*.22,edge,.72,.72,rail?'#85c6b2':'#cfb79a');
      ribbon(a,b,edge,edge,0,.72,'#919d99');
      if(rail){
        const beam=sign*3.9;
        ribbon(a,b,beam-.42,beam+.42,.42,.42,'#b9cbc3');
        ribbon(a,b,beam-.42,beam-.42,0,.42,'#647878');ribbon(a,b,beam+.42,beam+.42,0,.42,'#647878');
      }else{
        ribbon(a,b,edge-sign*1.05,edge-sign*.82,.04,.04,'#f4ead0');
      }
    }
    if(!rail && !bridge){
      ribbon(a,b,-.26,-.07,.045,.045,'#e7c780');ribbon(a,b,.07,.26,.045,.045,'#e7c780');
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();return new THREE.Mesh(g,deckMaterial);
}
function vehicle(scene){
  const g=new THREE.Group(),body=[],glass=[];
  for(const dz of [-8,8]){
    body.push([0,0,dz,3.8,2.8,15.5,0,'#dcded2'],[0,-1.1,dz,3.9,.27,15.6,0,'#5f917f']);
    glass.push([0,.34,dz,3.85,.94,15.1,0,'#38515b']);
  }
  glass.push([0,-.1,15.8,2.6,.22,.13,0,'#ffedaa']);
  batch(g,box,concrete,body);batch(g,box,paint,glass);scene.add(g);return g;
}
export function createRegionalCity(scene,origin){
  const tiles=new Map(),fleet=new Map();
  const sky=texture(32,512,ctx=>{
    const g=ctx.createLinearGradient(0,0,0,512);
    for(const [t,c] of [[0,'#6298b0'],[.40,'#a4c0c4'],[.51,'#ead6b8'],[.63,'#a1b5b5'],[1,'#577479']])g.addColorStop(t,c);
    ctx.fillStyle=g;ctx.fillRect(0,0,32,512);
  });
  sky.mapping=THREE.EquirectangularReflectionMapping;scene.background=sky;scene.fog=new THREE.Fog('#b8c9c8',220,1300);
  const water=new THREE.Mesh(new THREE.PlaneGeometry(18000,18000),new THREE.ShaderMaterial({
    uniforms:{clock:{value:0}},vertexShader:'varying vec3 wp;void main(){vec4 p=modelMatrix*vec4(position,1.);wp=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader:`uniform float clock;varying vec3 wp;${waterSlope}
    void main(){vec2 s=waterSlope(wp.xz,clock);vec3 n=normalize(vec3(s.x,1.,s.y));vec3 v=normalize(cameraPosition-wp);
    float fres=pow(1.-max(dot(v,n),0.),3.),glint=pow(max(dot(reflect(-v,n),normalize(vec3(-.4,.38,-.65))),0.),48.)*.63;
    vec3 c=mix(vec3(.035,.14,.16),vec3(.20,.32,.34),fres*.73)+vec3(.72,.56,.35)*glint;
    c=mix(vec3(.48,.58,.58),c,1.-smoothstep(220.,1300.,length(cameraPosition-wp)));gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`}));
  water.rotation.x=-Math.PI/2;water.position.y=-1.5;scene.add(water);
  function install(tile,data){
    const group=new THREE.Group(),map=new THREE.Texture(data.bitmap);map.colorSpace=THREE.SRGBColorSpace;map.needsUpdate=true;
    map.repeat.y=-1;map.offset.y=1;map.anisotropy=4;
    const soil=new THREE.MeshLambertMaterial({map,alphaTest:.45});
    soil.onBeforeCompile=s=>{
      s.uniforms.grainMap={value:aggregate};s.fragmentShader='uniform sampler2D grainMap;\n'+s.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\n diffuseColor.rgb *= .60 + .56 * texture2D(grainMap,vMapUv*80.).rgb;');
    };
    const ground=new THREE.Mesh(floor,soil);ground.position.set(unit/2,0,unit/2);group.add(ground);
    if(data.spans.length)group.add(deckMesh(data.spans));
    const pillars=[],trim=[];
    for(const {a,b,w,kind} of data.braces)beam(kind==='stay'?trim:pillars,...a,...b,w,w,kind==='stay'?'#c9d3cc':'#778d8d');
    for(const [x,h,z,w] of data.supports){
      pillars.push([x,h/2,z,w,h,w*1.4,0,'#909a99'],[x,1,z,w+1.3,2,w*1.4+1.5,0,'#768485']);
    }
    for(const [x,z,yaw] of data.stations){
      const off=6.6,px=x+Math.cos(yaw)*off,pz=z-Math.sin(yaw)*off;
      pillars.push([px,38.9,pz,4.2,.9,37,yaw,'#c2c1ac'],[px,42.9,pz,4.8,.36,29,yaw,'#75938b']);
      for(const s of [-11,0,11])pillars.push([px+Math.sin(yaw)*s,40.8,pz+Math.cos(yaw)*s,.24,3.8,.24,yaw,'#889a92']);
      trim.push([px-Math.cos(yaw)*1.7,39.39,pz+Math.sin(yaw)*1.7,.28,.06,36,yaw,'#eacb7f']);
    }
    batch(group,box,concrete,pillars);batch(group,box,paint,trim);
    tile.group=group;tile.collision={spans:data.spans,supports:data.supports,stations:data.stations,braces:data.braces};tile.trains=data.trains;
    for(const route of data.trains){
      if(!fleet.has(route.id))fleet.set(route.id,{route,group:vehicle(scene),users:0});
      fleet.get(route.id).users++;
    }
    tile.dispose=()=>{
      for(const route of tile.trains){
        const train=fleet.get(route.id);
        if(--train.users===0){train.group.removeFromParent();train.group.traverse(o=>{if(o.isInstancedMesh)o.dispose();});fleet.delete(route.id);}
      }
      group.removeFromParent();group.traverse(o=>{if(o.isInstancedMesh)o.dispose();else if(o.geometry && o.geometry!==floor)o.geometry.dispose();});
      soil.dispose();map.dispose();data.bitmap.close();
    };
    group.position.set(tile.x*unit-origin.x,0,tile.z*unit-origin.z);scene.add(group);
  }
  let prevX,prevZ;
  function update(time,p){
    const cx=Math.floor(p.x/unit),cz=Math.floor(p.z/unit);
    if(cx!==prevX || cz!==prevZ){
      prevX=cx;prevZ=cz;origin.set(cx*unit,0,cz*unit);
      const missing=[];
      for(const [key,t] of tiles){
        if(Math.abs(t.x-cx)>2 || Math.abs(t.z-cz)>2){cancelRegion(key);t.dispose?.();tiles.delete(key);}
        else t.group?.position.set(t.x*unit-origin.x,0,t.z*unit-origin.z);
      }
      for(let x=cx-2;x<=cx+2;x++)for(let z=cz-2;z<=cz+2;z++){
        const key='tile/'+x+'/'+z;
        if(!tiles.has(key))missing.push({x,z,key,d:Math.hypot(x+.5-p.x/unit,z+.5-p.z/unit)});
      }
      for(const t of missing.sort((a,b)=>a.d-b.d)){
        tiles.set(t.key,t);requestRegion(t.key,{type:'tile',x:t.x,z:t.z,width:768,height:768},t.d,data=>install(t,data));
      }
    }
    water.material.uniforms.clock.value=time;
    for(const {route,group} of fleet.values()){
      // Each section takes one common period, including station dwell, so trains pass continuously across seams.
      const [strip,,lane]=route.id.split('/').map(Number),period=350,dwell=4;
      let seconds=((time+(strip*.37+lane*.59)*period)%period+period)%period;
      const speed=route.length/(period-route.stops.length*dwell);
      for(const stop of route.stops){
        const arrival=stop/speed;
        if(seconds<arrival)break;
        seconds-=Math.min(dwell,seconds-arrival);
      }
      const d=Math.min(route.length,seconds*speed);
      const i=Math.max(1,route.chain.findIndex(n=>n>=d)),a=route.points[i-1],b=route.points[i];
      const t=(d-route.chain[i-1])/(route.chain[i]-route.chain[i-1]);
      group.position.set((a[0]+(b[0]-a[0])*t)*unit-origin.x,40.5,(a[1]+(b[1]-a[1])*t)*unit-origin.z);
      group.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1]);
      const tx=Math.floor((group.position.x+origin.x)/unit),tz=Math.floor((group.position.z+origin.z)/unit);
      group.visible=Boolean(tiles.get('tile/'+tx+'/'+tz)?.group);
    }
  }
  update.blocked=p=>{
    if(p.y>=90)return false;
    const x=Math.floor(p.x/unit),z=Math.floor(p.z/unit);
    if(!tiles.get('tile/'+x+'/'+z)?.collision)return true;
    for(let i=Math.floor((p.x-26)/unit);i<=Math.floor((p.x+26)/unit);i++){
      for(let j=Math.floor((p.z-26)/unit);j<=Math.floor((p.z+26)/unit);j++){
        const data=tiles.get('tile/'+i+'/'+j)?.collision;
        if(data && blocksFlight(data,p.x-i*unit,p.y,p.z-j*unit))return true;
      }
    }
    return false;
  };
  return update;
}
