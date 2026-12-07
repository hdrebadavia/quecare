import { geography } from '../geography.js';
import type {Area,Input} from './types.js';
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
