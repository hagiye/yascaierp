import { z } from 'zod';
import { procurementOptionsSchema,purchaseListSchema,purchaseDetailSchema,purchaseInputSchema,supplierInputSchema,budgetDecisionSchema,authorizePurchaseSchema,acknowledgePurchaseSchema,goodsReceiptInputSchema,incomingOptionsSchema,incomingSpecViewSchema,incomingSpecInputSchema,incomingSpecActionSchema,incomingLotViewSchema,incomingInspectionSchema,incomingReviewSchema,incomingPhysicalSchema } from '@yascai/shared';
import { request } from './api';
const get=async(path:string)=>(await request('/api'+path)).json();
const post=async(path:string,body:unknown,csrf:string)=>(await request('/api'+path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)})).json();
export async function getProcurementOptions(){return procurementOptionsSchema.parse(await get('/procurement/options'));}
export async function getPurchases(status=''){return purchaseListSchema.parse(await get('/procurement/requests'+(status?'?status='+encodeURIComponent(status):'')));}
export async function getPurchase(id:string){return purchaseDetailSchema.parse(await get('/procurement/requests/'+id));}
export async function createPurchase(input:unknown,csrf:string){return purchaseDetailSchema.parse(await post('/procurement/requests',purchaseInputSchema.parse(input),csrf));}
export async function createSupplier(input:unknown,csrf:string){return z.object({id:z.uuid(),code:z.string(),name:z.string()}).strict().parse(await post('/procurement/suppliers',supplierInputSchema.parse(input),csrf));}
export async function decideBudget(id:string,input:unknown,csrf:string){return purchaseDetailSchema.parse(await post('/procurement/requests/'+id+'/budget-decision',budgetDecisionSchema.parse(input),csrf));}
export async function authorizePurchase(id:string,input:unknown,csrf:string){return purchaseDetailSchema.parse(await post('/procurement/requests/'+id+'/authorize-purchase',authorizePurchaseSchema.parse(input),csrf));}
export async function acknowledgePurchase(id:string,input:unknown,csrf:string){return purchaseDetailSchema.parse(await post('/procurement/requests/'+id+'/acknowledge',acknowledgePurchaseSchema.parse(input),csrf));}
export async function receivePurchase(id:string,input:unknown,csrf:string){return purchaseDetailSchema.parse(await post('/procurement/requests/'+id+'/receipts',goodsReceiptInputSchema.parse(input),csrf));}
export async function getIncomingOptions(){return incomingOptionsSchema.parse(await get('/incoming/options'));}
export async function getIncomingSpecifications(){return z.array(incomingSpecViewSchema).parse(await get('/incoming/specifications'));}
export async function getIncomingSpecification(id:string){return incomingSpecViewSchema.parse(await get('/incoming/specifications/'+id));}
export async function createIncomingSpecification(input:unknown,csrf:string){return incomingSpecViewSchema.parse(await post('/incoming/specifications',incomingSpecInputSchema.parse(input),csrf));}
export async function reviewIncomingSpecification(id:string,action:string,input:unknown,csrf:string){return incomingSpecViewSchema.parse(await post('/incoming/specifications/'+id+'/'+action,incomingSpecActionSchema.parse(input),csrf));}
export async function getIncomingLots(){return z.array(z.object({id:z.uuid(),reference:z.string(),status:z.string(),material:z.string()}).strict()).parse(await get('/incoming/lots'));}
export async function getIncomingLot(id:string){return incomingLotViewSchema.parse(await get('/incoming/lots/'+id));}
export async function recordIncoming(id:string,input:unknown,csrf:string){return incomingLotViewSchema.parse(await post('/incoming/lots/'+id+'/measurements',incomingInspectionSchema.parse(input),csrf));}
export async function reviewIncoming(id:string,input:unknown,csrf:string){return incomingLotViewSchema.parse(await post('/incoming/lots/'+id+'/review',incomingReviewSchema.parse(input),csrf));}

export async function recordIncomingPhysical(id:string,input:unknown,csrf:string){return incomingLotViewSchema.parse(await post('/incoming/lots/'+id+'/physical-inspection',incomingPhysicalSchema.parse(input),csrf));}
