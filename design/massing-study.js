import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {buildSlabBridges} from '../src/massing/bridges.js';
import {generateBuildingSpec} from '../src/massing/styles.js';
import {TRIANGLE_BUDGET, validateSpec} from '../src/massing/core.js';
import {buildBuildingGeometry} from '../src/massing/geometry.js';
import {districtBuildings} from '../src/regional-buildings.js';
import {cell, plan, unit} from '../src/regional-plan.js';

const seed=72;
const material=new THREE.MeshStandardMaterial({color:0xaaa9a1,roughness:1,metalness:0});
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFShadowMap;
renderer.setClearColor(0xe4e9e6);
const scene=new THREE.Scene(), group=new THREE.Group();
const key=new THREE.DirectionalLight(0xffffff,2.5);
key.castShadow=true;
key.shadow.mapSize.set(2048,2048);
key.shadow.normalBias=.04;
scene.add(group,key,key.target,new THREE.HemisphereLight(0xf4f4f2,0xb6b4ac,1.15));
const floor=new THREE.Mesh(new THREE.PlaneGeometry(100000,100000),new THREE.MeshStandardMaterial({color:0xd3d4cc,roughness:1}));
floor.rotation.x=-Math.PI/2;floor.position.y=-.18;floor.receiveShadow=true;scene.add(floor);
const camera=new THREE.PerspectiveCamera();
function mesh(geometry){
  const obj=new THREE.Mesh(geometry,material);
  obj.castShadow=true;obj.receiveShadow=true;return obj;
}
function setLighting(target,radius) {
  key.target.position.copy(target);
  key.position.copy(target).addScaledVector(new THREE.Vector3(-.72,1.25,.65),radius*2);
  Object.assign(key.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius,near:1,far:radius*7});
  key.shadow.camera.updateProjectionMatrix();
}
const profiles=[
  ['Corporate',2,62,54],['Upper residential',6,34,50],['Riverfront',10,38,56],
  ['Slums',3,18,24],['Mass housing',4,22,90],['Industrial',5,78,72],['Docklands',9,72,80],
  ['Japantown',0,18,30],['Chinatown',1,15,28],['Entertainment',7,35,38],['Tech bazaar',8,21,27]
];
function fixture(district,w,d,index){
  const cut=index%3===1?.23:0;
  const points=[[-w/2,-d/2],[w/2-w*cut,-d/2],...(cut?[[w/2,-d/2+d*cut]]:[]),[w/2,d/2],[-w/2,d/2]];
  let area=0,cx=0,cz=0;
  for(let i=0;i<points.length;i++){
    const [x,z]=points[i],[u,v]=points[(i+1)%points.length],a=x*v-u*z;
    area+=a;cx+=(x+u)*a;cz+=(z+v)*a;
  }
  for(const p of points){p[0]-=cx/(3*area);p[1]-=cz/(3*area);}
  return {id:'study/'+district+'/'+index,district,points,frontage:points.slice(-2),
    waterDirection:district===10||district===9?[0,1]:null,density:[.42,.78,.62][index%3]};
}
const white='#f6f5f0',dark='#20272a';
const sheet=document.querySelector('#sheet'),cw=400,ch=205,row=ch+39,margin=16;
sheet.width=margin*2+3*cw+12;sheet.height=100+row*profiles.length;
const ctx=sheet.getContext('2d');
ctx.fillStyle=white;ctx.fillRect(0,0,sheet.width,sheet.height);
function label(text,x,y,size=18,bold=false){
  ctx.font=(bold?'600 ':'')+size+'px system-ui, sans-serif';ctx.fillStyle=dark;ctx.fillText(text,x,y);
}
label('Meridian City · Building massing',margin,33,26,true);
label('Fixed lots · identical matte material and lighting · seed 72',margin,58,15);
for(const [i,labelText] of ['Street level','Mid altitude','Far distance · proxy'].entries())
  label(labelText,margin+i*(cw+6),88,17,true);
