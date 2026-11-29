import { batchListSchema,releaseViewSchema,qualityViewSchema,finalProductionInputSchema,releaseDecisionSchema,qualityInspectionSchema,dispositionInputSchema,batchActionSchema } from '@yascai/shared';
import { request } from './api';
const get=async(path:string)=>(await request('/api/qa/'+path)).json();
const post=async(id:string,action:string,body:unknown,csrf:string)=>(await request(`/api/qa/batches/${id}/${action}`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)})).json();
export async function getReleaseQueue(){return batchListSchema.parse(await get('batches'));}
export async function getRelease(id:string){return releaseViewSchema.parse(await get('batches/'+id));}
export async function recordFinalProduction(id:string,input:unknown,csrf:string){return releaseViewSchema.parse(await post(id,'production-record',finalProductionInputSchema.parse(input),csrf));}
export async function decideRelease(id:string,input:unknown,csrf:string){return releaseViewSchema.parse(await post(id,'decision',releaseDecisionSchema.parse(input),csrf));}
export async function getFinalInspection(id:string){return qualityViewSchema.parse(await get('batches/'+id+'/final'));}
export async function finalQualityAction(id:string,action:string,input:unknown,csrf:string){const body=action==='measurements'?qualityInspectionSchema.parse(input):action.endsWith('/disposition')?dispositionInputSchema.parse(input):batchActionSchema.parse(input);return qualityViewSchema.parse(await post(id,'final/'+action,body,csrf));}
