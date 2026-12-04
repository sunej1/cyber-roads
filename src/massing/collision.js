// The footprint at flight altitude follows the taper or twist. Allow room for the craft's wings.
export function massingRoof(blocks,x,z,y,pad=4){
  let roof=0;
  for(const b of blocks){
    if(b.h+pad<y || x<b.x0-pad || x>b.x1+pad || z<b.z0-pad || z>b.z1+pad)continue;
    for(const v of b.volumes){
      if(v.y1<=roof || (Number.isFinite(y) && (y<v.y0-pad || y>v.y1+pad)))continue;
      const t=Math.max(0,Math.min(1,(y-v.y0)/(v.y1-v.y0)));
      const outline=Number.isFinite(y)?v.ring:(v.sweep??v.ring);
      const point=i=>{
        if(outline!==v.ring)return outline[i];
        const a=v.ring[i],q=v.top?.[i];
        return q?[a[0]+(q[0]-a[0])*t,a[1]+(q[1]-a[1])*t]:a;
      };
      let inside=false,near=false,a=point(outline.length-1);
      for(let i=0;i<outline.length;i++){
        const q=point(i),dx=q[0]-a[0],dz=q[1]-a[1],ax=x-a[0],az=z-a[1];
        if((a[1]>z)!==(q[1]>z) && ax<az*dx/dz)inside=!inside;
        const u=Math.max(0,Math.min(1,(ax*dx+az*dz)/(dx*dx+dz*dz||1)));
        if((ax-u*dx)**2+(az-u*dz)**2<=pad*pad)near=true;
        a=q;
      }
      if(inside||near)roof=v.y1;
    }
  }
  return roof;
}
