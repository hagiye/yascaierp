import { expect,it } from 'vitest';
import { notificationLinkSchema,notificationQuerySchema } from './notifications.js';
import { orderNotificationsSchema } from './orders.js';
const id='00000000-0000-4000-8000-000000000001';
it('supports legacy business links and authorized planning sources while rejecting external destinations',()=>{
 for(const link of ['/orders/'+id,'/forecasting','/planning','/planning?runId='+id,'/planning?planId='+id,'/notifications?sourceId='+id,'/reports/runs/'+id]){
  expect(notificationLinkSchema.safeParse(link).success).toBe(true);
  expect(orderNotificationsSchema.safeParse({items:[{id,title:'DEMO/UNAPPROVED',message:'Test',link,createdAt:'2026-11-29T00:00:00.000Z',readAt:null}],unreadCount:1,hasMore:false}).success).toBe(true);
 }
 for(const link of ['//example.invalid','https://example.invalid','javascript:alert(1)','/planning?runId=invalid','/notifications?recipientId='+id])expect(notificationLinkSchema.safeParse(link).success).toBe(false);
 expect(notificationQuerySchema.safeParse({recipientId:id}).success).toBe(false);
});
