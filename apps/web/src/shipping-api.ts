import { shippingOptionsSchema,shipmentListSchema,shipmentViewSchema,shipmentInputSchema,shipmentReturnSchema,batchActionSchema } from '@yascai/shared';
import { request } from './api';
const get=async(path:string)=>(await request('/api/shipping/'+path)).json();
const post=async(path:string,input:unknown,csrf:string)=>(await request('/api/shipping/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(input)})).json();
export async function getShippingOptions(){return shippingOptionsSchema.parse(await get('options'));}
export async function getShipments(orderId=''){return shipmentListSchema.parse(await get('shipments'+(orderId?'?orderId='+encodeURIComponent(orderId):'')));}
export async function getShipment(id:string){return shipmentViewSchema.parse(await get('shipments/'+id));}
export async function confirmShipment(input:unknown,csrf:string){return shipmentViewSchema.parse(await post('shipments',shipmentInputSchema.parse(input),csrf));}
export async function requestShipmentReturn(id:string,input:unknown,csrf:string){return shipmentViewSchema.parse(await post('shipments/'+id+'/request-return',batchActionSchema.parse(input),csrf));}
export async function receiveShipmentReturn(id:string,input:unknown,csrf:string){return shipmentViewSchema.parse(await post('shipments/'+id+'/receive-return',shipmentReturnSchema.parse(input),csrf));}
