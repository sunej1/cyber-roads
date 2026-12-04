// Clip whole blocks first so the width test never removes an ordinary narrow shop lot.
function prepareArterialWedges(cell) {
  const scale=1e8, halfRoad=.021/2, halfBlock=15/640, minFront=15/640;
  const point=p=>({X:Math.round(p[0]*scale),Y:Math.round(p[1]*scale)});
  const coords=p=>[p.X/scale,p.Y/scale];
  const fill=ClipperLib.PolyFillType.pftNonZero, area=ClipperLib.Clipper.Area;
  function inset(path,width){
    const offset=new ClipperLib.ClipperOffset(),result=[];
    offset.AddPath(path,ClipperLib.JoinType.jtMiter,ClipperLib.EndType.etClosedPolygon);
    offset.Execute(result,-width*scale);
    return result;
  }
  function intersect(path,withPaths){
    const clip=new ClipperLib.Clipper(),out=[];
    clip.AddPath(path,ClipperLib.PolyType.ptSubject,true);
    clip.AddPaths(withPaths,ClipperLib.PolyType.ptClip,true);
    clip.Execute(ClipperLib.ClipType.ctIntersection,out,fill,fill);
    return out;
  }
  // Budget for integer rounding of the centreline, offset, block intersection and tip cut.
  const rings=inset((cell.shape?.ring??cell.polygon).map(point),halfRoad+4/scale);
  const sides=rings.length===1?rings[0].map((p,i,r)=>[p,r[(i+1)%r.length]]):[];
  const cosLimit=Math.cos(35*Math.PI/180);
  return points=>{
    if(points.length<3 || !rings.length)return [];
    const input=points.map(point);
    // Inside every edge half-plane implies inside even where the boundary bends inward.
    if(sides.length && sides.every(([a,b])=>input.every(p=>
      (b.X-a.X)*(p.Y-a.Y)>(b.Y-a.Y)*(p.X-a.X))))return [{points,open:false}];
    const result=[];
    for(const block of intersect(input,rings)){
      if(Math.abs(area(block)-area(input))<scale*scale*1e-9){
        result.push({points:block.map(coords),open:false});continue;
      }
      if(!inset(block,halfBlock).length){
        result.push({points:block.map(coords),open:true});continue;
      }
      // A triangular tip cut at equal distances down its sides has a flat front minFront wide.
      let remaining=[block];
      const tips=[];
      for(let i=0;i<block.length;i++){
        const a=block[(i+block.length-1)%block.length],p=block[i],b=block[(i+1)%block.length];
        const ax=a.X-p.X,ay=a.Y-p.Y,bx=b.X-p.X,by=b.Y-p.Y;
        const la=Math.hypot(ax,ay),lb=Math.hypot(bx,by),cos=(ax*bx+ay*by)/(la*lb);
        if(ax*by-ay*bx>=0 || cos<=cosLimit)continue;
        const d=minFront*scale/Math.hypot(ax/la-bx/lb,ay/la-by/lb);
        const tip=[p,{X:Math.round(p.X+d*bx/lb),Y:Math.round(p.Y+d*by/lb)},
          {X:Math.round(p.X+d*ax/la),Y:Math.round(p.Y+d*ay/la)}];
        tips.push(tip);
      }
      if(tips.length){
        // Union first so overlapping tip cuts are assigned to public space exactly once.
        const clip=new ClipperLib.Clipper();
        clip.AddPath(block,ClipperLib.PolyType.ptSubject,true);
        clip.AddPaths(tips,ClipperLib.PolyType.ptClip,true);
        const offcuts=[];remaining=[];
        clip.Execute(ClipperLib.ClipType.ctIntersection,offcuts,fill,fill);
        clip.Execute(ClipperLib.ClipType.ctDifference,remaining,fill,fill);
        for(const part of offcuts)result.push({points:part.map(coords),open:true});
      }
      for(const part of remaining)
        result.push({points:part.map(coords),open:tips.length>0 && !inset(part,halfBlock).length});
    }
    return result;
  };
}
