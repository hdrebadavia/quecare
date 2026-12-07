import type { Decision } from './types.js';
const TTL=30*60*1000, MAX=2000;
type Entry={owner:string;facility:string;expires:number;turns:Decision[]};
const contexts=new Map<string,Entry>();
function purge(now=Date.now()){for(const [k,e] of contexts)if(e.expires<=now)contexts.delete(k);}
setInterval(purge,60_000).unref();
export function previous(id:string,owner:string,facility:string,now=Date.now()){
 const e=contexts.get(id);if(!e||e.expires<=now||e.owner!==owner||e.facility!==facility)return undefined;
 return e.turns.at(-1);
}
export function remember(id:string,owner:string,facility:string,decision:Decision,now=Date.now()){
 purge(now);
 const old=contexts.get(id);if(old&&(old.owner!==owner||old.facility!==facility))return;
 if(contexts.size>=MAX&&!old)contexts.delete(contexts.keys().next().value!);
 contexts.set(id,{owner,facility,expires:now+TTL,turns:[...(old?.turns??[]),decision].slice(-10)});
}
export function forget(id:string,owner:string){if(contexts.get(id)?.owner===owner)contexts.delete(id);}
