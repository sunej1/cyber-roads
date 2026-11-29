// Keep one generation job in flight. A jump drops queued squares from the previous view.
const worker=new Worker(new URL('./regional-worker.js',import.meta.url),{type:'module'});
const pending=new Map();
let active;
function next(){
  if(active || !pending.size)return;
  for(const job of pending.values())if(!active || job.priority<active.priority)active=job;
  pending.delete(active.key);worker.postMessage(active.data);
}
worker.onmessage=({data})=>{
  const job=active;active=null;
  try{
    if(data.error){
      if(!job.cancelled && !job.retried){job.retried=true;pending.set(job.key,job);}
      else if(!job.cancelled)console.error('Regional map generation failed',job.key,data.error);
    }else if(job.cancelled)data.bitmap.close();
    else job.receive(data);
  }finally{next();}
};
export function requestRegion(key,data,priority,receive){
  cancelRegion(key);pending.set(key,{key,data,priority,receive});next();
}
export function cancelRegion(key){
  pending.delete(key);
  if(active?.key===key)active.cancelled=true;
}
