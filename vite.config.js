import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The disk-openable study loads classic scripts. Bundle those same functions for the game and its worker.
const sources=['waterways','district-layouts','arterial-boundaries','arterial-junctions','arterial-wedges','voronoi-roads','elevated-study']
  .map(name=>fileURLToPath(new URL('./design/'+name+'.js',import.meta.url)));
function regionalPlan(){
  const id='virtual:meridian-regional-plan';
  return {name:'meridian-regional-plan',resolveId(source){if(source===id)return '\0'+id;},
    load(source){
      if(source!=='\0'+id)return;
      sources.forEach(file=>this.addWatchFile(file));
      return "import ClipperLib from 'clipper-lib';\n"+sources.map(file=>readFileSync(file,'utf8')).join('\n')+'\nexport {meridianRoadPlan,meridianTransitStudy};';
    }};
}
export default defineConfig({base:'./',build:{rolldownOptions:{input:{game:'index.html',study:'design/massing-study.html'}}},plugins:[regionalPlan()],worker:{plugins:()=>[regionalPlan()]}});
