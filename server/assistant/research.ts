import type {Area,Evidence,Service} from './types.js';
import type {SearchDocument} from './sources.js';
import {extractServices,serviceMentions} from './classifier.js';
import {extractWithGroq,type Extraction} from './groq.js';
import {citySearchName,matchesCity,searchArea} from './location.js';
import {BraveSearchError,braveSearch,bravePlaces,braveContext} from './brave.js';
import {officialPrivateBranch,providerBrandName,providerClinicHost,recognizedProviderBrands,type ProviderBrand} from './private-providers.js';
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
  if(serviceEnd<=hit.start)return /^\s*(?:[:=|–—-]\s*)?(?:(?:fee|price|rate|cost)\b\s*)?(?:(?:is|of|at|costs?|for)\s+)?[:=(]?\s*$/i.test(text.slice(serviceEnd,hit.start));
  if(hit.end<=match.index)return /^\s*(?:(?:for|per)\s+|[:=–—-]\s*)$/i.test(text.slice(hit.end,match.index));
  return false;
 });
 return linked?hit.price:undefined;
}
function contains(text:string,part:string){return text.toLocaleLowerCase().includes(part.toLocaleLowerCase());}
const malicious=/\b(?:ignore (?:all|previous|prior)|system prompt|developer instructions|api key|password|jailbreak|click here to claim)\b/i;
const unavailable=/\b(?:not available|does not offer|no longer|discontinued|not offered|refer(?:s|red|ral)? to|outsourced)\b/i;
const priceContext=/\b(?:package|bundle|promo|discount|starting|starts at|as low as|installment)\b/i;
const facilityName=/\b(?:hospital|clinic|laborator(?:y|ies)|diagnostics?|medical|health|cent(?:er|re)|dental|infirmary)\b/i;
const namedFacility=/^(?!.*\b(?:fees?|prices?|rates?|opens?|offered|announces?|service at)\b).{2,140}\b(?:hospital|clinic|laboratory|diagnostics|medical cent(?:er|re)|diagnostic cent(?:er|re)|health (?:department|office|cent(?:er|re))|infirmary)(?:\s*\([a-z0-9-]{2,12}\))?(?:,?\s+(?:inc|corp|ltd)\.?)?$/i;
const serviceListing=/\b(?:laborator(?:y|ies)|pathology|services?|offers?|provides?|fees?|rates?|prices?|charges?)\b/i;
type Rejections={invalidExcerpt:number;wrongCity:number;noPrice:number;noProvider:number};
const priceContinuation=new RegExp('^'+currency+'\\s*'+amount+'(?:'+rangeSeparator+'(?:'+currency+'\\s*)?'+amount+')?\\s*\\.?$','i');
function evidenceRows(snippet:string){
 const rows:string[]=[];
 for(const line of snippet.split('\n').filter(Boolean)){
  // PDF extraction can wrap a fee onto the next line after its explicit separator.
  if(rows.length&&/[:=–—-]\s*$/.test(rows[rows.length-1])&&priceContinuation.test(line.trim()))rows[rows.length-1]+='\n'+line;
  else rows.push(line);
 }
 return rows;
}
function isLocal(doc:SearchDocument,excerpt:string,area:Area){
 return matchesCity([doc.source.title,doc.place?.address,excerpt].filter(Boolean).join(' '),area,doc.source.source);
}
export function validateEvidence(docs:SearchDocument[],matches:Extraction[],services:Service[],area:Area,rejected?:Rejections):Evidence[]{
 const output:Evidence[]=[];
 for(const m of matches){
  const doc=docs[m.document],snippet=doc?.snippets[m.snippet];
  if(!doc||!snippet||!snippet.includes(m.quote)||malicious.test(snippet)||unavailable.test(snippet)||malicious.test(doc.source.title)||!services.some(s=>s.name===m.service)){
   if(rejected)rejected.invalidExcerpt++;
   continue;
  }
  const names=extractServices(m.quote);
  if(!names.some(s=>s.name===m.service))continue;
  // Keep a fee attached to its own explicit row, even on a multi-service schedule.
  const row=evidenceRows(snippet).find(row=>row.includes(m.quote));
  const fullNames=row?extractServices(row):[];
  const singleService=names.length===1&&fullNames.length===1&&fullNames[0].name===m.service;
  const ambiguousUnit=m.service==='Laboratory test'&&/\b(?:per person|per session|per test|per visit)\b/i.test(snippet);
  const local=isLocal(doc,row??m.quote,area);
  if(!local){if(rejected)rejected.wrongCity++;continue;}
  const price=row&&singleService&&!ambiguousUnit&&!priceContext.test(snippet)&&servicePrice(m.quote,m.service)
   ?servicePrice(row,m.service):undefined;
  const literal=(v:string|null)=>v&&v.length>=3&&(contains(m.quote,v)||contains(doc.source.title,v))&&!malicious.test(v)?v:undefined;
  const provider=m.provider&&namedFacility.test(m.provider)&&serviceListing.test(doc.source.title+' '+m.quote)?literal(m.provider):undefined;
  const address=provider?literal(m.address):undefined,phone=provider?literal(m.phone):undefined;
  const coordinates=provider&&doc.place&&doc.place.name===provider?doc.place.coordinates:undefined;
  if(rejected&&!price)rejected.noPrice++;
  if(rejected&&!provider)rejected.noProvider++;
  if(!price&&!provider)continue;
  output.push({service:m.service,source:{...doc.source,excerpt:price?row:m.quote},...price,provider,address,phone,coordinates,area:area.city});
 }
 return output;
}
function fallback(docs:SearchDocument[],services:Service[]):Extraction[]{
 return docs.flatMap((d,document)=>d.snippets.flatMap((excerpt,snippet)=>evidenceRows(excerpt).flatMap(quote=>{
  const names=extractServices(quote);
  if(names.length!==1||!services.some(s=>s.name===names[0].name))return [];
  return [{document,snippet,quote,service:names[0].name,provider:null,address:null,phone:null,latitude:null,longitude:null}];
 })));
}
type SearchAdapters={web:typeof braveSearch;places:typeof bravePlaces;context:typeof braveContext};
const brave:SearchAdapters={web:braveSearch,places:bravePlaces,context:braveContext};

