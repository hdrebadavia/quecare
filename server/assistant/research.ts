import type {Area,Evidence,Service} from './types.js';
import {documents,type SearchDocument} from './sources.js';
import {extractServices,serviceMentions} from './classifier.js';
import {extractWithGroq,type Extraction} from './groq.js';
const amount='(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)';
const currency='(?:₱|\\bPHP|\\bP|\\bpesos?)';
const rangeSeparator='\\s*(?:[-–—]|to\\b)\\s*';
const pricePattern=new RegExp(currency+'\\s*'+amount+
 '(?:'+rangeSeparator+'(?:'+currency+'\\s*)?'+amount+')?'+
 '(?!\\d|[.,]\\d|'+rangeSeparator+'(?:'+currency+'\\s*)?[\\d.,])','gi');
function findPrice(quote:string){
 // Require one unambiguous price expression, including both endpoints of a range.
 if(/\b(?:package|bundle|promo|discount|starting|starts at|from|up to|as low as|per month|installment|free|formerly|regular price|save|not available|excluding|additional fee|parking|delivery|shipping|membership|(?:registration|processing|administrative) fees?)\b/i.test(quote))return;
 const hits=[...quote.matchAll(pricePattern)];
 if(hits.length!==1)return;
 const [match]=hits;
 const parse=(x:string)=>Number(x.replaceAll(',',''));
 const min=parse(match[1]),max=parse(match[2]??match[1]);
 if(!Number.isFinite(min)||!Number.isFinite(max)||min<=0||max<min||max>10_000_000)return;
 return {price:{min,max},start:match.index,end:match.index+match[0].length};
}
export function readPrice(quote:string){
 return findPrice(quote)?.price;
}
function servicePrice(text:string,service:string){
 const hit=findPrice(text);
 if(!hit)return;
 // Limit the words between the service and amount to explicit price notation.
 const linked=serviceMentions(text,service).some(match=>{
  const serviceEnd=match.index+match[0].length;
  if(serviceEnd<=hit.start)return /^\s*(?:[:=–—-]\s*)?(?:(?:fee|price|rate|cost)\b\s*)?(?:(?:is|of|at|costs?|for)\s+)?[:=(]?\s*$/i.test(text.slice(serviceEnd,hit.start));
  if(hit.end<=match.index)return /^\s*(?:(?:for|per)\s+|[:=–—-]\s*)$/i.test(text.slice(hit.end,match.index));
  return false;
 });
 return linked?hit.price:undefined;
}
function contains(text:string,part:string){return text.toLocaleLowerCase().includes(part.toLocaleLowerCase());}
function local(text:string,area:Area){
 const city=area.city.replace(/^city of\s+/i,'').replace(/\s+city$/i,'');
 return city.length>=3&&contains(text,city);
}
const malicious=/\b(?:ignore (?:all|previous|prior)|system prompt|developer instructions|api key|password|jailbreak|click here to claim)\b/i;
export function validateEvidence(docs:SearchDocument[],matches:Extraction[],services:Service[],area:Area):Evidence[]{
 const output:Evidence[]=[];
 for(const m of matches){
  const doc=docs[m.document],snippet=doc?.snippets[m.snippet];
  if(!doc||!snippet||!snippet.includes(m.quote)||malicious.test(snippet)||/\b(?:not available|does not offer|no longer|discontinued|not offered)\b/i.test(snippet)||malicious.test(m.quote)||malicious.test(doc.source.title)||!services.some(s=>s.name===m.service))continue;
  const combined=doc.source.title+' '+m.quote;
  const names=extractServices(m.quote);
  if(!names.some(s=>s.name===m.service))continue;
  // A price must be unambiguously attached to a single service in the quoted evidence.
  const fullNames=extractServices(snippet);
  const singleService=names.length===1&&fullNames.length===1&&fullNames[0].name===m.service;
  const ambiguousUnit=m.service==='Laboratory test'&&/\b(?:per person|per session|per test|per visit)\b/i.test(snippet);
  const price=singleService&&!ambiguousUnit&&local(combined,area)&&servicePrice(m.quote,m.service)
   ?servicePrice(snippet,m.service):undefined;
  const literal=(v:string|null)=>v&&v.length>=3&&(contains(m.quote,v)||contains(doc.source.title,v))&&!malicious.test(v)?v:undefined;
  const provider=local(combined,area)&&m.provider&&/\b(?:hospital|clinic|laborator(?:y|ies)|diagnostic|medical|health|center|centre|dental|infirmary)\b/i.test(m.provider)?literal(m.provider):undefined;
  const address=provider?literal(m.address):undefined,phone=provider?literal(m.phone):undefined;
  const coordinates=provider&&doc.place&&doc.place.name===provider?doc.place.coordinates:undefined;
  if(!price&&!provider)continue;
  output.push({service:m.service,source:{...doc.source,excerpt:price?snippet:m.quote},...price,provider,address,phone,coordinates,area:local(combined,area)?area.city:undefined});
 }
 return output;
}
function fallback(docs:SearchDocument[],services:Service[]):Extraction[]{
 return docs.flatMap((d,document)=>d.snippets.flatMap((quote,snippet)=>{
  const names=extractServices(quote);
  if(names.length!==1||!services.some(s=>s.name===names[0].name))return [];
  return [{document,snippet,quote,service:names[0].name,provider:null,address:null,phone:null,latitude:null,longitude:null}];
 }));
}
export type SearchFn=(q:string,signal:AbortSignal)=>Promise<SearchDocument[]>;
export async function braveSearch(q:string,signal:AbortSignal):Promise<SearchDocument[]>{
 if(!process.env.BRAVE_SEARCH_API_KEY)throw new Error('Search is not configured');
 const url=new URL('https://api.search.brave.com/res/v1/web/search');
 for(const [k,v] of Object.entries({q,country:'PH',search_lang:'en',count:'10',extra_snippets:'true',safesearch:'strict',text_decorations:'false'}))url.searchParams.set(k,v);
 const response=await fetch(url,{headers:{Accept:'application/json','X-Subscription-Token':process.env.BRAVE_SEARCH_API_KEY},signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),redirect:'error'});
 if(!response.ok)throw new Error('Search unavailable');
 return documents(await response.json());
}
export async function research(services:Service[],area:Area,options:{assistance?:boolean;requirements?:boolean;radius:number},signal:AbortSignal,search:SearchFn=braveSearch,extract=extractWithGroq){
 const names=services.map(s=>'"'+s.name+'"').join(' OR ');
 const subject=names?'('+names+') ':'healthcare ';
 // Only normalized service names and the public PSGC area leave QueCare.
 const queries=[
  subject+area.query+' diagnostic clinic hospital price fee PHP',
  subject+area.query+' laboratory hospital clinic provider contact address',
  subject+area.query+' '+(options.assistance?'PhilHealth PCSO Malasakit financial assistance':options.requirements?'requirements appointment contact':'published price list rates diagnostic center')];
 const results=await Promise.allSettled(queries.map(q=>search(q,signal)));
 if(results.every(r=>r.status==='rejected'))throw new Error('Search unavailable');
 const merged=new Map<string,SearchDocument>();
 for(const r of results)if(r.status==='fulfilled')for(const d of r.value){
  const key=d.source.id+'|'+(d.place?.address??'');const old=merged.get(key);merged.set(key,{source:d.source,snippets:[...new Set([...(old?.snippets??[]),...d.snippets])].slice(0,6),place:d.place??old?.place});
 }
 const docs=[...merged.values()].slice(0,24);
 let ai:Extraction[]=[];
 try{if(docs.length)ai=await extract(docs,services,area,signal);}catch{/* Deterministic published-price fallback. */}
 const evidence=validateEvidence(docs,[...ai,...fallback(docs,services)],services,area);
 for(const doc of docs)if(doc.place&&local(doc.place.address,area)&&!malicious.test(doc.place.name)){
  for(const snippet of doc.snippets)if(!malicious.test(snippet)&&!/\b(?:not available|does not offer|not offered|discontinued|no longer)\b/i.test(snippet)){
   for(const service of extractServices(snippet))if(services.some(s=>s.name===service.name)){
    evidence.push({service:service.name,source:{...doc.source,excerpt:snippet},provider:doc.place.name,address:doc.place.address,phone:doc.place.phone,coordinates:doc.place.coordinates,area:area.city});
   }
  }
 }
 const supplemental=docs.flatMap(d=>d.snippets.flatMap(quote=>{
  if(malicious.test(quote))return [];
  const official=d.source.confidence==='higher';
  const assistance=options.assistance&&official&&/\b(?:philhealth|malasakit|pcso|dswd|medical assistance|financial assistance)\b/i.test(quote);
  const requirements=options.requirements&&local(d.source.title+' '+quote,area)&&/\b(?:requirements?|bring|appointment|valid id|referral|request form)\b/i.test(quote)&&extractServices(quote).some(s=>services.some(t=>t.name===s.name));
  return assistance||requirements?[{...d.source,excerpt:quote}]:[];
 })).slice(0,5);
 return {evidence,supplemental,partial:results.some(r=>r.status==='rejected'),searched:docs.length};
}
