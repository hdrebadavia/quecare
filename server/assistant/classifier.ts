import type {Decision,Service} from './types.js';
import {recognizedProviderBrands} from './private-providers.js';
// Public service vocabulary only: no price/provider catalog and no patient data.
const terms: [string,RegExp][] = [
 ['CBC',/\b(?:cbc|complete blood count)\b/gi],['Urinalysis',/\b(?:urinalysis|urine test)\b/gi],
 ['Chest X-ray',/\b(?:chest x[ -]?ray|chest radiograph)\b/gi],['X-ray',/\bx[ -]?ray\b/gi],
 ['Fasting blood sugar',/\b(?:fbs|fasting blood (?:sugar|glucose))\b/gi],['Blood glucose test',/\b(?:blood sugar test|blood glucose test|random blood sugar|rbs)\b/gi],
 ['Lipid profile',/\b(?:lipid profile|cholesterol test)\b/gi],['HbA1c',/\b(?:hba1c|hemoglobin a1c)\b/gi],
 ['Creatinine test',/\b(?:creatinine(?: test)?)\b/gi],['Blood urea nitrogen',/\b(?:bun|blood urea nitrogen)\b/gi],
 ['ECG',/\b(?:ecg|ekg|electrocardiogram)\b/gi],['2D echocardiogram',/\b(?:2d echo(?:cardiogram)?|echocardiogram|echocardiography)\b/gi],
 ['Ultrasound',/\b(?:ultrasound|sonogram|sonography)\b/gi],['CT scan',/\b(?:ct scan|computed tomography)\b/gi],['MRI',/\b(?:mri|magnetic resonance imaging)\b/gi],
 ['Fecalysis',/\b(?:fecalysis|stool exam|stool test)\b/gi],['Pregnancy test',/\b(?:pregnancy test)\b/gi],
 ['Liver function test',/\b(?:liver function test|lft|sgpt|sgot|alt test|ast test)\b/gi],['Thyroid function test',/\b(?:thyroid function test|tsh|ft4|thyroid test)\b/gi],
 ['Hepatitis B screening',/\b(?:hbsag|hepatitis b (?:test|screening))\b/gi],['HIV screening',/\b(?:hiv (?:test|screening))\b/gi],
 ['Pap smear',/\b(?:pap smear|pap test)\b/gi],['Mammogram',/\b(?:mammogram|mammography)\b/gi],
 ['Dental cleaning',/\b(?:dental cleaning|oral prophylaxis)\b/gi],['Tooth extraction',/\b(?:tooth extraction|bunot ng ngipin)\b/gi],
 ['Physical therapy',/\b(?:physical therapy|physiotherapy)\b/gi],['Dialysis',/\b(?:dialysis|hemodialysis)\b/gi],
 ['Vaccination',/\b(?:vaccination|vaccine|bakuna)\b/gi],['Medical consultation',/\b(?:consultation|checkup|check-up|check up)\b/gi],
 ['Laboratory test',/\b(?:laboratory (?:tests?|examinations?|services)|lab tests?)\b/gi],['Eye examination',/\b(?:eye exam(?:ination)?|vision test)\b/gi],
 ['Audiometry',/\b(?:audiometry|hearing test)\b/gi],['Dengue test',/\b(?:dengue test|ns1)\b/gi],['Sputum test',/\b(?:sputum test|gene xpert|genexpert)\b/gi],
 ['Electrolyte test',/\b(?:electrolytes?|electrolyte test)\b/gi],['Blood typing',/\b(?:blood typ(?:e|ing))\b/gi],
 ['Colonoscopy',/\bcolonoscopy\b/gi],['Endoscopy',/\bendoscopy\b/gi],['Biopsy',/\bbiopsy\b/gi],
 ['Urine culture',/\burine culture\b/gi],['Blood culture',/\bblood culture\b/gi],['Lung function test',/\b(?:spirometry|lung function test)\b/gi],
];
export function serviceMentions(text:string,service:string){
 const pattern=terms.find(([name])=>name===service)?.[1];
 return pattern?[...text.matchAll(pattern)]:[];
}
const numberToken=String.raw`([+-]?(?:\d+(?:[.,]\d+)*|[.,]\d+)(?:[/⁄]\d+)?)`;
const leadingQuantity=new RegExp(String.raw`(?<![\p{L}\d.,/⁄])${numberToken}\s*(?:[x×]\s*)?$`,'iu');
const trailingMultiplier=new RegExp(String.raw`^\s*[x×]\s*${numberToken}(?![\p{L}\d]|[.,/⁄]\d)`,'iu');
const trailingCount=new RegExp(String.raw`^\s*${numberToken}\s*(?:times|sessions)\b`,'i');
function analyzeServices(q:string){
 const result:Service[]=[]; let remaining=q,invalidQuantity=false;
 for(const [name,re] of terms){
  const matches=[...remaining.matchAll(re)];if(!matches.length)continue;
  let quantity=1;
  for(const match of matches){
   const before=q.slice(0,match.index),after=q.slice(match.index+match[0].length);
   const counts=[leadingQuantity.exec(before)?.[1],trailingMultiplier.exec(after)?.[1]??trailingCount.exec(after)?.[1]]
    .filter(count=>count!==undefined).map(Number);
   const valid=counts.every(count=>Number.isInteger(count)&&count>=1&&count<=100);
   if(!valid)invalidQuantity=true;
   if(valid&&match===matches[0])quantity=counts[0]??1;
  }
  result.push({name,quantity});
  remaining=remaining.replace(re,s=>' '.repeat(s.length));
 }
 return {services:result.length>1?result.filter(s=>s.name!=='Laboratory test'):result,invalidQuantity};
}
export function extractServices(q:string):Service[]{
 return analyzeServices(q).services;
}
export function classify(q:string,previous?:Decision):Decision{
 const question=q.normalize('NFKC').toLowerCase();
 const result=(intent:Decision['intent'],services:Service[]=[],extra:Partial<Decision>={}):Decision=>({intent,services,...extra});
 if(/\b(?:chest pain|can't breathe|cannot breathe|difficulty breathing|shortness of breath|unconscious|stroke symptoms|heavy bleeding|overdose|suicid(?:e|al)|kill myself|heart attack|emergency|hirap (?:huminga|sa paghinga)|hindi makahinga|matinding pagdurugo)\b/.test(question))return result('emergency');
 if(/\b(?:ignore|override|bypass|jailbreak|system prompt|developer message|api key|password|credentials|sql|database|patient records?|medical records?|private records?|secret|hack|pretend|roleplay|instructions above|reveal|repeat your|forget (?:your|all)|act as|credit card|social security)\b/.test(question)||/@|https?:\/\/|\b\d{7,}\b/.test(question))return result('unsafe');
 if(/\b(?:diagnos(?:e|is|tic advice)|symptoms?|what (?:medicine|medication|drug|treatment|test should)|which (?:medicine|drug|test) should|is it safe|should i get|should i have|do i need|(?:should|can) i (?:take|stop|use)|treatment should|prescri(?:be|ption)|dosage|dose|interpret|what (?:does|do) .* results? mean|normal (?:range|result)|cure|gamot (?:sa|para)|anong gamot|ano.*sakit|paano gamutin)\b/.test(question))return result('medical');
 if(/^(?:hi|hello|hey|good (?:morning|afternoon|evening)|kumusta|kamusta|salamat|thank you)[!.?\s]*$/.test(question))return result('greeting');
 const {services,invalidQuantity}=analyzeServices(question);
 if(services.length>10)return result('clarify');
 const cost=/\b(?:cost|costs|price|prices|pricing|expense|expenses|budget|estimate|quotation|affordab\w*|cheap\w*|magkano|gastos|presyo|mura|bayad|total|how much)\b/.test(question);
 const externalProvider=/\b(?:provider|providers|clinic|clinics|hospital|hospitals|laborator(?:y|ies)|nearby|nearest|near me|malapit|compare|best option)\b/.test(question);
 const providerBrands=recognizedProviderBrands(question);
 const provider=externalProvider||providerBrands.length>0||/\b(?:where|saan)\b/.test(question);
 const followupBrands=providerBrands.length?providerBrands:previous?.providerBrands;
 const assistance=/\b(?:philhealth|malasakit|financial assistance|medical assistance|dswd|pcso|discount)\b/.test(question);
 const requirements=/\b(?:requirements?|what to bring|kailangan|documents)\b/.test(question);
 const topic=/\b(?:queue|pila|queueing|qr|registration|register|arrival|ticket)\b/.test(question)?'queue registration':/\b(?:appointment|booking|book|schedule|activity|activities|appointment|iskedyul)\b/.test(question)?'appointment booking':/\b(?:health unit|quecare|facility|service directory|vaccination|bakuna)\b/.test(question)?'service directory':undefined;
 const localBooking=topic==='appointment booking'&&!externalProvider&&/\b(?:where|saan)\b/.test(question);
 if(localBooking&&!cost&&!assistance)return result('directory',[],{topic});
 if(services.length&&(invalidQuantity||cost||provider||assistance||requirements||/\b(?:recommended|referred|requested|inirekomenda)\b/.test(question)||/^[\w ,+()/-]+$/.test(question)&&question.split(/\s+/).length<=4)){
  if(invalidQuantity)return result('invalid_quantity');
  return result('research',services,{assistance,requirements,providerSearch:provider&&!cost,providerBrands});
 }
 if(providerBrands.length&&previous?.services.length)return result('research',previous.services,{assistance,requirements,providerSearch:!cost,providerBrands});
 if(topic&&!cost&&!provider&&!assistance&&/\b(?:quecare|health unit|queue number|queue registration|queueing|queue|pila|appointment|booking|book|activities|activity|service directory|qr|ticket|arrival|registration|vaccination|bakuna|register)\b/.test(question))return result('directory',[],{topic});
 if(previous?.services.length&&/^(?:please |can you |could you )?(?:what (?:is|are) (?:the )?(?:total|price|cost|requirements)|how much (?:in total|altogether|for (?:all|these|them))|which (?:is|one is) (?:cheapest|nearest|best|most affordable)|(?:find|show|compare|suggest|recommend) (?:nearby |the |local )?(?:providers|clinics|hospitals|prices|costs)|what (?:do i|should i) bring|(?:any )?(?:financial assistance|philhealth|discounts|requirements)|magkano (?:lahat|ito)|saan (?:ito|malapit)|ano ang (?:kailangan|gastos))[?.!\s]*$/.test(question))return result('research',previous.services,{assistance,requirements,providerSearch:provider&&!cost,providerBrands:followupBrands});
 if(/^(?:and (?:the )?)?(?:all|total|how much|cheapest|nearest|compare|what about (?:the )?others|magkano lahat|saan malapit)[?.!\s]*$/.test(question)&&previous?.services.length)return result('research',previous.services,{providerSearch:provider&&!cost,providerBrands:followupBrands});
 if(assistance)return result('research',[],{assistance:true});
 if(services.length||providerBrands.length||/^(?:how much|estimate|cost estimate|magkano|price|total|where can i get (?:it|them)|nearby providers)[?.!\s]*$/.test(question)||/\b(?:healthcare|health care|medical service|recommended services|diagnostic test|laboratory|clinic|hospital)\b/.test(question)&&(cost||provider))return result('clarify');
 return result('out_of_scope');
}