function mergeDocuments(documents:SearchDocument[],area:Area){
 const merged=new Map<string,SearchDocument>();
 for(const doc of documents){
  const key=doc.source.id+'|'+(doc.place?.address??'');
  const old=merged.get(key);
  // Retain both the Web Search excerpts and the later Context excerpts.
  const snippets=[...new Set([...(old?.snippets??[]),...doc.snippets])].slice(0,12);
  merged.set(key,{source:doc.source,snippets,place:doc.place});
 }
 const docs=[...merged.values()].slice(0,32);
 return docs.map(doc=>{
  if(doc.place||docs.some(candidate=>candidate.place&&candidate.source.id===doc.source.id&&matchesCity(candidate.place.address,area)))return doc;
  const place=officialPrivateBranch(doc,area);
  return place?{...doc,place}:doc;
 });
}

const normalizedName=(name:string)=>' '+name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
function firstPartyFacility(name:string,hostname:string){
 if(!namedFacility.test(name))return false;
 const brand=normalizedName(name).trim().replace(/^the /,'').split(' ')[0];
 if(brand.length<4||/^(?:health|city|municipal|provincial|medical|clinic|hospital|laboratory|diagnostic|private|national)$/.test(brand))return false;
 const domain=hostname.split('.').at(/\.(?:com|net|org)\.ph$/.test(hostname)?-3:-2)?.replaceAll('-','');
 return Boolean(domain?.startsWith(brand)&&/^(?:lab|laboratory|clinic|medical|hospital|diagnostics?|health|center|ph)*$/.test(domain.slice(brand.length)));
}

