import { batchActionSchema,batchListSchema,batchViewSchema,stageCompletionSchema } from '@yascai/shared';
import { request } from './api';
export async function getBatches(){return batchListSchema.parse(await(await request('/api/manufacturing/batches')).json());}
export async function getBatch(id:string){return batchViewSchema.parse(await(await request('/api/manufacturing/batches/'+id)).json());}
export async function batchAction(id:string,action:string,input:unknown,csrf:string){const body=action.endsWith('/submit')?stageCompletionSchema.parse(input):batchActionSchema.parse(input);return batchViewSchema.parse(await(await request('/api/manufacturing/batches/'+id+'/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)})).json());}