const med=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
const triangles=geo=>(geo.index?.count??geo.attributes.position.count)/3;
const rows=[],failures=[],allSpecs=[],allBuilds=[];
for(const [r,[name,district,w,d]] of profiles.entries()){
  const near=new THREE.Group(),far=new THREE.Group(),slabs=[];
  for(let i=0;i<3;i++){
    const lot=fixture(district,w,d,i),spec=generateBuildingSpec(seed,lot);
    const center=[(i-1)*(w+5),i===1?d*.15:0];
    if(district===4)slabs.push({lot,spec,center,row:0});
    for(const [g,lod] of [[near,false],[far,true]]){
      const obj=mesh(buildBuildingGeometry(spec,lod));
      obj.position.set(center[0],0,center[1]);g.add(obj);
    }
  }
  for(const bridge of buildSlabBridges(slabs,[],unit))for(const [g,lod] of [[near,false],[far,true]]){
    const obj=mesh(buildBuildingGeometry(bridge.spec,lod));obj.position.set(bridge.center[0],0,bridge.center[1]);g.add(obj);
  }
  const bounds=new THREE.Box3().setFromObject(near),size=bounds.getSize(new THREE.Vector3());
  const target=bounds.getCenter(new THREE.Vector3()),scale=Math.max(size.x/2.15,size.y,size.z*.65,15);
  setLighting(target,Math.max(size.x,size.z,size.y)*.94);
  renderer.setSize(cw,ch,false);
  camera.aspect=cw/ch;camera.near=.1;camera.far=10000;camera.fov=38;camera.updateProjectionMatrix();
  const y=100+r*row;
  label(name,margin,y+22,19,true);
  for(let view=0;view<3;view++){
    const objects=view===2?far:near;group.add(objects);
    const eye=view===0?[.90,0,1.74]:view===1?[1.12,1.30,1.74]:[1.90,1.75,2.95];
    const focus=target.clone();focus.y=size.y*(view===0?.47:.38);
    camera.position.set(target.x+eye[0]*scale,view===0?2.2:eye[1]*scale,target.z+eye[2]*scale);
    camera.lookAt(focus);
    renderer.render(scene,camera);ctx.drawImage(renderer.domElement,margin+view*(cw+6),y+30);group.remove(objects);
  }
  for(const g of [near,far])for(const obj of g.children)obj.geometry.dispose();
  const specTimes=[],buildTimes=[],counts=[];
  for(let i=0;i<48;i++){
    const lot=fixture(district,w,d,i),repeats=32,start=performance.now();
    let spec;
    for(let n=0;n<repeats;n++)spec=generateBuildingSpec(seed,lot);
    const built=performance.now(),geometries=[];
    for(let n=0;n<repeats;n++)geometries.push(buildBuildingGeometry(spec));
    const end=performance.now();
    specTimes.push((built-start)/repeats);buildTimes.push((end-built)/repeats);counts.push(triangles(geometries[0]));
    for(const geo of geometries)geo.dispose();
    const issues=validateSpec(lot,spec);
    if(issues.length)failures.push({lot:lot.id,issues});
  }
  allSpecs.push(...specTimes);allBuilds.push(...buildTimes);
  rows.push({district:name,specMs:med(specTimes),buildMs:med(buildTimes),peakTriangles:Math.max(...counts),overBudget:counts.filter(x=>x>TRIANGLE_BUDGET).length});
}
const table=document.querySelector('tbody');
for(const row of rows){
  const tr=table.insertRow();for(const [i,v] of Object.values(row).entries()){
    const td=document.createElement(i===0?'th':'td');td.textContent=i===1||i===2?v.toFixed(3):v;tr.append(td);
  }
}
document.querySelector('#summary').textContent='48 fixed lots per district, 32 timings per lot. Near-geometry budget '+TRIANGLE_BUDGET+' triangles per building.';

// This view is built from the same reserved, water-clipped lots streamed into the game.
const wide=document.querySelector('#city');
wide.width=1440;wide.height=810;
const wideCtx=wide.getContext('2d'),positions=[];
function flatTriangle(a,b,c,y){
  positions.push(a[0],y,a[1],b[0],y,b[1],c[0],y,c[1]);
}
function surface(color){
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  positions.length=0;
  const obj=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide}));
  group.add(obj);
}
const left=-5,right=1,top=-5,bottom=2,districts=new Set();
let cityBuildings=0;
for(let i=left;i<=right;i++)for(let j=top;j<=bottom;j++){
  const pieces=[];
  const c=cell(i,j),buildings=districtBuildings(c);
  const bridges=c.type===4?buildSlabBridges(buildings,c.buildingReserves,unit):[];
  for(const {lot,spec,center} of buildings.concat(bridges)){
    const geometry=buildBuildingGeometry(spec);
    geometry.translate(center[0],0,center[1]);pieces.push(geometry);
    if(lot){cityBuildings++;districts.add(lot.district);}
  }
  if(pieces.length){
    group.add(mesh(mergeGeometries(pieces)));for(const g of pieces)g.dispose();
  }
  for(const street of plan.groundChunk(i,j,cell)){
    const [a,b]=[street.a,street.b].map(([x,z])=>[(i+x)*unit,(j+z)*unit]);
    const dx=b[0]-a[0],dz=b[1]-a[1],d=Math.hypot(dx,dz);
    const w=(street.width??.012)*unit/(2*d);
    const p=[a[0]-dz*w,a[1]+dx*w],q=[a[0]+dz*w,a[1]-dx*w],r=[b[0]+dz*w,b[1]-dx*w],s=[b[0]-dz*w,b[1]+dx*w];
    flatTriangle(p,q,r,-.06);flatTriangle(p,r,s,-.06);
  }
}
surface(0x81817d);
for(const zone of plan.water.region(left,top,right+1,bottom+1).water){
  const poly=zone.points.map(([x,z])=>[unit*x,unit*z]);
  for(let k=1;k+1<poly.length;k++)flatTriangle(poly[0],poly[k],poly[k+1],-.04);
}
surface(0x727d80);
camera.aspect=wide.width/wide.height;camera.fov=46;camera.near=1;
camera.position.set(.30*unit,630,-.08*unit);
const target=new THREE.Vector3(-1.68*unit,0,-1.83*unit);
camera.lookAt(target);camera.updateProjectionMatrix();
scene.fog=new THREE.FogExp2(0xe4e9e6,.00034);setLighting(target,2500);
renderer.setSize(wide.width,wide.height,false);renderer.render(scene,camera);
wideCtx.drawImage(renderer.domElement,0,0);
document.querySelector('#status').textContent=failures.length
  ? failures.length+' study lots failed geometric validation. See the console for details.'
  : 'Massing study complete · '+allSpecs.length+' valid benchmark lots';
if(failures.length)console.error(failures);
console.table(rows);
window.studyResult={rows,failures,cityBuildings,districts:districts.size,medianSpecMs:med(allSpecs),medianBuildMs:med(allBuilds),budget:TRIANGLE_BUDGET,lotCount:allSpecs.length};
renderer.dispose();