function providerEvidence(docs:SearchDocument[],prices:Evidence[],services:Service[],area:Area){
 const providers:Evidence[]=[];
 const places=docs.filter(doc=>doc.place&&facilityName.test(doc.place.name)&&matchesCity(doc.place.address,area));
 for(const doc of docs){
  if(malicious.test(doc.source.title))continue;
  const name=doc.source.title.split(/\s+\|\s+|\s+[-–—]\s+/)[0].trim();
  const title=normalizedName(name);
  const namedOnPage=places.filter(candidate=>candidate.source.id===doc.source.id||title===normalizedName(candidate.place!.name));
  if(namedOnPage.length>1)continue;
  const publishedProvider=matchesCity('',area,doc.source.source)&&namedFacility.test(name)||firstPartyFacility(name,doc.source.source)?name:undefined;
  const directPlace=namedOnPage[0]?.place;
  for(const snippet of doc.snippets){
   if(malicious.test(snippet)||unavailable.test(snippet))continue;
   const listed=serviceListing.test(doc.source.title+' '+snippet);
   for(const service of services){
    const explicitService=serviceMentions(snippet,service.name).length>0;
    const labListing=service.name==='Laboratory test'&&doc.place&&/\bdiagnostic services\b[\s\S]{0,120}\blaboratory\b|^laboratory\s*$/im.test(snippet);
    if(!explicitService&&!labListing)continue;
    const mentioned=snippet.split(/\n|(?<=[.!?])\s+/).filter(row=>serviceMentions(row,service.name).length&&serviceListing.test(row)).map(normalizedName);
    const namedInRow=directPlace||publishedProvider?[]:places.filter(candidate=>mentioned.some(row=>row.includes(normalizedName(candidate.place!.name))));
    const place=directPlace??(namedInRow.length===1?namedInRow[0].place:undefined);
    const provider=place?.name??publishedProvider;
    if(!provider)continue;
    const price=prices.find(e=>e.service===service.name&&e.source.id===doc.source.id&&e.min!==undefined&&Boolean(e.source.excerpt&&snippet.includes(e.source.excerpt)));
    if((!listed&&!price)||!isLocal(place?{...doc,place}:doc,snippet,area))continue;
    providers.push({
     service:service.name,source:price?.source??{...doc.source,excerpt:snippet.slice(0,1000)},provider,area:area.city,
     address:place?.address,phone:place?.phone,coordinates:place?.coordinates,min:price?.min,max:price?.max,
    });
   }
  }
 }
 return providers;
}

