import { BufferGeometry, Float32BufferAttribute } from 'three';
import { Earcut } from 'three/src/extras/Earcut.js';

// A cap and each wall get separate vertices to keep the plain volume edges crisp.
export function buildBuildingGeometry(spec,far=false){
  const position=[],index=[];
  for(const v of far?spec.proxy:spec.volumes){
    const bottom=v.footprint,top=v.topFootprint??bottom,n=bottom.length;
    const high=i=>v.topHeights?.[i]??v.y1;
    const cap=(ring,upper)=>{
      const start=position.length/3;
      ring.forEach(([x,z],i)=>position.push(x,upper?high(i):v.y0,z));
      const triangles=Earcut.triangulate(ring.flat());
      for(let k=0;k<triangles.length;k+=3){
        const [i,j,l]=triangles.slice(k,k+3),a=ring[i],b=ring[j],c=ring[l];
        const ccw=(b[0]-a[0])*(c[1]-a[1])>(b[1]-a[1])*(c[0]-a[0]);
        index.push(start+i,start+(ccw===upper?l:j),start+(ccw===upper?j:l));
      }
    };
    cap(bottom,false);cap(top,true);
    const ccw=bottom.reduce((a,p,i)=>a+p[0]*bottom[(i+1)%n][1]-p[1]*bottom[(i+1)%n][0],0)>0;
    for(let i=0;i<n;i++){
      const j=(i+1)%n,a=bottom[i],b=bottom[j],c=top[i],d=top[j],k=position.length/3;
      position.push(a[0],v.y0,a[1],c[0],high(i),c[1],d[0],high(j),d[1],b[0],v.y0,b[1]);
      if(ccw)index.push(k,k+1,k+2,k,k+2,k+3);
      else index.push(k,k+2,k+1,k,k+3,k+2);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(position,3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
