import { warehouseOptionsSchema,transferListSchema,transferViewSchema,warehouseLotSchema,transferInputSchema,storeReceiptInputSchema } from '@yascai/shared';
import { request } from './api';
const get=async(path:string)=>(await request('/api/pre-delivery/'+path)).json();
const post=async(path:string,body:unknown,csrf:string)=>(await request('/api/pre-delivery/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)})).json();
export async function getWarehouseOptions(){return warehouseOptionsSchema.parse(await get('options'));}
export async function getTransfers(){return transferListSchema.parse(await get('transfers'));}
export async function getTransfer(id:string){return transferViewSchema.parse(await get('transfers/'+id));}
export async function getFinishedLot(id:string){return warehouseLotSchema.parse(await get('lots/'+id));}
export async function requestTransfer(input:unknown,csrf:string){return transferViewSchema.parse(await post('transfers',transferInputSchema.parse(input),csrf));}
export async function receiveTransfer(id:string,input:unknown,csrf:string){return transferViewSchema.parse(await post('transfers/'+id+'/receipts',storeReceiptInputSchema.parse(input),csrf));}
