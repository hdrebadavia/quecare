import type {Source} from './types.js';
export type SearchDocument={source:Source;snippets:string[];place?:{name:string;address:string;phone?:string;coordinates?:{latitude:number;longitude:number}}};
export function cleanText(value:unknown,max=1000):string{
 return typeof value==='string'?value.replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&#8369;/g,'₱').replace(/\s+/g,' ').trim().slice(0,max):'';
}
export function publicUrl(value:unknown):string|undefined{
 if(typeof value!=='string')return;
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||/^(?:\d|localhost|127\.|10\.|192\.168\.|172\.)/.test(u.hostname)||/\.(?:local|internal|test)$/.test(u.hostname))return;return u.href;}catch{return;}
}
export function sourceConfidence(url:string):Source['confidence']{
 const h=new URL(url).hostname;
 if(h.endsWith('.gov.ph'))return 'higher';
 if(/(?:^|\.)(?:reddit\.com|facebook\.com|tiktok\.com|youtube\.com|x\.com|instagram\.com|blogspot\.com)$/.test(h))return 'low';
 return 'limited';
}
export function documents(raw:unknown):SearchDocument[]{
 const results=(raw as {web?:{results?:unknown[]}})?.web?.results;

 const web=(Array.isArray(results)?results:[]).slice(0,12).flatMap((r:any)=>{
  const url=publicUrl(r?.url),title=cleanText(r?.title,200);
  if(!url||!title)return [];
  const snippets=[r.description,...(Array.isArray(r.extra_snippets)?r.extra_snippets.slice(0,5):[])].map(s=>cleanText(s)).filter(Boolean);
  if(!snippets.length)return [];
  return [{source:{id:url,title,source:new URL(url).hostname,url,retrievedAt:new Date().toISOString(),confidence:sourceConfidence(url)},snippets}];
 });
 const places=(raw as any)?.locations?.results;
 const local:SearchDocument[]=Array.isArray(places)?places.slice(0,10).flatMap((r:any)=>{
  const url=publicUrl(r?.url)||publicUrl(r?.provider_url),name=cleanText(r?.title,160),description=cleanText(r?.description);
  const postal=r?.postal_address;
  const address=cleanText([postal?.displayAddress,postal?.streetAddress,postal?.addressLocality,postal?.addressRegion,postal?.postalCode,postal?.addressCountry].filter(x=>typeof x==='string').join(', '),250);
  if(!url||!name||!description||!address)return [];
  const [lat,lon]=Array.isArray(r.coordinates)?r.coordinates:[];
  const coordinates=typeof lat==='number'&&typeof lon==='number'&&lat>=-90&&lat<=90&&lon>=-180&&lon<=180?{latitude:lat,longitude:lon}:undefined;
  const phone=cleanText(r?.contact?.telephone,40)||undefined;
  return [{source:{id:url,title:name,source:new URL(url).hostname,url,retrievedAt:new Date().toISOString(),confidence:sourceConfidence(url)},snippets:[description],place:{name,address,phone,coordinates}}];
 }):[];
 return [...web,...local];
}
