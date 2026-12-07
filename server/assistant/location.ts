import { geography } from '../geography.js';
import type {Area,Input} from './types.js';
const cityBase=(name:string)=>name.replace(/^city of\s+/i,'').replace(/\s+city$/i,'');
const words=(text:string)=>text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const isCity=(name:string)=>/\bcity\b/i.test(name);
const localityKey=(name:string)=>(isCity(name)?'city:':'municipality:')+words(cityBase(name));
const provinces=new Set(geography.filter(p=>p.kind==='province').map(p=>words(p.name)));
const cityCounts=new Map<string,number>();
const explicitCities=new Map<string,string>();
for(const place of geography)if(place.kind==='city'){
 const name=words(cityBase(place.name));
 const key=localityKey(place.name);
 cityCounts.set(key,(cityCounts.get(key)??0)+1);
 if(isCity(place.name)){
  explicitCities.set('city of '+name,name);
  explicitCities.set(name+' city',name);
 }
}
const cityMentions=new RegExp('(?:^| )('+[...explicitCities.keys()].sort((a,b)=>b.length-a.length).join('|')+')(?= |$)','g');

export function citySearchName(area:Area){
 return /^city of /i.test(area.city)?cityBase(area.city)+' City':area.city;
}

export function searchArea(area:Area){
 const province=provinces.has(words(area.province))?area.province:undefined;
 return [area.barangay,citySearchName(area),province,'Philippines'].filter(Boolean).join(', ');
}

export function matchesCity(text:string,area:Area,hostname?:string){
 const base=words(cityBase(area.city));
 const cityNames=[words(area.city),words(citySearchName(area))];
 const ambiguous=(cityCounts.get(localityKey(area.city))??0)>1||(!isCity(area.city)&&provinces.has(base));
 const haystack=' '+words(text).replace(/\b(?:metro|metropolitan) manila\b/g,'')+' ';
 if(ambiguous&&(!area.province||!haystack.includes(' '+words(area.province)+' ')))return false;
 if([...haystack.matchAll(cityMentions)].some(match=>explicitCities.get(match[1])!==base))return false;
 if(!provinces.has(base)&&base.length>=3)cityNames.push(base);
 if(cityNames.some(name=>haystack.includes(' '+name+' ')))return true;
 if(ambiguous||!hostname?.endsWith('.gov.ph'))return false;
 const domain=hostname.split('.').at(-3);
 return cityNames.some(name=>name.replaceAll(' ','')===domain);
}

export function resolveArea(input:Input['area']):Area|undefined{
 if(!input)return;
 const city=geography.find(p=>p.code===input.cityCode&&p.kind==='city');
 if(!city)return;
 const parent=geography.find(p=>p.code===city.parent);
 const barangay=input.barangayCode?geography.find(p=>p.code===input.barangayCode&&p.kind==='barangay'&&p.parent===city.code):undefined;
 if(input.barangayCode&&!barangay)return;
 // Fixed public geography labels, not free-form personal addresses.
 return {city:city.name,province:parent?.name??'',barangay:barangay?.name,query:[barangay?.name,city.name,parent?.name,'Philippines'].filter(Boolean).join(', ')};
}
export function distanceKm(a:{latitude:number;longitude:number},b:{latitude:number;longitude:number}){
 const rad=(x:number)=>x*Math.PI/180,dlat=rad(b.latitude-a.latitude),dlon=rad(b.longitude-a.longitude);
 const h=Math.sin(dlat/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(dlon/2)**2;
 return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
