import { BadRequestException } from '@nestjs/common';
import { reportSnapshotSchema,type ReportQuery,type ReportSnapshot,type SessionUser } from '@yascai/shared';
import { Prisma } from '../generated/prisma/client.js';
import type { OrderTx } from '../orders/transaction.js';
import { visibleNotificationWhere } from '../orders/notifications.js';
import { assertReportAccess } from './catalog.js';
import { dateBounds,groupPeriod } from './calendar.js';
export const MAX_REPORT_ROWS=2000,MAX_SNAPSHOT_BYTES=4*1024*1024;
export type DataRow={id:string;occurredAt:Date;link:string|null;cells:Record<string,string|null>};
const dims=['productId','category','customerId','materialId','supplierId','batchId','assigneeId','planningRunId'] as const;
export async function reportDataset(tx:OrderTx,actor:SessionUser,q:ReportQuery):Promise<ReportSnapshot>{
 const s=assertReportAccess(actor,q),range=dateBounds(q);
 await tx.$queryRaw`SELECT set_config('statement_timeout','10000',true)`;
 const clock=await tx.$queryRaw<{cutoff:Date}[]>`SELECT transaction_timestamp() cutoff`;
 const conditions=[Prisma.sql`b."occurredAt">=${range.from} AND b."occurredAt"<${range.to}`];
 for(const key of dims)if(q[key])conditions.push(Prisma.sql`${Prisma.raw('b."'+key+'"')}=${q[key]}${key==='category'?Prisma.empty:Prisma.raw('::uuid')}`);
 if(q.status)conditions.push(Prisma.sql`b.status=${q.status}`);
 if(q.search)conditions.push(Prisma.sql`b.search ILIKE ${'%'+q.search.replace(/[\\%_]/g,'\\$&')+'%'}`);
 if(['MATERIAL_PROJECTION','FINANCE_CASH'].includes(q.kind)&&!q.planningRunId)conditions.push(Prisma.sql`b."planningRunId"=(SELECT id FROM "PlanningRun" ORDER BY "createdAt" DESC,id DESC LIMIT 1)`);
 if(q.kind==='NOTIFICATIONS'){
  // Delegate notification visibility to the exact same current-role predicate as the bell.
  const visible=await tx.notification.findMany({where:visibleNotificationWhere(actor),select:{id:true},take:MAX_REPORT_ROWS+1});
  if(visible.length>MAX_REPORT_ROWS)throw new BadRequestException('Too many visible notifications; use the notification center for older records');
  conditions.push(visible.length?Prisma.sql`b.id IN (${Prisma.join(visible.map(n=>n.id))})`:Prisma.sql`false`);
 }
 const rows=await tx.$queryRaw<DataRow[]>(Prisma.sql`WITH b AS (${Prisma.raw(s.sql)}) SELECT id,"occurredAt",link,cells FROM b WHERE ${Prisma.join(conditions,' AND ')} ORDER BY "occurredAt",id LIMIT ${MAX_REPORT_ROWS+1}`);
 return makeSnapshot(q,rows,clock[0]!.cutoff);
}
export function makeSnapshot(q:ReportQuery,rows:DataRow[],cutoff:Date):ReportSnapshot{
 const s=assertCatalog(q);if(rows.length>MAX_REPORT_ROWS)throw new BadRequestException('Report exceeds 2,000 rows. Narrow the filters; no partial totals were generated.');
 const totals=new Map<string,{key:string;group:string;sum:Prisma.Decimal;known:number;missing:number}>(),series=new Map<string,number>();
 const data=rows.map(r=>{const cells={...r.cells};for(const c of s.columns){const value=cells[c.key]??null;if(value!==null&&(c.kind==='DECIMAL'||c.kind==='INTEGER'))cells[c.key]=new Prisma.Decimal(value).toFixed(c.kind==='INTEGER'?0:6);if(c.kind==='DATE'&&value!==null)cells[c.key]=new Date(value).toISOString();if(c.total){const group=c.groupKey?cells[c.groupKey]??'Unspecified':'All',key=c.key+'\0'+group,t=totals.get(key)??{key:c.key,group,sum:new Prisma.Decimal(0),known:0,missing:0};if(value===null)t.missing++;else{t.sum=t.sum.plus(value);t.known++;}totals.set(key,t);}}const period=groupPeriod(r.occurredAt,q);series.set(period,(series.get(period)??0)+1);return {id:r.id,occurredAt:r.occurredAt.toISOString(),link:r.link,cells};});
 const snapshot=reportSnapshotSchema.parse({title:s.title,query:q,generatedAt:new Date().toISOString(),cutoff:cutoff.toISOString(),dateBasis:s.dateBasis,warnings:s.warnings,columns:s.columns,rows:data,totals:[...totals.values()].map(t=>({key:t.key,group:t.group,value:t.known?t.sum.toFixed(6):null,known:t.known,missing:t.missing})),series:[...series].sort(([a],[b])=>a.localeCompare(b)).map(([period,count])=>({period,count}))});
 if(Buffer.byteLength(JSON.stringify(snapshot))>MAX_SNAPSHOT_BYTES)throw new BadRequestException('Report snapshot exceeds 4 MB. Narrow the filters.');return snapshot;
}
import { reportCatalog } from './catalog.js';
function assertCatalog(q:ReportQuery){return reportCatalog[q.kind];}
