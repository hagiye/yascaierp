import { orderListSchema,orderDetailSchema,orderOptionsSchema,customerSchema,contractSchema,orderNotificationsSchema,type NewOrder,type OrderDecision,type OrderQuery } from '@yascai/shared';
import { request } from './api';
const post=(path:string,body:unknown,csrfToken:string)=>request(path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify(body)});
export async function getOrderOptions(){return orderOptionsSchema.parse(await (await request('/api/orders/options')).json());}
export async function getOrders(query:Partial<OrderQuery>,inbox=false){const params=new URLSearchParams();for(const [key,value] of Object.entries(query))if(value!==undefined&&value!=='')params.set(key,String(value));return orderListSchema.parse(await (await request('/api/orders'+(inbox?'/inbox':'')+'?'+params)).json());}
export async function getOrder(id:string){return orderDetailSchema.parse(await (await request('/api/orders/'+id)).json());}
export async function createOrder(input:NewOrder,csrf:string){return orderDetailSchema.parse(await (await post('/api/orders',input,csrf)).json());}
export async function decideOrder(id:string,action:string,input:OrderDecision,csrf:string){return orderDetailSchema.parse(await (await post(`/api/orders/${id}/${action}`,input,csrf)).json());}
export async function addCustomer(input:unknown,csrf:string){return customerSchema.parse(await (await post('/api/customers',input,csrf)).json());}
export async function addContract(customerId:string,input:unknown,csrf:string){return contractSchema.parse(await (await post(`/api/customers/${customerId}/contracts`,input,csrf)).json());}
export async function getOrderNotifications(){return orderNotificationsSchema.parse(await (await request('/api/order-notifications')).json());}
export async function readOrderNotification(id:string,csrf:string){await post(`/api/order-notifications/${id}/read`,{},csrf);}
