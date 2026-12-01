import { notificationCenterSchema,notificationPreferencesSchema,notificationSourceSchema,type NotificationQuery } from '@yascai/shared';
import { request } from './api';
export async function getNotifications(q:NotificationQuery){const params=new URLSearchParams();for(const [k,v] of Object.entries(q))if(v!==undefined&&v!=='')params.set(k,String(v));return notificationCenterSchema.parse(await (await request('/api/notifications?'+params)).json());}
async function post(path:string,body:unknown,csrf:string){return request('/api/notifications'+path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)});}
export async function changeNotification(id:string,action:'read'|'acknowledge',csrf:string){await post('/'+id+'/'+action,{},csrf);}
export async function getNotificationPreferences(){return notificationPreferencesSchema.parse(await (await request('/api/notifications/preferences')).json());}
export async function getNotificationSource(id:string){return notificationSourceSchema.parse(await (await request('/api/notifications/'+id+'/source')).json());}
export async function saveNotificationPreferences(mutedDepartments:string[],csrf:string){return notificationPreferencesSchema.parse(await (await post('/preferences',{mutedDepartments},csrf)).json());}
