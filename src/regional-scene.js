import * as THREE from 'three';
import { texture,box,batch,beam } from './scene-parts.js';
import { blocksFlight } from './regional-infrastructure.js';
import { asphalt, cement, metal, stone, lamp, groundMaterial, streetMaterials, bridgeSigns, stationAssets, vehicle } from './transit-assets.js';
import { waterSlope } from './water-surface.js';
import { massingRoof } from './massing/collision.js';
import { unit } from './regional-plan.js';
import { requestRegion,cancelRegion } from './regional-stream.js';

const floor=new THREE.PlaneGeometry(unit,unit).rotateX(-Math.PI/2);
const hardware=new THREE.MeshStandardMaterial({roughness:.56,metalness:.31});
const massMaterial=new THREE.MeshStandardMaterial({color:0x9c9b97,roughness:1,metalness:0,flatShading:true});
const shaft=new THREE.CylinderGeometry(.49,.63,1,8);
const cap=new THREE.CylinderGeometry(.5,.24,1,4).rotateY(Math.PI/4);
function deckMesh(spans){
  const position=[],color=[],uv=[],tones=new Map(),groups=[[],[],[]];
  function ribbon(a,b,l,r,y0,y1,tint,index=0){
    if(!tones.has(tint))tones.set(tint,new THREE.Color(tint));
    const c=tones.get(tint),start=position.length/3;
    for(const [p,offset,h] of [[a,l,y0],[b,l,y0],[b,r,y1],[a,r,y1]]){
      position.push(p[0]+p[3]*offset,p[1]+h,p[2]+p[4]*offset);
      color.push(c.r,c.g,c.b);uv.push((Math.abs(l-r)<.01?h:offset)/4,p[5]/4);
    }
    groups[index].push(start,start+1,start+2,start,start+2,start+3);
  }
  for(const {a,b,kind,width} of spans){
    if(kind==='quaywall'){
      ribbon(a,b,-.15,2.85,0,0,'#d8d6c4');ribbon(a,b,-.15,-.15,-3,0,'#a39e89');
      ribbon(a,b,-.22,.26,.14,.14,'#dfd8bd');ribbon(a,b,-.22,-.22,-.18,.14,'#aea693');continue;
    }
    const rail=kind==='skytrain',bridge=kind==='bridge',w=width/2,depth=rail?3:bridge?1.5:1.4;
    if(!bridge)ribbon(a,b,-w,w,0,0,rail?'#c7c7be':'#d1cebf',rail?0:1);
    ribbon(a,b,-w,w,-depth,-depth,'#a5a8a4');
    for(const sign of [-1,1]){
      const edge=sign*w;
      ribbon(a,b,edge,edge,-depth,0,'#c9ccc5');
      ribbon(a,b,edge-sign*.54,edge-sign*.23,0,.76,'#c9c7b8');
      ribbon(a,b,edge-sign*.23,edge,.76,.76,'#ddd8c0');
      ribbon(a,b,edge,edge,0,.76,'#bfbbad');
      // Continuous flanges under the slab and a contrasting service duct at the fascia.
      const web=edge*.73;
      ribbon(a,b,web,web,-depth-1.12,-depth,'#596966',2);
      ribbon(a,b,web-.38,web+.38,-depth-1.12,-depth-1.12,'#788480',2);
      ribbon(a,b,edge+sign*.04,edge+sign*.04,-.8,-.52,rail?'#4f897f':'#a76b47',2);
      if(rail){
        const core=sign*3.9;
        ribbon(a,b,core-.54,core+.54,.62,.62,'#a8b8b2',2);
        ribbon(a,b,core-.54,core-.54,0,.62,'#5d706d',2);ribbon(a,b,core+.54,core+.54,0,.62,'#5d706d',2);
      }else if(!bridge){
        ribbon(a,b,edge-sign*1.05,edge-sign*.86,.035,.035,'#e3dfcb',2);
      }
    }
    if(kind==='expressway'){
      for(const offset of [-.15,.15])ribbon(a,b,offset-.065,offset+.065,.04,.04,'#e4b86d',2);
      // Derive dash phase from route chainage, including at curved spans and streamed cuts.
      const span=b[5]-a[5],point=d=>a.map((v,i)=>THREE.MathUtils.lerp(v,b[i],(d-a[5])/span));
      for(let d=Math.floor(a[5]/13)*13;d<b[5];d+=13){
        const lo=Math.max(a[5],d),hi=Math.min(b[5],d+4.8);if(hi<=lo)continue;
        const start=point(lo),end=point(hi);
        for(const off of [-5,5])ribbon(start,end,off-.10,off+.10,.05,.05,'#e6e3d5',2);
      }
    }
  }
  const g=new THREE.BufferGeometry(),indices=[];
  for(const [i,faces] of groups.entries())if(faces.length){
    g.addGroup(indices.length,faces.length,i);for(const index of faces)indices.push(index);
  }
  g.setIndex(indices);g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();return new THREE.Mesh(g,[cement,asphalt,metal]);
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
    const group=new THREE.Group(),map=new THREE.Texture(data.bitmap);map.needsUpdate=true;
    map.repeat.y=-1;map.offset.y=1;map.anisotropy=4;
    const soil=groundMaterial(map);
    const ground=new THREE.Mesh(floor,soil);ground.position.set(unit/2,0,unit/2);group.add(ground);
    const roadMaterials=data.street.index.length?streetMaterials(map,unit):[];
    if(roadMaterials.length){
      const g=new THREE.BufferGeometry(),points=data.street.position;
      const uv=new Float32Array(points.length/3*2);
      for(let i=0,j=0;i<points.length;i+=3){uv[j++]=points[i]/4;uv[j++]=points[i+2]/4;}
      g.setAttribute('position',new THREE.BufferAttribute(points,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
      g.setIndex(new THREE.BufferAttribute(data.street.index,1));
      for(const group of data.street.groups)g.addGroup(...group);
      g.computeVertexNormals();group.add(new THREE.Mesh(g,roadMaterials));
    }
    tile.masses=data.buildings.map(cluster=>{
      const mesh=positions=>{
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.BufferAttribute(positions,3));
        const m=new THREE.Mesh(g,massMaterial);group.add(m);return m;
      };
      const near=mesh(cluster.near),far=mesh(cluster.far);
      // Meshes own the transferred attributes; collision retains only plate outlines and bounds.
      delete cluster.near;delete cluster.far;
      return {...cluster,near,far};
    });
    checkArrival=true;
    if(data.spans.length)group.add(deckMesh(data.spans));
    const pillars=[],columns=[],caps=[],steel=[];
    for(const {a,b,w,kind} of data.braces){
      const cable=kind==='stay';
      beam(cable?steel:pillars,...a,...b,w,w,cable?'#d5dad5':kind==='strut'?'#abb2a6':'#e1dccc');
    }
    for(const [x,h,z,w,yaw] of data.supports){
      const head=Math.min(2.4,h*.27),foot=Math.min(.9,h*.18),stem=h-head-foot;
      columns.push([x,foot+stem/2,z,w*1.65,stem,w*1.84,yaw,'#dbd9c9']);
      caps.push([x,h-head/2,z,w*6.6,head,w*2.35,yaw,'#d8d5c7']);
      pillars.push([x,foot/2,z,w*2.0,foot,w*2.25,yaw,'#a5a89b']);
      for(const sign of [-1,1]){
        const u=sign*w*1.63;
        steel.push([x+Math.cos(yaw)*u,h-.16,z-Math.sin(yaw)*u,.93,.45,1.38,yaw,'#454e4e']);
      }
    }
    bridgeSigns(group,data.signs,steel);
    stationAssets(group,data.stations,pillars,steel);
    batch(group,box,stone,pillars);batch(group,shaft,stone,columns);batch(group,cap,stone,caps);
    batch(group,box,hardware,steel);
    batch(group,lamp,metal,data.lamps.map(([x,y,z,yaw])=>[x,y,z,1,1,1,yaw]));
    tile.group=group;tile.collision=data;tile.trains=data.trains;
    for(const route of data.trains){
      if(!fleet.has(route.id))fleet.set(route.id,{route,group:vehicle(scene),users:0});
      fleet.get(route.id).users++;
    }
    tile.dispose=()=>{
      for(const route of tile.trains){
        const train=fleet.get(route.id);
        if(--train.users===0){train.group.removeFromParent();fleet.delete(route.id);}
      }
      group.removeFromParent();group.traverse(o=>{if(o.isInstancedMesh)o.dispose();else if(o.geometry && o.geometry!==floor)o.geometry.dispose();});
      for(const material of roadMaterials)material.dispose();
      soil.dispose();map.dispose();data.bitmap.close();
    };
    group.position.set(tile.x*unit-origin.x,0,tile.z*unit-origin.z);scene.add(group);
  }
  let prevX,prevZ,lastPosition,checkArrival=true;
  function roofAt(x,z,y=-Infinity,margin=4){
    let roof=0;
    // The centroid owns the mesh even when the building crosses a tile seam.
    const cx=Math.floor(x/unit),cz=Math.floor(z/unit);
    for(let i=cx-1;i<=cx+1;i++)for(let j=cz-1;j<=cz+1;j++){
      const t=tiles.get('tile/'+i+'/'+j);
      if(!t?.masses)continue;
      const lx=x-i*unit,lz=z-j*unit;
      for(const c of t.masses){
        if(lx<c.minX-margin || lx>c.maxX+margin || lz<c.minZ-margin || lz>c.maxZ+margin)continue;
        roof=Math.max(roof,massingRoof(c.blocks,lx,lz,y,margin));
      }
    }
    return roof;
  }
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
    if(checkArrival || p!==lastPosition){
      const roof=roofAt(p.x,p.z,p.y);
      if(roof)p.y=Math.max(p.y,roof+10);
      checkArrival=false;lastPosition=p;
    }
    for(const t of tiles.values())for(const c of t.masses??[]){
      const distance=Math.hypot(t.x*unit+c.cx-p.x,t.z*unit+c.cz-p.z);
      const detailed=distance<(c.near.visible?560:500);
      c.near.visible=detailed;c.far.visible=!detailed;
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
      group.translateX(3.9);
      const tx=Math.floor((group.position.x+origin.x)/unit),tz=Math.floor((group.position.z+origin.z)/unit);
      group.visible=Boolean(tiles.get('tile/'+tx+'/'+tz)?.group);
    }
  }
  update.roofAt=roofAt;
  update.blocked=p=>{
    if(roofAt(p.x,p.z,p.y))return true;
    const x=Math.floor(p.x/unit),z=Math.floor(p.z/unit);
    if(!tiles.get('tile/'+x+'/'+z)?.collision)return true;
    if(p.y>=90)return false;
    for(let i=Math.floor((p.x-36)/unit);i<=Math.floor((p.x+36)/unit);i++){
      for(let j=Math.floor((p.z-36)/unit);j<=Math.floor((p.z+36)/unit);j++){
        const data=tiles.get('tile/'+i+'/'+j)?.collision;
        if(data && blocksFlight(data,p.x-i*unit,p.y,p.z-j*unit))return true;
      }
    }
    return false;
  };
  return update;
}
