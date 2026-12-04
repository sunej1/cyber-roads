import { rectangle, finishSpec } from './core.js';
import { prism, storeys } from './style-shapes.js';

export function generateSpec(lot,rng){
  const {frame}=lot,length=.80+.17*rng(),floors=storeys(lot,rng,22,57);
  const slab=rectangle(frame,0,0,length,.63);
  const volumes=[prism(slab,0,floors)];
  // Towers for the stairs stand proud of the broad faces and break the roofline.
  for(const side of [-1,1]){
    const core=rectangle(frame,side*length*.28,side*.35,.09,.25);
    volumes.push(prism(core,0,floors+(side===1?2:1)));
  }
  return finishSpec(lot,volumes,[prism(slab,0,floors)]);
}
