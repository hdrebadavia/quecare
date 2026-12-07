import {useEffect,useRef,useState} from 'react';
import {ArrowRight,HeartPulse,Send,Sparkles,X,MapPin,RefreshCw} from 'lucide-react';
import {api,dateLabel} from '../api';
import type {Context} from '../ui';
import type {Place} from '../../shared/patient';
type Area={cityCode:string;barangayCode?:string;consent:true};
type Position={latitude:number;longitude:number;consent:true};
type Item={name:string;quantity:number;min:number|null;max:number|null;subtotalMin:number|null;subtotalMax:number|null;confidence:string|null;sources:string[]};
type Estimate={items:Item[];knownCount:number;missingCount:number;totalMin:number|null;totalMax:number|null;complete:boolean};
type Provider={name:string;address:string|null;area:string;phone:string|null;distanceKm:number|null;services:string[];estimate:Estimate;sources:string[];score:number};
type Source={id?:string;title:string;source:string;url?:string;updatedAt?:string;retrievedAt?:string;confidence?:string;excerpt?:string};
type Reply={answer:string;mode:string;code:string;conversationId:string;sources:Source[];costs?:Estimate;providers?:Provider[];area?:string;radius?:number;partial?:boolean;supplemental?:Source[];language?:'en'|'fil'};
type Chat={role:'user'|'assistant';text:string;reply?:Reply};
const money=(n:number)=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP',maximumFractionDigits:2}).format(n);
const range=(min:number|null,max:number|null,missing:string)=>min===null||max===null?missing:min===max?money(min):money(min)+' – '+money(max);
function usePlaces(parent:string|null){
 const [places,setPlaces]=useState<Place[]>([]);
 useEffect(()=>{let active=true;setPlaces([]);if(parent!==null)void api<{places:Place[]}>('/geography?parent='+encodeURIComponent(parent)).then(d=>{if(active)setPlaces(d.places);}).catch(()=>{});return()=>{active=false;};},[parent]);
 return places;
}
function LocationPicker({ctx,area,setArea,position,setPosition,radius,setRadius,busy}:{ctx:Context;area:Area|undefined;setArea:(value:Area|undefined)=>void;position:Position|undefined;setPosition:(value:Position|undefined)=>void;radius:number;setRadius:(n:number)=>void;busy:boolean}){
 const [region,setRegion]=useState(''),[province,setProvince]=useState(''),[city,setCity]=useState(''),[barangay,setBarangay]=useState(''),[status,setStatus]=useState('');
 const [profile,setProfile]=useState<{cityCode:string;city:string;province:string}|null>(null);
 const regions=usePlaces(''),children=usePlaces(region||null),cities=usePlaces(province||null),barangays=usePlaces(city||null);
 const cityOptions=province?cities:children.filter(p=>p.kind==='city');
 function clear(){setArea(undefined);setProfile(null);}
 const options=(list:Place[])=><><option value="">Select…</option>{list.map(p=><option key={p.code} value={p.code}>{p.name}</option>)}</>;
 async function registered(){try{const p=await api('/assistant/registered-area');if(!p?.cityCode){setStatus('No registered city. Select an area instead.');return;}setProfile({cityCode:p.cityCode,city:p.city,province:p.province});setStatus('Confirm the general area below.');}catch{setStatus('Could not read your registered area. Select an area instead.');}}
 function gps(){if(!navigator.geolocation){setStatus('Location is not available; select your area manually.');return;}setStatus('Requesting location…');navigator.geolocation.getCurrentPosition(p=>{setPosition({latitude:p.coords.latitude,longitude:p.coords.longitude,consent:true});setStatus('Location enabled for straight-line distance only. Confirm your general search area below.');},()=>{setStatus('Location was not available; select an area manually.');},{enableHighAccuracy:false,timeout:10000,maximumAge:60000});}
 return <details className="assistant-location" open={!area?true:undefined}><summary><MapPin size={15}/> {area?'Search area confirmed':'Choose a search area for external services'}</summary>
 <p className="muted">Only your confirmed city/barangay and public service names are sent to the search service. Optional GPS is used only by QueCare to calculate distance when provider coordinates are published.</p>
 <fieldset disabled={busy}>
 <div className="actions wrap">{ctx.user?.role==='patient'&&<button className="button secondary small" type="button" onClick={()=>void registered()}>Use registered area</button>}<button className="button secondary small" type="button" onClick={gps}>{position?'Update GPS':'Use my location'}</button>{position&&<button className="text-button" onClick={()=>{setPosition(undefined);setStatus('GPS removed.');}}>Remove GPS</button>}</div>
 {profile&&<div><p>{[profile.city,profile.province].filter(Boolean).join(', ')}</p><button type="button" className="button secondary small" onClick={()=>{setArea({cityCode:profile.cityCode,consent:true});setStatus('Registered city confirmed.');setProfile(null);}}>Confirm registered city</button></div>}
 <label>Region<select value={region} onChange={e=>{setRegion(e.target.value);setProvince('');setCity('');setBarangay('');clear();}}>{options(regions)}</select></label>
 {children.some(p=>p.kind==='province')&&<label>Province<select value={province} onChange={e=>{setProvince(e.target.value);setCity('');setBarangay('');clear();}}>{options(children.filter(p=>p.kind==='province'))}</select></label>}
 <label>City / municipality<select value={city} onChange={e=>{setCity(e.target.value);setBarangay('');clear();}}>{options(cityOptions)}</select></label>
 <label>Barangay (optional)<select value={barangay} onChange={e=>{setBarangay(e.target.value);clear();}}>{options(barangays)}</select></label>
 <label>Search distance (when coordinates are available)<select value={radius} onChange={e=>setRadius(Number(e.target.value))}><option value={5}>5 km</option><option value={10}>10 km</option><option value={25}>25 km</option></select></label>
 <button type="button" className="button secondary small" disabled={!city} onClick={()=>{setArea({cityCode:city,barangayCode:barangay||undefined,consent:true});setStatus('Search area confirmed.');}}>Confirm search area</button>{area&&<button type="button" className="text-button" onClick={()=>{setArea(undefined);setStatus('Search area cleared.');}}>Clear area</button>}
 </fieldset>{status&&<small role="status">{status}</small>}</details>;
}
function Sources({sources}:{sources:Source[]}){
 if(!sources.length)return null;
 return <details><summary>Evidence and sources ({sources.length})</summary>{sources.map((s,i)=><div className="assistant-source" key={s.id??i}><strong>{s.url?<a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a>:s.title}</strong><small>{s.source} {s.confidence?' · '+s.confidence+' confidence':''}{s.retrievedAt?' · Retrieved '+dateLabel(s.retrievedAt):s.updatedAt?' · Updated '+dateLabel(String(s.updatedAt)):''}</small>{s.excerpt&&<p className="preserve-lines">{s.excerpt}</p>}</div>)}</details>;
}
function Research({r}:{r:Reply}){
 if(!r.costs)return r.supplemental?.length?<div className="assistant-results"><h4>Published assistance information</h4><Sources sources={r.supplemental}/></div>:null;const c=r.costs;
 const missingPrice=r.language==='fil'?'Walang nahanap na inilathalang presyo':'No published price found';
 return <div className="assistant-results"><small>{r.area} · PHP · indicative external costs</small>{r.partial&&<p>Some searches were unavailable. Results may be incomplete.</p>}
 <div className="assistant-estimate"><h4>{c.complete?'Estimated total (listed services)':c.knownCount?'Partial total (published prices only)':'Estimated total'}</h4><strong>{range(c.totalMin,c.totalMax,missingPrice)}</strong><small>{c.knownCount} of {c.items.length} services with published prices. {c.missingCount>0?'Only published prices are included in the total.':''}</small></div>
 {c.items.map(i=><div className="assistant-result-row" key={i.name}><strong>{i.name} × {i.quantity}</strong><span>{range(i.subtotalMin,i.subtotalMax,missingPrice)}</span>{i.min!==null&&<small>Unit price: {range(i.min,i.max,missingPrice)}{i.confidence?' · '+i.confidence+' confidence':''}</small>}{i.sources.length>0&&<small>Evidence: {i.sources.map((id,j)=><span key={id}>{j>0?', ':''}<a href={id} target="_blank" rel="noopener noreferrer">Source {r.sources.findIndex(s=>s.id===id)+1}</a></span>)}</small>}</div>)}
 {r.supplemental?.length? <><h4>Published requirements / assistance</h4><Sources sources={r.supplemental}/></>:null}<h4>Provider options</h4><small>Ranked by published affordability, service coverage, known proximity and source reliability — not clinical quality. Confirm the details independently.</small>
 {!r.providers?.length&&<p>No verifiable provider matches found.</p>}
 {r.providers?.map((p,i)=><div className="assistant-provider" key={i}><strong>{i+1}. {p.name}</strong><small>{p.address||p.area} · {p.distanceKm===null?'Distance not verified':p.distanceKm+' km straight-line'}{p.phone?' · '+p.phone:''}</small><p>{p.services.join(', ')}</p><small>{p.estimate.knownCount?(p.estimate.complete?'Estimated provider total':'Partial provider estimate')+': ':''}{range(p.estimate.totalMin,p.estimate.totalMax,missingPrice)}</small>{p.estimate.missingCount>0&&<small>{p.estimate.missingCount} service price(s) unknown</small>}<small>{p.sources.map((id,j)=><span key={id}>{j>0?', ':''}<a href={id} target="_blank" rel="noopener noreferrer">Source {r.sources.findIndex(s=>s.id===id)+1}</a></span>)}</small></div>)}
 </div>;
}
export function Assistant({ctx,onClose}:{ctx:Context;onClose:()=>void}){
 const [question,setQuestion]=useState(''),[messages,setMessages]=useState<Chat[]>([]),[busy,setBusy]=useState(false),[area,setArea]=useState<Area>(),[position,setPosition]=useState<Position>(),[radius,setRadius]=useState(10),[language,setLanguage]=useState<'auto'|'en'|'fil'>('auto');
 const conversation=useRef(crypto.randomUUID()),last=useRef(Date.now()),running=useRef(false),generation=useRef(0),body=useRef<HTMLDivElement>(null);
 function reset(){const old=conversation.current;conversation.current=crypto.randomUUID();generation.current++;last.current=Date.now();setMessages([]);setQuestion('');setArea(undefined);setPosition(undefined);setBusy(false);running.current=false;void api('/assistant/reset','POST',{conversationId:old}).catch(()=>{});}
 useEffect(()=>{const timer=setInterval(()=>{if(Date.now()-last.current>=1800000)reset();},30000);return()=>{clearInterval(timer);void api('/assistant/reset','POST',{conversationId:conversation.current}).catch(()=>{});};},[]);
 useEffect(()=>{body.current?.scrollTo({top:body.current.scrollHeight,behavior:'smooth'});},[messages,busy]);
 async function ask(q:string){if(running.current||q.trim().length<2)return;if(Date.now()-last.current>=1800000){reset();return;}const current=generation.current;running.current=true;last.current=Date.now();setMessages(m=>[...m,{role:'user',text:q}].slice(-20) as Chat[]);setQuestion('');setBusy(true);
 try{const r=await api<Reply>('/assistant','POST',{facilityId:ctx.facility.id,question:q,conversationId:conversation.current,area,location:position,radius,...(language!=='auto'?{language}:{})});if(current===generation.current)setMessages(m=>[...m,{role:'assistant',text:r.answer,reply:r}]);}
 catch(e){if(current===generation.current)setMessages(m=>[...m,{role:'assistant',text:(e as Error).message}]);}
 finally{if(current===generation.current){running.current=false;setBusy(false);}}}
 return <div className="assistant-backdrop"><aside className="assistant-panel" role="dialog" aria-modal="true" aria-label="QueCare information assistant"><header><span className="mini-icon"><Sparkles size={23}/></span><div><h2>Ask QueCare</h2><small>Service and external cost guidance</small></div><button className="icon-button" onClick={reset} aria-label="Start new conversation" title="Start new conversation"><RefreshCw size={18}/></button><button className="icon-button" onClick={onClose} aria-label="Close assistant"><X size={21}/></button></header>
 <div className="assistant-body" ref={body}><div className="assistant-intro"><HeartPulse size={35}/><h3>How can I help?</h3><p>Ask about QueCare or the cost of services recommended by your healthcare professional.</p><small>Do not enter personal information, diagnoses, results, or health records. No medical advice. Conversation expires after 30 minutes.</small></div>
 <LocationPicker {...{ctx,area,setArea,position,setPosition,radius,setRadius,busy}}/>
 <label className="assistant-language">Language <select value={language} disabled={busy} onChange={e=>setLanguage(e.target.value as typeof language)}><option value="auto">Auto (English / Filipino / Taglish)</option><option value="en">English</option><option value="fil">Filipino</option></select></label>
 {!messages.length&&<div className="suggested-questions">{['How do I get a queue number?','How do I book an appointment?','Estimate the cost of CBC and urinalysis','Where can I get a chest X-ray?'].map(q=><button key={q} disabled={busy} onClick={()=>void ask(q)}>{q}<ArrowRight size={15}/></button>)}</div>}
 <div aria-live="polite">{messages.map((m,i)=><div key={i} className={'chat-message '+m.role}><span className="chat-label">{m.role==='user'?'YOU':m.reply?.mode==='research'?'QUECARE · WEB RESEARCH':m.reply?.mode==='directory'?'QUECARE · APPROVED DIRECTORY':'QUECARE'}</span><p className="preserve-lines">{m.text}</p>{m.reply&&<><Research r={m.reply}/><Sources sources={m.reply.sources}/></>}</div>)}{busy&&<p className="muted" role="status">Checking information and published evidence…</p>}</div></div>
 <form className="assistant-input" onSubmit={e=>{e.preventDefault();void ask(question);}}><input aria-label="Ask a question" placeholder="Ask about services or costs…" value={question} onChange={e=>setQuestion(e.target.value)} minLength={2} maxLength={1500} required disabled={busy}/><button className="button primary" type="submit" disabled={busy||question.trim().length<2} aria-label="Send question"><Send size={18}/></button></form><small className="assistant-disclaimer">Estimates are not quotations · Confirm with the provider</small></aside></div>;
}
