import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { batch, texture } from './scene-parts.js';
import asphaltColor from './assets/ground/asphalt-color.jpg';
import asphaltNormal from './assets/ground/asphalt-normal.jpg';
import asphaltRough from './assets/ground/asphalt-rough.jpg';
import pavingColor from './assets/ground/pavers-color.jpg';
import pavingNormal from './assets/ground/pavers-normal.jpg';
import gravelColor from './assets/ground/gravel-color.jpg';
import yardColor from './assets/transit/yard-color.jpg';
import grassColor from './assets/ground/turf.webp';
import pierColor from './assets/transit/pier-color.jpg';
import pierNormal from './assets/transit/pier-normal.jpg';
import roofColor from './assets/transit/roof-color.jpg';
import roofNormal from './assets/transit/roof-normal.jpg';
import cabinetUrl from './assets/transit/utility-cabinet.glb?url';

const loader=new THREE.TextureLoader();
function scan(url,color=false){
  const t=loader.load(url);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;
  if(color)t.colorSpace=THREE.SRGBColorSpace;
  return t;
}
export const asphalt=new THREE.MeshStandardMaterial({
  map:scan(asphaltColor,true),normalMap:scan(asphaltNormal),normalScale:new THREE.Vector2(.48,.48),
  roughnessMap:scan(asphaltRough),roughness:.91,side:THREE.DoubleSide,vertexColors:true,
});
export const cement=new THREE.MeshStandardMaterial({
  map:scan(pierColor,true),normalMap:scan(pierNormal),normalScale:new THREE.Vector2(.52,.52),
  roughness:.89,side:THREE.DoubleSide,vertexColors:true,
});
export const metal=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.54,metalness:.28,side:THREE.DoubleSide});
export const stone=cement.clone();
stone.vertexColors=false;
// A stretched pier still has metre-scale formwork. Project in object space so its grain turns with it.
stone.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
    vec3 size=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    vec3 p=position*size;
    vec2 wallUv=abs(normal.y)>.7?p.xz:abs(normal.x)>.7?p.zy:p.xy;
    vMapUv=vNormalMapUv=wallUv/3.2;
  `);
};
const pavers=scan(pavingColor,true),gravel=scan(gravelColor,true),turf=scan(grassColor,true),yard=scan(yardColor,true);
const streetFinishes=[
  asphalt.clone(),new THREE.MeshStandardMaterial({map:pavers,normalMap:scan(pavingNormal),normalScale:new THREE.Vector2(.48,.48),roughness:.88}),
  new THREE.MeshStandardMaterial({color:'#a6a39b',roughness:.9}),
  new THREE.MeshLambertMaterial({color:'#d6b065'}),new THREE.MeshLambertMaterial({color:'#e4e1ce'}),
];
streetFinishes[0].vertexColors=false;
export function streetMaterials(mask,unit){
  return streetFinishes.map((finish,i)=>{
    const m=finish.clone();m.side=THREE.DoubleSide;
    if(i>=3){m.polygonOffset=true;m.polygonOffsetFactor=-1;m.polygonOffsetUnits=-1;}
    // Use the same overhead-deck shadow as the adjacent terrain at the exact world position.
    m.customProgramCacheKey=()=>'regional-street-'+i;
    m.onBeforeCompile=s=>{
      s.uniforms.groundMask={value:mask};
      s.vertexShader='varying vec2 groundUv;\n'+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n groundUv=position.xz/'+unit.toFixed(1)+';');
      s.fragmentShader='varying vec2 groundUv; uniform sampler2D groundMask;\n'+s.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        ${i<2?'float grey=dot(diffuseColor.rgb,vec3(.21,.72,.07)); diffuseColor.rgb=mix(vec3(grey),diffuseColor.rgb,.33);':''}
        ${i===1?'diffuseColor.rgb*=1.58;':''}
        float coverage=texture2D(groundMask,groundUv).a;
        if(coverage>.42) diffuseColor.rgb*=mix(.43,1.,smoothstep(.60,1.,coverage));
      `);
    };
    return m;
  });
}
export function groundMaterial(mask){
  const m=new THREE.MeshLambertMaterial({map:mask,alphaTest:.4});
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{pavers:{value:pavers},gravel:{value:gravel},yard:{value:yard},turf:{value:turf}});
    s.fragmentShader='uniform sampler2D pavers,gravel,yard,turf;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      vec4 weights=texture2D(map,vMapUv);
      vec2 uv=vMapUv*80.;
      vec3 aggregate=texture2D(gravel,uv).rgb;
      vec3 lawn=texture2D(turf,uv*2.).rgb;
      vec3 earth=texture2D(yard,uv*.125).rgb;
      earth=mix(earth,texture2D(yard,vec2(-uv.y,uv.x)*.0625).rgb,.42);
      float grit=dot(aggregate,vec3(.21,.72,.07));
      float soil=dot(earth,vec3(.21,.72,.07));
      vec3 base=mix((vec3(soil)*.77+earth*.23)*(.52+grit*1.2)+aggregate*.79,lawn*1.24,weights.b);
      base=mix(base,texture2D(pavers,uv*2.).rgb,weights.g);
      float patina=texture2D(gravel,uv*.125).g;
      diffuseColor.rgb*=base*(.83+patina*.67)*mix(.43,1.,smoothstep(.60,1.,weights.a));
      diffuseColor.a*=weights.a;
    `);
  };
  return m;
}

// Model the fixtures once. Streamed squares instance the complete asset.
function part(geometry,color,x=0,y=0,z=0,rotation=0){
  const g=geometry.index?geometry.toNonIndexed():geometry;
  g.rotateZ(rotation);g.translate(x,y,z);
  const c=new THREE.Color(color),rgb=new Float32Array(g.attributes.position.count*3);
  for(let i=0;i<rgb.length;i+=3)c.toArray(rgb,i);
  g.setAttribute('color',new THREE.BufferAttribute(rgb,3));return g;
}
function panel(w,h,d,color,x,y,z){return part(new THREE.BoxGeometry(w,h,d),color,x,y,z);}
const pole='#506369',trim='#9ba9a9',dark='#24353b',ivory='#dfdacf',jade='#298578';
const arm=part(new THREE.CylinderGeometry(.075,.13,2.2,8),pole);
arm.rotateX(.99).translate(0,7.43,.91);
export const lamp=mergeGeometries([
  part(new THREE.CylinderGeometry(.33,.43,.42,8),trim,0,.21),
  part(new THREE.CylinderGeometry(.21,.3,1.35,8),dark,0,.98),
  part(new THREE.CylinderGeometry(.09,.17,6.0,8),pole,0,4.15),arm,
  panel(.55,.20,1.4,dark,0,7.99,2.1),panel(.46,.06,1.16,'#ffe7b4',0,7.87,2.1),
]);

// Cross-sections taper the driving cabs and rake the windshields into the roof.
function car(){
  const positions=[],colors=[],uv=[];
  function face(a,b,c,d,color){
    const tint=new THREE.Color(color);
    for(const p of [a,b,c,a,c,d]){positions.push(...p);colors.push(tint.r,tint.g,tint.b);uv.push(0,0);}
  }
  const sections=[[-7.84,.62,.26],[-7.42,.89,.72],[-6.32,1,1],[6.32,1,1],[7.42,.89,.72],[7.84,.62,.26]];
  const cross=[[0,-1.38],[1.46,-1.38],[1.89,-.94],[1.93,-.37],[1.89,.77],[1.49,1.38],[-1.49,1.38],[-1.89,.77],[-1.93,-.37],[-1.89,-.94],[-1.46,-1.38]];
  const rings=sections.map(([z,w,h])=>cross.map(([x,y])=>[x*w,y>0?y*h:y,z]));
  const coats=[dark,dark,jade,ivory,ivory,'#b9c3c1',ivory,ivory,jade,dark,dark];
  for(let i=1;i<rings.length;i++)for(let j=0;j<cross.length;j++){
    const k=(j+1)%cross.length;
    const glass=(i===1 || i===5) && j>=3 && j<=7;
    face(rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j],glass?'#17373f':coats[j]);
  }
  for(const ring of [rings[0],rings.at(-1)])for(let i=1;i<ring.length-1;i++)face(ring[0],ring[i],ring[i+1],ring[0],dark);
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();
  const pieces=[g,panel(1.65,.24,4.4,'#68777a',0,1.49,0)];
  for(let z=-1.6;z<=1.6;z+=.48)pieces.push(panel(1.25,.06,.17,dark,0,1.63,z));
  for(const sign of [-1,1]){
    for(const z of [-5.2,-1.9,0,1.9,5.2])pieces.push(panel(.09,.77,1.48,'#244950',sign*1.91,.28,z));
    for(const z of [-3.52,3.52]){
      pieces.push(panel(.08,1.8,1.26,'#728b8a',sign*1.94,-.08,z));
      for(const dz of [-.3,.3])pieces.push(panel(.09,.65,.46,'#203d45',sign*1.96,.29,z+dz));
    }
    for(const z of [-7.72,7.72])pieces.push(panel(.43,.13,.25,'#fff2b4',sign*.93,-.46,z));
  }
  return mergeGeometries(pieces);
}
const carriage=car();
const trainBody=mergeGeometries([carriage.clone().translate(0,0,-8),carriage.clone().translate(0,0,8),
  panel(2.75,1.95,1.1,dark,0,-.16,0)]);
export function vehicle(scene){
  const train=new THREE.Mesh(trainBody,metal);scene.add(train);return train;
}

const roofMaterial=new THREE.MeshStandardMaterial({map:scan(roofColor,true),normalMap:scan(roofNormal),
  roughness:.67,metalness:.21,side:THREE.DoubleSide});
const roofParts=[];
for(const sign of [-1,1]){
  const sheet=new THREE.BoxGeometry(2.74,.17,34);
  const uv=sheet.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*2,uv.getY(i)*19);
  roofParts.push(sheet.rotateZ(sign*.18).translate(sign*1.34,.24,0));
}
const roof=mergeGeometries(roofParts);
const board=texture(512,96,ctx=>{
  ctx.fillStyle='#193c40';ctx.fillRect(0,0,512,96);ctx.fillStyle='#69d3b7';ctx.fillRect(0,0,13,96);
  ctx.font='bold 44px sans-serif';ctx.fillStyle='#f8ead1';ctx.fillText('MERIDIAN',28,53);
  ctx.font='19px sans-serif';ctx.fillText('SKYTRAIN    /    PLATFORM 01',30,80);
  ctx.font='bold 53px sans-serif';ctx.fillText('01',418,65);
});
const boardMaterial=new THREE.MeshBasicMaterial({map:board});
const signGeometry=new THREE.BoxGeometry(1,1,1);
const wayfinding=texture(640,160,ctx=>{
  ctx.fillStyle='#244943';ctx.fillRect(0,0,640,160);
  ctx.strokeStyle='#e1dfc4';ctx.lineWidth=4;ctx.strokeRect(5,5,630,150);
  ctx.fillStyle='#eedca7';ctx.font='bold 21px sans-serif';ctx.fillText('MERIDIAN   /   EXPRESSWAY',29,44);
  ctx.fillStyle='#f7f4df';ctx.font='bold 49px sans-serif';ctx.fillText('River crossing',27,106);
  ctx.font='bold 66px sans-serif';ctx.fillText('↑   ↑',471,112);
});
const roadSign=new THREE.MeshBasicMaterial({map:wayfinding});
export function bridgeSigns(group,signs,steel){
  const boards=[];
  for(const [x,y,z,yaw] of signs){
    const cs=Math.cos(yaw),sn=Math.sin(yaw);
    const add=(list,u,h,v,w,t,d,color)=>list.push([x+cs*u+sn*v,y+h,z-sn*u+cs*v,w,t,d,yaw,color]);
    add(steel,0,3.9,0,.38,7.8,.42,pole);add(steel,0,.16,0,.72,.32,.72,trim);
    for(const h of [7,7.9])add(steel,3.7,h,0,7.7,.16,.24,trim);
    for(const u of [1,3,5,7])add(steel,u,7.46,0,.11,.92,.20,pole);
    add(boards,4.4,7.50,.22,7.2,1.80,.10);
  }
  batch(group,signGeometry,roadSign,boards);
}
// The CC0 service cabinet is shared by all platforms, including after a tile has streamed out.
let cabinet;
export function stationAssets(group,stations,pillars,steel){
  if(!stations.length)return;
  const roofs=[],signs=[],cabinets=[];
  for(const [x,z,yaw,lift] of stations){
    const cs=Math.cos(yaw),sn=Math.sin(yaw);
    const at=(u,v)=>[x+cs*u+sn*v,z-sn*u+cs*v];
    function item(out,u,y,v,w,h,d,color,angle=yaw){
      const [px,pz]=at(u,v);out.push([px,y,pz,w,h,d,angle,color]);
    }
    item(pillars,8.25,38.94,0,4.7,.94,37,'#e7e4d5');
    item(steel,6.13,39.43,0,.30,.04,36,'#f3c56b');
    if(lift){
      item(pillars,12.2,21,0,3.3,42,4.3,'#d5d2c5');
      item(pillars,11.2,38.94,0,3,.94,4.6,'#e7e4d5');
      item(steel,13.89,21,0,.11,41.5,3.2,'#3b6869');
      for(let h=3;h<42;h+=4)item(steel,13.97,h,0,.18,.18,3.45,trim);
      for(const h of [1.25,40.65])item(steel,12.2,h,2.17,1.8,2.5,.12,dark);
      item(steel,12.2,42.25,0,3.56,.5,4.55,jade);
    }
    item(roofs,8.25,43.25,0,1,1,1);
    for(const v of [-14,-7,0,7,14]){
      item(steel,9.85,41.23,v,.18,3.7,.25,pole);
      item(steel,8.25,43.22,v,4.9,.24,.26,trim);
    }
    item(steel,10.4,40.51,0,.10,.12,35,pole);
    for(const v of [-11,9]){
      item(steel,9.48,39.96,v,.58,.18,3.15,'#b29076');
      for(const d of [-1,1])item(steel,9.48,39.7,v+d,.25,.53,.33,pole);
    }
    item(signs,8.3,42.50,0,4.1,.77,.13);
    item(cabinets,9.6,39.41,-15.6,1,1,1);
  }
  batch(group,roof,roofMaterial,roofs);batch(group,signGeometry,boardMaterial,signs);
  cabinet??=new GLTFLoader().loadAsync(cabinetUrl).then(result=>result.scene.children[0]).catch(e=>{console.error('Station cabinet load failed',e);return null;});
  cabinet.then(mesh=>{if(mesh && group.parent)batch(group,mesh.geometry,mesh.material,cabinets);});
}
