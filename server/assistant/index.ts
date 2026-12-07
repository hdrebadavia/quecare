import {Router} from 'express';
import {rateLimit,ipKeyGenerator} from 'express-rate-limit';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {pool} from '../db.js';
import {inputSchema,type Source,type Language,type Decision} from './types.js';
import {classify} from './classifier.js';
import {language,message,type MessageCode} from './responses.js';
import {previous,remember,forget} from './context.js';
import {resolveArea} from './location.js';
import {research} from './research.js';
import {estimate} from './estimator.js';
import {rankProviders} from './providers.js';
export const assistantRouter=Router();
const rate=rateLimit({windowMs:3600000,limit:req=>req.user?20:10,standardHeaders:true,legacyHeaders:false,
 keyGenerator:req=>req.user?'user:'+req.user.id:'guest:'+ipKeyGenerator(req.ip??'0.0.0.0'),
 skip:()=>process.env.NODE_ENV==='test',
 handler:(req,res)=>res.status(429).json({error:message('rate',language(String(req.body?.question??''))),code:'rate'})});
function owner(req:import('express').Request,res:import('express').Response){
 if(req.user)return 'user:'+req.user.id;
 const existing=z.uuid().safeParse(req.cookies.quecare_assistant);
 const id=existing.success?existing.data:randomUUID();
 res.cookie('quecare_assistant',id,{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',maxAge:1800000,path:'/api/assistant'});
 return 'guest:'+id;
}
function template(code:MessageCode,lang:Language){return {answer:message(code,lang),code,mode:['medical','emergency','unsafe'].includes(code)?'safety':'template',sources:[]};}
type DirectoryRow={title:string;content:string;requirements:string;source:string;updated_at:string|Date;kind:string};
export function directoryAnswer(rows:DirectoryRow[],decision:Decision,lang:Language){
 const words=(decision.topic??'').split(' ');
 const matches=rows.map(r=>({r,score:words.reduce((n,w)=>n+((r.title+' '+r.content+' '+r.kind).toLowerCase().includes(w)?1:0),0)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,3).map(x=>x.r);
 if(!matches.length)return template('directory_missing',lang);
 return {answer:matches.map(r=>r.title+': '+r.content+(r.requirements?' '+(lang==='fil'?'Mga kailangan: ':'Requirements: ')+r.requirements:'')).join('\n\n'),mode:'directory',code:'ok',sources:matches.map(r=>({title:r.title,source:r.source||'Approved facility directory',updatedAt:r.updated_at}))};
}
assistantRouter.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
assistantRouter.get('/registered-area',async(req,res)=>{
 if(req.user?.role!=='patient')return res.status(403).json({error:'Patient sign-in required.'});
 const row=(await pool.query('SELECT city_code FROM patients WHERE user_id=$1',[req.user.id])).rows[0];
 const area=row?.city_code?resolveArea({cityCode:row.city_code,consent:true}):undefined;
 return res.json(area?{cityCode:row.city_code,city:area.city,province:area.province}:null);
});
assistantRouter.post('/',rate,async(req,res)=>{
 const d=inputSchema.parse(req.body);
 const lang=language(d.question,d.language), id=d.conversationId??randomUUID(), who=owner(req,res);
 const decision=classify(d.question,previous(id,who,d.facilityId));
 const reply=(data:object)=>res.json({...data,conversationId:id});
 if(decision.intent==='directory'){
  const rows=(await pool.query("SELECT title,content,requirements,source,updated_at,kind FROM information WHERE approved AND kind IN ('faq','service') AND (facility_id=$1 OR facility_id IS NULL)",[d.facilityId])).rows;
  remember(id,who,d.facilityId,decision);
  return reply(directoryAnswer(rows,decision,lang));
 }
 if(decision.intent!=='research'){
  if(decision.intent==='greeting'||decision.intent==='clarify'||decision.intent==='invalid_quantity'||decision.intent==='out_of_scope'||decision.intent==='medical'||decision.intent==='emergency'||decision.intent==='unsafe')return reply(template(decision.intent,lang));
  return reply(template('clarify',lang));
 }
 remember(id,who,d.facilityId,decision);
 const area=resolveArea(d.area);
 if(!area)return reply(template('clarify',lang));
 if(!process.env.BRAVE_SEARCH_API_KEY)return reply(template('unavailable',lang));
 try{
  const result=await research(decision.services,area,{assistance:decision.assistance,requirements:decision.requirements,providerSearch:decision.providerSearch,providerBrands:decision.providerBrands,radius:d.radius},AbortSignal.timeout(45000));
  const costs=estimate(decision.services,result.evidence),providers=rankProviders(decision.services,result.evidence,d.location,d.radius);
  const sourceMap=new Map<string,Source>();
  for(const source of [...result.evidence.map(e=>e.source),...result.supplemental]){const old=sourceMap.get(source.id);sourceMap.set(source.id,{...source,excerpt:[...new Set([...(old?.excerpt?.split('\n')??[]),source.excerpt??''])].filter(Boolean).join('\n')});}
  const sources=[...sourceMap.values()];
  // No invented costs, recommendations, or free-form model answers.
  const answer=lang==='fil'?'Narito ang pagtatantiya para lamang sa mga serbisyong nakalista sa ibaba. Kung may kulang na inirekomendang serbisyo, itanong ito nang hiwalay o kumpirmahin sa provider. Hindi ito opisyal na quotation o medikal na payo. Kumpirmahin ang presyo, serbisyo, at availability sa provider.':'Here are estimates based on published web evidence for the recognized services shown below. If a recommended service is missing, ask about it separately or confirm with a provider. These are not quotations or medical advice. Confirm prices, services, and availability with the provider.';
  return reply({answer:!costs.knownCount&&!providers.length&&!result.supplemental.length?message('no_evidence',lang):answer,code:'ok',mode:'research',sources,costs:decision.services.length?costs:undefined,providers,supplemental:result.supplemental,area:area.query,radius:d.radius,partial:result.partial,language:lang});
 }catch{return reply(template('unavailable',lang));}
});
assistantRouter.post('/reset',(req,res)=>{
 const id=z.uuid().parse(req.body.conversationId);forget(id,owner(req,res));res.json({success:true});
});
