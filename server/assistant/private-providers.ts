import {citySearchName,matchesCity} from './location.js';
import type {SearchDocument} from './sources.js';
import type {Area} from './types.js';

const brands={
 hiPrecision:{name:'Hi-Precision Diagnostics',clinicHost:'hi-precision.com.ph/branch-collection/',alias:/\bhi[\s-]*precision\b/i},
 medicalCity:{name:'The Medical City',clinicHost:'themedicalcityclinic.com',alias:/\b(?:the\s+)?medical city\b|\btmc clinic\b/i},
};
export type ProviderBrand=keyof typeof brands;
export const providerBrandName=(brand:ProviderBrand)=>brands[brand].name;
export const providerClinicHost=(brand:ProviderBrand)=>brands[brand].clinicHost;
export function recognizedProviderBrands(question:string):ProviderBrand[]{
 return (Object.keys(brands) as ProviderBrand[]).filter(brand=>brands[brand].alias.test(question));
}

function branchAddress(snippets:string[],area:Area){
 const cityNames=[area.city,citySearchName(area)].sort((a,b)=>b.length-a.length);
 const addressWords=/\b(?:\d{1,4}\s|avenue|ave\.?|street|road|highway|barangay|brgy\.?|mall|level|floor)\b/i;
 for(const snippet of snippets){
  for(const line of snippet.split(/\n|\b(?=Clinic Hours|Operating Hours|Contact No|Email Address|Diagnostic Services|Mobile Number|Landline)\b/i)){
   const labeled=/\blocation\s*:\s*\|?\s*(.+)/i.exec(line)?.[1];
   const text=(labeled??line).trim().replace(/^\|\s*|\s*\|$/g,'');
   if(text.length<=250&&matchesCity(text,area)&&(labeled||addressWords.test(text)))return text;
   // Search snippets sometimes put the branch address and the page footer on one line.
   for(const city of cityNames){
    const index=text.toLowerCase().indexOf(city.toLowerCase());
    if(index<0)continue;
    const prefix=text.slice(Math.max(0,index-140),index+city.length).trim();
    if((labeled||addressWords.test(prefix))&&matchesCity(prefix,area))return area.city;
   }
  }
 }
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
 const address=branchAddress(doc.snippets,area);
 if(!address)return;
 const brand=isHiPrecision?brands.hiPrecision.name:'The Medical City Clinic';
 const name=title.toLowerCase().includes(brand.toLowerCase())?title:brand+' – '+title;
 return {name,address};
}
