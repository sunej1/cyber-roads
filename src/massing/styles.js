import { lotRng, prepareLot } from './core.js';
import * as tower from './tower.js';
import * as accretion from './accretion.js';
import * as slab from './slab.js';
import * as industrial from './industrial.js';
import * as dense from './dense-stack.js';

const families=[dense,dense,tower,accretion,slab,industrial,tower,dense,dense,industrial,tower];

export function generateBuildingSpec(seed,lot){
  const family=families[lot.district];
  if(!family)throw new RangeError('Unknown building district '+lot.district);
  const prepared=prepareLot(lot,lot.district===3?.55:1);
  if(!prepared)return null;
  return family.generateSpec({...lot,...prepared},lotRng(seed,lot.id));
}