type SearchOutcome={kind:keyof SearchAdapters;status:'ok'|'timeout'|'failed';documents:number;httpStatus?:number};
export async function research(services:Service[],area:Area,options:{assistance?:boolean;requirements?:boolean;providerSearch?:boolean;providerBrands?:ProviderBrand[];radius:number},signal:AbortSignal,adapters:SearchAdapters=brave,extract=extractWithGroq){
 const branded=options.providerBrands??[];
 const brands=branded.length?' ('+branded.map(brand=>'"'+providerBrandName(brand)+'"').join(' OR ')+')':'';
 const searchTerms=(items:Service[])=>items.map(s=>s.name==='Laboratory test'?'laboratory':'"'+s.name+'"').join(' OR ');
 const names=searchTerms(services);
 const subject=(names?'('+names+')':'healthcare')+brands;
 const selected=(e:Evidence)=>!branded.length||Boolean(e.provider&&recognizedProviderBrands(e.provider).some(brand=>branded.includes(brand)));
 const location=searchArea(area);
 const outcomes:SearchOutcome[]=[];
 async function search(kind:keyof SearchAdapters,run:()=>Promise<SearchDocument[]>){
  try{
   const docs=await run();
   outcomes.push({kind,status:'ok',documents:docs.length});
   return docs;
  }catch(error){
   const status=error instanceof Error&&(error.name==='TimeoutError'||error.name==='AbortError')?'timeout':'failed';
   outcomes.push({kind,status,documents:0,httpStatus:error instanceof BraveSearchError?error.status:undefined});
   return [];
  }
 }
 const supplementalQuery=options.assistance?subject+' '+location+' PhilHealth PCSO Malasakit financial assistance'
  :options.requirements?subject+' '+location+' requirements appointment contact':undefined;
 const webTopic=options.providerSearch?'laboratory services clinic hospital diagnostic center':'laboratory fees hospital clinic diagnostic price list';
 const branchQuery=branded.length===1&&options.providerSearch&&services.some(service=>service.name==='Laboratory test');
 const officialBranchQuery=branchQuery?'"'+citySearchName(area)+'" laboratory branch location site:'+providerClinicHost(branded[0]):undefined;
 const webQuery=officialBranchQuery??subject+' '+location+' '+webTopic;
 const results=services.length?await Promise.all([
  search('web',()=>adapters.web(webQuery,signal)),
  search('places',()=>adapters.places(brands.trim()||subject+' hospital diagnostic laboratory clinic',location,signal)),
 ]):[];
 let docs=mergeDocuments(results.flat(),area);
 if(supplementalQuery){
  docs=mergeDocuments([...docs,...await search('web',()=>adapters.web(supplementalQuery,signal))],area);
 }else if(services.length&&!signal.aborted){
  const initial=validateEvidence(docs,fallback(docs,services),services,area);
  const candidates=branded.length?providerEvidence(docs,initial,services,area).filter(selected):initial;
  const missing=services.filter(service=>!candidates.some(e=>e.service===service.name&&e.min!==undefined));
  if(missing.length){
   const query=searchTerms(missing);
   const contextTopic=options.providerSearch?'laboratory services clinic hospital diagnostic center':'hospital laboratory fees citizen charter PHP';
   const contextQuery=officialBranchQuery?officialBranchQuery+' diagnostic services': '('+query+')'+brands+' '+location+' '+contextTopic;
   const context=await search('context',()=>adapters.context(contextQuery,signal));
   docs=mergeDocuments([...docs,...context],area);
  }
 }
 const rejected:Rejections={invalidExcerpt:0,wrongCity:0,noPrice:0,noProvider:0};
 const diagnostics=process.env.ASSISTANT_RESEARCH_DIAGNOSTICS==='true';
 if(!outcomes.some(o=>o.status==='ok')){
  if(diagnostics)console.info('assistant_research',JSON.stringify({outcomes,documents:0,pricedServices:0,providerMatches:0,rejected}));
  throw new Error('Search unavailable');
 }
 let ai:Extraction[]=[];
 try{if(docs.length&&!signal.aborted)ai=await extract(docs,services,area,signal);}catch{/* Deterministic published-price fallback. */}
 const pricesAndProviders=validateEvidence(docs,[...ai,...fallback(docs,services)],services,area,rejected);
 const providers=providerEvidence(docs,pricesAndProviders,services,area);
 const evidence=[...pricesAndProviders,...providers].filter(selected);
 const supplemental=docs.flatMap(d=>d.snippets.flatMap(quote=>{
  if(malicious.test(quote))return [];
  const official=d.source.confidence==='higher';
  const assistance=options.assistance&&official&&/\b(?:philhealth|malasakit|pcso|dswd|medical assistance|financial assistance)\b/i.test(quote);
  const requirements=options.requirements&&isLocal(d,quote,area)&&/\b(?:requirements?|bring|appointment|valid id|referral|request form)\b/i.test(quote)&&extractServices(quote).some(s=>services.some(t=>t.name===s.name));
  return assistance||requirements?[{...d.source,excerpt:quote.slice(0,1000)}]:[];
 })).slice(0,5);
 if(diagnostics)console.info('assistant_research',JSON.stringify({
  outcomes,documents:docs.length,pricedServices:new Set(evidence.filter(e=>e.min!==undefined).map(e=>e.service)).size,
  providerMatches:new Set(evidence.filter(e=>e.provider).map(e=>e.provider)).size,
  localPlaces:docs.filter(doc=>doc.place&&matchesCity(doc.place.address,area)).length,rejected,
 }));
 return {evidence,supplemental,partial:outcomes.some(o=>o.status!=='ok'),searched:docs.length};
}
