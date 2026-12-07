import { z } from 'zod';
import type {ProviderBrand} from './private-providers.js';
export const inputSchema = z.object({
  facilityId:z.uuid(), question:z.string().trim().min(2).max(1500),
  conversationId:z.uuid().optional(), language:z.enum(['en','fil']).optional(),
  area:z.object({cityCode:z.string().regex(/^\d{9,10}$/),barangayCode:z.string().regex(/^\d{9,10}$/).optional(),consent:z.literal(true)}).optional(),
  location:z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),consent:z.literal(true)}).optional(),
  radius:z.union([z.literal(5),z.literal(10),z.literal(25)]).default(10)
}).strict();
export type Input = z.infer<typeof inputSchema>;
export type Language = 'en'|'fil';
export type Service = {name:string;quantity:number};
export type Intent = 'research'|'directory'|'greeting'|'clarify'|'invalid_quantity'|'out_of_scope'|'medical'|'emergency'|'unsafe'|'followup';
export type Decision = {intent:Intent;services:Service[];topic?:string;assistance?:boolean;requirements?:boolean;providerSearch?:boolean;providerBrands?:ProviderBrand[]};
export type Source = {id:string;title:string;source:string;url?:string;updatedAt?:string;retrievedAt?:string;confidence?:'higher'|'limited'|'low';excerpt?:string};
export type Evidence = {source:Source;service:string;provider?:string;area?:string;address?:string;phone?:string;min?:number;max?:number;coordinates?:{latitude:number;longitude:number};package?:boolean};
export type Area = {city:string;province:string;barangay?:string;query:string};
