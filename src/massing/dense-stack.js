import { rectangle, finishSpec } from './core.js';
import { prism, storeys } from './style-shapes.js';

export function generateSpec(lot,rng){
  const {frame}=lot,rect=(...args)=>rectangle(frame,...args);
  const floors=storeys(lot,rng,7,30),side=rng()<.5?-1:1;
  const volumes=[];
  let base,top,split,proxy;
  if(lot.district===0){
    base=rect(0,0,.89,.90);
    split=Math.round(floors*.38);
    const shoulder=rect(.09*side,-.03,.62,.75);
    top=rect(.21*side,-.12,.37,.47);
    const crown=Math.round(floors*.73);
    volumes.push(prism(base,0,split),prism(shoulder,split,crown),prism(top,crown,floors));
  }else if(lot.district===1){
    base=rect(0,0,.78,.78);split=Math.max(2,Math.round(floors*.28));
    top=rect(.025*side,0,.75,.73);
    let low=0;
    // Occupied overhanging floor plates read as broad bands on the section.
    while(low<floors){
      const high=Math.min(floors,low+3);
      volumes.push(prism(low===0?base:top,low,high-.35));
      volumes.push(prism(rect(.025*side,0,.93,.92),high-.35,high));
      low=high;
    }
    const band=rect(.025*side,0,.93,.92),mid=Math.floor(floors*.55);
    proxy=[prism(base,0,mid-1),prism(band,mid-1,mid),prism(top,mid,floors-1),prism(band,floors-1,floors)];
  }else if(lot.district===7){
    base=rect(0,0,.99,.97);
    split=Math.max(2,Math.round(floors*.24));
    top=rect(.17*side,.08,.51,.56);
    volumes.push(prism(base,0,split),prism(top,split,floors));
  }else{
    base=rect(0,0,.90,.86);split=2;
    volumes.push(prism(base,0,split));
    // Independent modules alternate their projection around a continuous central overlap.
    let low=split;
    for(let i=0;low<floors;i++){
      const high=Math.min(floors,low+3);
      const x=.10*side*(i%2===0?-1:1),z=.09*(i%3-1);
      top=rect(x,z,.68+.06*rng(),.65);
      volumes.push(prism(top,low,high));low=high;
    }
    const mid=split+Math.floor((floors-split)*.52);
    proxy=[prism(base,0,split),prism(rect(-.10*side,-.09,.73,.65),split,mid),
      prism(rect(.10*side,.09,.68,.65),mid,floors)];
  }
  return finishSpec(lot,volumes,proxy??[prism(base,0,split),prism(top,split,floors)]);
}
