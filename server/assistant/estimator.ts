import type {Evidence,Service} from './types.js';
function cents(n:number){return Math.round(n*100);}
export function estimate(services:Service[],evidence:Evidence[]){
 const items=services.map(s=>{
  const matches=evidence.filter(e=>e.service===s.name&&e.min!==undefined&&e.max!==undefined&&!e.package);
  // Prefer government evidence, then other publications; community reports only if no stronger source.
  const usable=matches.filter(e=>e.source.confidence!=='low');const chosen=usable.length?usable:matches;
  const min=chosen.length?Math.min(...chosen.map(e=>cents(e.min!))):null,max=chosen.length?Math.max(...chosen.map(e=>cents(e.max!))):null;
  return {...s,min:min===null?null:min/100,max:max===null?null:max/100,
   subtotalMin:min===null?null:min*s.quantity/100,subtotalMax:max===null?null:max*s.quantity/100,
   confidence:chosen.length?(chosen.some(e=>e.source.confidence==='higher')?'higher':chosen.every(e=>e.source.confidence==='low')?'low':'limited'):null,
   sources:[...new Set(chosen.map(e=>e.source.id))]};
 });
 const known=items.filter(i=>i.subtotalMin!==null);
 return {currency:'PHP' as const,items,knownCount:known.length,missingCount:items.length-known.length,
  totalMin:known.length?known.reduce((n,x)=>n+cents(x.subtotalMin!),0)/100:null,
  totalMax:known.length?known.reduce((n,x)=>n+cents(x.subtotalMax!),0)/100:null,complete:items.length>0&&known.length===items.length};
}
