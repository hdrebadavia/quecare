import {estimate} from './estimator.js';
import {distanceKm} from './location.js';
import type {Evidence,Input,Service} from './types.js';
export function rankProviders(services:Service[],evidence:Evidence[],location:Input['location'],radius:number){
 const groups=new Map<string,Evidence[]>();
 for(const e of evidence)if(e.provider&&e.area){
  // Provider name AND address prevent merging independent branches; unknown address stays separate by source.
  const key=[e.provider,e.address??e.source.source].map(s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')).join('|');
  groups.set(key,[...(groups.get(key)??[]),e]);
 }
 if(!services.length)return [];
 const providers=[...groups.values()].map(es=>{
  const coverage=services.filter(s=>es.some(e=>e.service===s.name));
  const cost=estimate(services,es);const first=es[0];const coords=es.find(e=>e.coordinates)?.coordinates;
  const distance=location&&coords?distanceKm(location,coords):null;
  return {name:first.provider!,address:es.find(e=>e.address)?.address??null,area:first.area!,phone:es.find(e=>e.phone)?.phone??null,
   distanceKm:distance===null?null:Math.round(distance*10)/10,services:coverage.map(s=>s.name),
   estimate:cost,sources:[...new Set(es.map(e=>e.source.id))],
   reliability:Math.max(...es.map(e=>e.source.confidence==='higher'?1:e.source.confidence==='limited'?.5:.2))};
 }).filter(p=>p.distanceKm===null||p.distanceKm<=radius);
 const complete=providers.filter(p=>p.estimate.complete&&p.estimate.totalMax!==null);
 const cheapest=complete.length?Math.min(...complete.map(p=>p.estimate.totalMax!)):null;
 return providers.map(p=>({...p,score:Math.round(100*(.4*(cheapest!==null&&p.estimate.complete?cheapest/p.estimate.totalMax!:0)+.3*p.services.length/services.length+.2*(p.distanceKm===null?0:Math.max(0,1-p.distanceKm/radius))+.1*p.reliability))}))
 .sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)).slice(0,5);
}
