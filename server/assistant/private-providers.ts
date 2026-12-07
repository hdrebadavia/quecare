import {matchesCity} from './location.js';
import type {SearchDocument} from './sources.js';
import type {Area} from './types.js';

const brands={
 hiPrecision:{name:'Hi-Precision Diagnostics',clinicHost:'hi-precision.com.ph',alias:/\bhi[\s-]*precision\b/i},
 medicalCity:{name:'The Medical City',clinicHost:'themedicalcityclinic.com',alias:/\b(?:the\s+)?medical city\b|\btmc clinic\b/i},
};
export type ProviderBrand=keyof typeof brands;
export const providerBrandName=(brand:ProviderBrand)=>brands[brand].name;
export const providerClinicHost=(brand:ProviderBrand)=>brands[brand].clinicHost;
export function recognizedProviderBrands(question:string):ProviderBrand[]{
 return (Object.keys(brands) as ProviderBrand[]).filter(brand=>brands[brand].alias.test(question));
}

// Only these first-party URL patterns name an individual clinic branch.
export function officialPrivateBranch(doc:SearchDocument,area:Area):SearchDocument['place']{
 if(!doc.source.url)return;
 const url=new URL(doc.source.url);
 const host=url.hostname.replace(/^www\./,'');
 const parts=url.pathname.split('/').filter(Boolean);
 const isHiPrecision=host==='hi-precision.com.ph'&&parts.length===2&&parts[0]==='branch-collection';
 const isMedicalCityClinic=host==='themedicalcityclinic.com'&&parts.length===1
  &&doc.snippets.some(s=>/\bclinic information\b|\blocation\s*:/i.test(s))
  &&doc.snippets.some(s=>/\bdiagnostic services\b|\blaboratory\b/i.test(s));
 if(!isHiPrecision&&!isMedicalCityClinic)return;
 const title=doc.source.title.split(/\s+(?:\||[-–—])\s+/)[0].trim();
 if(!title||title.length>80||/\b(?:clinic information|branch locator|our locations|all branches|news|career|contact us)\b/i.test(title))return;
 const address=doc.snippets.flatMap(snippet=>snippet.split('\n')).map(line=>{
  const labeled=/\blocation\s*:\s*\|?\s*(.+?)(?=\s+(?:contact|email|operating hours|clinic hours)\b|$)/i.exec(line)?.[1];
  return (labeled??line).replace(/^[\s|]+|[\s|]+$/g,'');
 }).find(line=>line.length<=250&&matchesCity(line,area)&&
  /\b(?:\d{1,4}\s|avenue|ave\.?|street|road|highway|barangay|brgy\.?|mall|level|floor)\b/i.test(line));
 if(!address)return;
 const brand=isHiPrecision?brands.hiPrecision.name:'The Medical City Clinic';
 const name=title.toLowerCase().includes(brand.toLowerCase())?title:brand+' – '+title;
 return {name,address};
}
