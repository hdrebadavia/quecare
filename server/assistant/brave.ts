import { contextDocuments, documents, placeDocuments } from './sources.js';

export class BraveSearchError extends Error {
 constructor(readonly status:number) {
  super('Search unavailable');
 }
}

async function request(path:string,params:Record<string,string>,signal:AbortSignal){
 const key=process.env.BRAVE_SEARCH_API_KEY;
 if(!key)throw new Error('Search is not configured');
 const url=new URL('/res/v1/'+path,'https://api.search.brave.com');
 for(const [name,value] of Object.entries({country:'PH',search_lang:'en',...params}))url.searchParams.set(name,value);
 const response=await fetch(url,{
  headers:{Accept:'application/json','X-Subscription-Token':key},
  signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),
  redirect:'error',
 });
 if(!response.ok)throw new BraveSearchError(response.status);
 return response.json();
}

export async function braveSearch(query:string,signal:AbortSignal){
 return documents(await request('web/search',{
  q:query,count:'10',extra_snippets:'true',safesearch:'strict',text_decorations:'false',
 },signal));
}

export async function bravePlaces(query:string,location:string,signal:AbortSignal){
 return placeDocuments(await request('local/place_search',{q:query,location,count:'10'},signal));
}

export async function braveContext(query:string,signal:AbortSignal){
 return contextDocuments(await request('llm/context',{
  q:query,maximum_number_of_urls:'8',maximum_number_of_tokens:'4096',safesearch:'strict',
 },signal));
}
