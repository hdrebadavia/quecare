import type {Source} from './types.js';
export type SearchDocument={source:Source;snippets:string[];place?:{name:string;address:string;phone?:string;coordinates?:{latitude:number;longitude:number}}};
function cleanText(value:unknown,max=1000,rows=false):string{
 if(typeof value!=='string')return '';
 const text=(rows?value.replace(/<\/?tr\b[^>]*>|<br\s*\/?>/gi,'\n').replace(/<\/(?:th|td)\s*>/gi,' | '):value)
  .replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/&#8369;|&#x20b1;/gi,'₱');
 const cleaned=(rows?text.split(/\r?\n/).map(line=>line.replace(/\s+/g,' ').trim()).filter(Boolean).join('\n'):text.replace(/\s+/g,' ')).trim();
 if(cleaned.length<=max)return cleaned;
 const prefix=cleaned.slice(0,max);
 const end=rows?prefix.lastIndexOf('\n'):-1;
 return prefix.slice(0,end>0?end:Math.max(0,prefix.lastIndexOf(' ')));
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
function source(url:string,title:string):Source{
 return {id:url,title,source:new URL(url).hostname,url,retrievedAt:new Date().toISOString(),confidence:sourceConfidence(url)};
}

function webDocuments(results:unknown,context=false):SearchDocument[]{
 return (Array.isArray(results)?results:[]).slice(0,12).flatMap((r:any)=>{
  const url=publicUrl(r?.url),title=cleanText(r?.title,200);
  if(!url||!title)return [];
  const excerpts=context?r.snippets:[r.description,...(Array.isArray(r.extra_snippets)?r.extra_snippets.slice(0,5):[])];
  const snippets=(Array.isArray(excerpts)?excerpts:[]).slice(0,6).map(s=>cleanText(s,context?6000:1500,true)).filter(Boolean);
  return snippets.length?[{source:source(url,title),snippets}]:[];
 });
}

export function placeDocuments(raw:unknown):SearchDocument[]{
 const places=(raw as {results?:unknown[]})?.results;
 return Array.isArray(places)?places.slice(0,10).flatMap((r:any)=>{
  const url=publicUrl(r?.url)||publicUrl(r?.provider_url),name=cleanText(r?.title,160),description=cleanText(r?.description,1500,true);
  const postal=r?.postal_address;
  const address=cleanText(postal?.displayAddress,250)||cleanText([postal?.streetAddress,postal?.addressLocality,postal?.addressRegion,postal?.postalCode,postal?.country??postal?.addressCountry].filter(x=>typeof x==='string'&&x).join(', '),250);
  if(!url||!name||!address)return [];
  const [lat,lon]=Array.isArray(r.coordinates)?r.coordinates:[];
  const coordinates=typeof lat==='number'&&typeof lon==='number'&&lat>=-90&&lat<=90&&lon>=-180&&lon<=180?{latitude:lat,longitude:lon}:undefined;
  const phone=cleanText(r?.contact?.telephone,40)||undefined;
  return [{source:source(url,name),snippets:description?[description]:[],place:{name,address,phone,coordinates}}];
 }):[];
}

export function documents(raw:unknown):SearchDocument[]{
 const result=raw as {web?:{results?:unknown[]};locations?:{results?:unknown[]}};
 return [...webDocuments(result?.web?.results),...placeDocuments(result?.locations)];
}

export function contextDocuments(raw:unknown):SearchDocument[]{
 return webDocuments((raw as {grounding?:{generic?:unknown[]}})?.grounding?.generic,true);
}
