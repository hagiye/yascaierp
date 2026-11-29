import { materialOptionsSchema,materialRequestViewSchema,materialsOverviewSchema,materialRequestInputSchema,allocationInputSchema,reservationInputSchema,materialIssueInputSchema } from '@yascai/shared';
import { request } from './api';
const post=async(path:string,body:unknown,csrf:string)=> (await request('/api/materials'+path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)})).json();
export async function getMaterials(){return materialsOverviewSchema.parse(await(await request('/api/materials')).json());}
export async function getMaterialOptions(){return materialOptionsSchema.parse(await(await request('/api/materials/options')).json());}
export async function getMaterialRequest(id:string){return materialRequestViewSchema.parse(await(await request('/api/materials/requests/'+id)).json());}
export async function createMaterialRequest(body:unknown,csrf:string){return materialRequestViewSchema.parse(await post('/requests',materialRequestInputSchema.parse(body),csrf));}
export async function prepareAllocation(id:string,body:unknown,csrf:string){return materialRequestViewSchema.parse(await post('/requests/'+id+'/prepare-batch',allocationInputSchema.parse(body),csrf));}
export async function reserveMaterial(id:string,body:unknown,csrf:string){return materialRequestViewSchema.parse(await post('/requests/'+id+'/reservations',reservationInputSchema.parse(body),csrf));}
export async function issueMaterial(id:string,body:unknown,csrf:string){return materialRequestViewSchema.parse(await post('/reservations/'+id+'/issue',materialIssueInputSchema.parse(body),csrf));}
