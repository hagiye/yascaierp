import { BadRequestException,ForbiddenException,Inject,Injectable,Logger,NotFoundException,OnApplicationBootstrap,OnModuleDestroy,StreamableFile } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash,randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { reportCatalogSchema,reportDefinitionSchema,reportRecipientsSchema,reportRunSchema,reportRunSummarySchema,reportSnapshotSchema,type ReportQuery,type ReportRequest,type ReportRunSummary,type ReportScheduleInput,type SessionUser } from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { permissionsForRoles } from '@yascai/shared';
import { reportCatalog,assertReportAccess } from './catalog.js';
import { reportDataset } from './dataset.js';
import { nextOccurrence,scheduledQuery } from './calendar.js';
import { OrderNotifications } from '../orders/notifications.js';

export function sanitizeReportSpreadsheetCell(value:string|null){
 if(value===null)return '';
 return /^[=+@\-\t\r]/.test(value)?`'${value}`:value;
}

@Injectable()
export class ReportsService implements OnApplicationBootstrap,OnModuleDestroy {
 private timer:ReturnType<typeof setInterval>|undefined;
 private readonly logger=new Logger(ReportsService.name);
 constructor(@Inject(DatabaseService) private readonly db:DatabaseService,@Inject(ConfigService) private readonly config:ConfigService,@Inject(OrderNotifications) private readonly notifications:OrderNotifications){}
 onApplicationBootstrap(){if(this.config.get<string>('NODE_ENV')==='test')return;const tick=()=>this.tick().catch(()=>this.logger.error('Report worker failed; runs retained'));void tick();this.timer=setInterval(()=>tick(),30000);this.timer.unref();}
 onModuleDestroy(){if(this.timer)clearInterval(this.timer);}

 catalog(){return reportCatalogSchema.parse(Object.entries(reportCatalog).map(([kind,s])=>({kind,title:s.title,department:s.department,description:s.description,dateBasis:s.dateBasis,filters:s.filters,statuses:s.statuses})));}
 async preview(actor:SessionUser,query:ReportQuery){return this.db.client.$transaction(tx=>reportDataset(tx,actor,query),{timeout:15000});}
 async recipients(actor:SessionUser){
  if(!actor.permissions.includes('reports.read'))throw new ForbiddenException('Report permission required');
  const users=await this.db.client.user.findMany({where:{active:true,...(this.config.get<string>('NODE_ENV')==='production'?{developmentOnly:false}:{})},include:{roleAssignment_user:{where:{revokedAt:null}}}});
  return reportRecipientsSchema.parse(users.filter(u=>u.roleAssignment_user.length>0&&permissionsForRoles(u.roleAssignment_user.map(r=>r.role)).includes('reports.read')).map(u=>({id:u.id,displayName:u.displayName})));
 }
 async createRun(actor:SessionUser,input:ReportRequest){
  assertReportAccess(actor,input.query);
  const requestHash=createHash('sha256').update(JSON.stringify(input.query)).digest('hex');
   const run=await this.db.client.$transaction(async tx=>{
   const existing=await tx.reportRun.findUnique({where:{idempotencyKey:input.idempotencyKey}});
   if(existing){
    if(existing.ownerId!==actor.id||existing.requestHash!==requestHash)throw new BadRequestException('Idempotency key was used for a different report request');
     return existing;
   }
   const run=await tx.reportRun.create({data:{ownerId:actor.id,idempotencyKey:input.idempotencyKey,requestHash,query:input.query,status:'QUEUED'}});
   await tx.reportRunRecipient.create({data:{runId:run.id,userId:actor.id}});
   await tx.auditEntry.create({data:{actorId:actor.id,action:'REPORT_RUN_REQUESTED',entityType:'ReportRun',entityId:run.id,currentState:{status:'QUEUED'},reason:'Authorized manual report preview/run'}});
    return run;
  });
   await this.processRun(run.id);
   return this.summary(await this.db.client.reportRun.findUniqueOrThrow({where:{id:run.id}}));
 }
 async getRun(actor:SessionUser,id:string){
  const run=await this.db.client.reportRun.findFirst({where:{id,OR:[{ownerId:actor.id},{recipients:{some:{userId:actor.id}}}]},include:{recipients:true}});
  if(!run)throw new NotFoundException('Report run not found');
  if(!run.snapshot)return reportRunSchema.parse({...this.summary(run),snapshot:null});
  const snapshot=reportSnapshotSchema.parse(run.snapshot);
  assertReportAccess(actor,snapshot.query);
  return reportRunSchema.parse({...this.summary(run),snapshot});
 }
 async saveSchedule(actor:SessionUser,input:ReportScheduleInput){
  assertReportAccess(actor,input.query);
  if(!actor.permissions.includes('reports.read'))throw new ForbiddenException('Report permission required');
  const recipients=await this.db.client.user.findMany({where:{id:{in:input.recipientIds},active:true},include:{roleAssignment_user:{where:{revokedAt:null}}}});
  if(recipients.length!==input.recipientIds.length||recipients.some(u=>!permissionsForRoles(u.roleAssignment_user.map(r=>r.role)).includes('reports.read')))throw new BadRequestException('Every recipient must be active and have report access');
  const nextRunAt=nextOccurrence(input,new Date());
  return this.db.client.$transaction(async tx=>{
   const existing=await tx.reportDefinition.findUnique({where:{idempotencyKey:input.idempotencyKey}});
   if(existing){
    if(existing.ownerId!==actor.id)throw new ForbiddenException('Report schedule belongs to another user');
    if(existing.version!==input.expectedVersion)throw new BadRequestException('Report schedule changed; expected a different version');
   }
   if(!existing){const created=await tx.reportDefinition.create({data:{ownerId:actor.id,idempotencyKey:input.idempotencyKey,name:input.name,version:1,query:input.query,enabled:input.enabled,frequency:input.frequency,time:input.time,timezone:input.timezone,weekday:input.weekday,dayOfMonth:input.dayOfMonth,window:input.window,nextRunAt:input.enabled?nextRunAt:null,recipients:{create:input.recipientIds.map(userId=>({userId}))}}});return reportDefinitionSchema.parse({...created,recipientIds:input.recipientIds});}
   await tx.reportRecipient.deleteMany({where:{definitionId:existing.id}});
   const updated=await tx.reportDefinition.update({where:{id:existing.id},data:{name:input.name,version:{increment:1},query:input.query,enabled:input.enabled,frequency:input.frequency,time:input.time,timezone:input.timezone,weekday:input.weekday,dayOfMonth:input.dayOfMonth,window:input.window,nextRunAt:input.enabled?nextRunAt:null,recipients:{create:input.recipientIds.map(userId=>({userId}))}}});
   return reportDefinitionSchema.parse({...updated,recipientIds:input.recipientIds});
  });
 }
 async schedules(actor:SessionUser){
  const rows=await this.db.client.reportDefinition.findMany({where:{ownerId:actor.id},orderBy:{updatedAt:'desc'},include:{recipients:true}});
  return rows.map(r=>reportDefinitionSchema.parse({...r,recipientIds:r.recipients.map(v=>v.userId)}));
 }
 async scheduleRuns(actor:SessionUser,definitionId:string){
  const definition=await this.db.client.reportDefinition.findFirst({where:{id:definitionId,ownerId:actor.id}});
  if(!definition)throw new NotFoundException('Report schedule not found');
  const runs=await this.db.client.reportRun.findMany({where:{definitionId},orderBy:{createdAt:'desc'},take:100});
  return runs.map(r=>reportRunSummarySchema.parse(this.summary(r)));
 }
 async manualRun(actor:SessionUser,definitionId:string){
  const definition=await this.db.client.reportDefinition.findUnique({where:{id:definitionId},include:{recipients:true}});
  if(!definition||definition.ownerId!==actor.id)throw new NotFoundException('Report schedule not found');
  const query=reportSnapshotSchema.pick({query:true}).parse({query:definition.query}).query;
  assertReportAccess(actor,query);
  return this.queueScheduled(definition.id,query,definition.recipients.map(r=>r.userId),actor.id,new Date(),randomUUID(),definition.version);
 }
 async exportRun(actor:SessionUser,id:string,format:'PDF'|'XLSX'){
  const run=await this.db.client.reportRun.findFirst({where:{id,OR:[{ownerId:actor.id},{recipients:{some:{userId:actor.id}}}]},include:{artifacts:true}});
  if(!run)throw new NotFoundException('Report run not found');
  if(!run.snapshot){await this.processRun(id);const refreshed=await this.db.client.reportRun.findUnique({where:{id},include:{artifacts:true}});if(!refreshed)throw new NotFoundException('Report run not found');return this.exportRefreshed(actor,refreshed,format);}
  return this.exportRefreshed(actor,run,format);
 }
 private async exportRefreshed(actor:SessionUser,run:{id:string;snapshot:unknown;artifacts:{format:string;content:Uint8Array}[]}|null,format:'PDF'|'XLSX'){
  if(!run?.snapshot)throw new BadRequestException('Report snapshot is not ready');
  const snapshot=reportSnapshotSchema.parse(run.snapshot);assertReportAccess(actor,snapshot.query);
  const existing=run.artifacts.find(a=>a.format===format);
  if(existing)return new StreamableFile(Buffer.from(existing.content),{type:format==='PDF'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',disposition:`attachment; filename="${snapshot.title.replace(/[^a-z0-9_-]+/gi,'-')}.${format.toLowerCase()}"`});
  const content=format==='PDF'?await this.pdf(snapshot):await this.xlsx(snapshot);
  const sha256=createHash('sha256').update(content).digest('hex');
  await this.db.client.reportArtifact.upsert({where:{runId_format:{runId:run.id,format}},create:{runId:run.id,format,content:new Uint8Array(content),sha256,byteLength:content.length},update:{content:new Uint8Array(content),sha256,byteLength:content.length}});
  return new StreamableFile(content,{type:format==='PDF'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',disposition:`attachment; filename="${snapshot.title.replace(/[^a-z0-9_-]+/gi,'-')}.${format.toLowerCase()}"`});
 }

 private summary(r:{id:string;createdAt:Date;ownerId:string;definitionId:string|null;status:string;scheduledFor:Date|null;completedAt:Date|null;attempts:number;error:string|null;snapshot?:unknown;kind?:string;query?:unknown}):ReportRunSummary{
  const snapshotQuery=r.snapshot&&typeof r.snapshot==='object'&&'query' in r.snapshot?(r.snapshot as {query:ReportQuery}).query:undefined;
  const q=r.query??snapshotQuery;
  const kind=q&&(q as ReportQuery).kind?q as ReportQuery['kind']: 'ORDERS';
  return reportRunSummarySchema.parse({id:r.id,definitionId:r.definitionId,status:r.status,kind,createdAt:r.createdAt.toISOString(),scheduledFor:r.scheduledFor?.toISOString()??null,completedAt:r.completedAt?.toISOString()??null,attempts:r.attempts,error:r.error});
 }
 private async queueScheduled(definitionId:string,query:ReportQuery,recipientIds:string[],ownerId:string,scheduledFor:Date,idempotencyKey:string,definitionVersion:number){
  const requestHash=createHash('sha256').update(JSON.stringify({definitionId,scheduledFor:scheduledFor.toISOString(),query})).digest('hex');
  return this.db.client.$transaction(async tx=>{
   const existing=await tx.reportRun.findUnique({where:{idempotencyKey}});
   if(existing)return this.summary(existing);
   const run=await tx.reportRun.create({data:{ownerId,definitionId,definitionVersion, idempotencyKey,requestHash,query,scheduledFor,status:'QUEUED'}});
   await tx.reportRunRecipient.createMany({data:recipientIds.map(userId=>({runId:run.id,userId}))});
   return this.summary(run);
  }).catch(e=>{if(e instanceof BadRequestException)throw e;throw e;});
 }
 private async tick(){
  const due=await this.db.client.reportDefinition.findMany({where:{enabled:true,nextRunAt:{lte:new Date()}},take:20});
  for(const definition of due){await this.db.client.$transaction(async tx=>{const scheduled=definition.nextRunAt!;const key=randomUUID();const rule={frequency:definition.frequency as 'DAILY'|'WEEKLY'|'MONTHLY'|'QUARTERLY',time:definition.time,timezone:definition.timezone,weekday:definition.weekday,dayOfMonth:definition.dayOfMonth,window:definition.window as 'FIXED'|'PREVIOUS_PERIOD'};const query=scheduledQuery(reportSnapshotSchema.pick({query:true}).parse({query:definition.query}).query,rule,scheduled);await this.queueScheduledTx(tx,definition,query,scheduled,key);await tx.reportDefinition.update({where:{id:definition.id},data:{nextRunAt:nextOccurrence(rule,scheduled)}});});}
  for(let i=0;i<10;i++){const run=await this.db.client.reportRun.findFirst({where:{status:{in:['QUEUED','FAILED']},availableAt:{lte:new Date()}},orderBy:{createdAt:'asc'}});if(!run)return;await this.processRun(run.id);}
 }
 private async queueScheduledTx(tx:Parameters<Parameters<typeof this.db.client['$transaction']>[0]>[0],definition:{id:string;ownerId:string;version:number;recipients?:{userId:string}[]},query:ReportQuery,scheduledFor:Date,idempotencyKey:string){
  const recipients=await tx.reportRecipient.findMany({where:{definitionId:definition.id},select:{userId:true}});
  const requestHash=createHash('sha256').update(JSON.stringify({definitionId:definition.id,scheduledFor:scheduledFor.toISOString(),query})).digest('hex');
  await tx.reportRun.create({data:{ownerId:definition.ownerId,definitionId:definition.id,definitionVersion:definition.version,idempotencyKey,requestHash,query,scheduledFor,status:'QUEUED'},});
  const created=await tx.reportRun.findUniqueOrThrow({where:{idempotencyKey}});
  await tx.reportRunRecipient.createMany({data:recipients.map(r=>({runId:created.id,userId:r.userId}))});
 }
 private async processRun(id:string){
  await this.db.client.$transaction(async tx=>{
   const run=await tx.reportRun.findUnique({where:{id}});if(!run)return;
   if(run.status==='SUCCEEDED')return;
   const owner=await tx.user.findUnique({where:{id:run.ownerId},include:{roleAssignment_user:{where:{revokedAt:null}}}});
   if(!owner)throw new Error('Report owner unavailable');
   const roles=owner.roleAssignment_user.map(r=>r.role);const actor={id:owner.id,displayName:owner.displayName,email:owner.email,developmentOnly:owner.developmentOnly,roles,permissions:permissionsForRoles(roles)};
   await tx.reportRun.update({where:{id},data:{status:'RUNNING',lockedAt:new Date(),attempts:{increment:1}}});
   try{
    const snapshot=await reportDataset(tx,actor,reportSnapshotSchema.shape.query.parse(run.query));
    const content=await this.pdf(snapshot);const hash=createHash('sha256').update(content).digest('hex');
    await tx.reportRun.update({where:{id},data:{status:'SUCCEEDED',snapshot:snapshot,snapshotHash:hash,completedAt:new Date(),error:null,lockedAt:null}});
    await tx.reportArtifact.upsert({where:{runId_format:{runId:id,format:'PDF'}},create:{runId:id,format:'PDF',content:new Uint8Array(content),sha256:hash,byteLength:content.length},update:{content:new Uint8Array(content),sha256:hash,byteLength:content.length}});
    await this.notifications.reportReady(tx,{reportRunId:id,ownerId:actor.id,link:'/reports/runs/'+id,title:snapshot.title});
   }catch(error){await tx.reportRun.update({where:{id},data:{status:'FAILED',error:error instanceof Error?error.message:'Report execution failed',availableAt:new Date(Date.now()+60000),lockedAt:null}});}
  },{timeout:15000});
 }

 private async pdf(snapshot:Awaited<ReturnType<typeof reportSnapshotSchema.parse>>){
  const doc=new PDFDocument({margin:36,size:'A4',layout:'landscape'});
  const chunks:Buffer[]=[];doc.on('data',(chunk:Buffer)=>chunks.push(chunk));
  const done=new Promise<Buffer>(resolve=>doc.on('end',()=>resolve(Buffer.concat(chunks))));
  doc.fontSize(16).text(snapshot.title);doc.moveDown(0.4).fontSize(8).text(`Generated ${snapshot.generatedAt} | Timezone ${snapshot.query.timezone}`);doc.text(`Filters: ${JSON.stringify(snapshot.query)} | Cutoff ${snapshot.cutoff}`);
  doc.moveDown().fontSize(9);for(const col of snapshot.columns)doc.text(col.label+' | ');
  doc.moveDown(0.3);
  for(const row of snapshot.rows){doc.text(snapshot.columns.map(c=>this.formulaSafe(row.cells[c.key]??null)).join(' | ').slice(0,900));if(doc.y>500)doc.addPage();}
  for(const total of snapshot.totals)doc.text(`${total.key} (${total.group}): ${total.value??'Unknown'}; known ${total.known}, missing ${total.missing}`);
  doc.end();return done;
 }
 private async xlsx(snapshot:Awaited<ReturnType<typeof reportSnapshotSchema.parse>>){
  const wb=new ExcelJS.Workbook();wb.creator='YASCAI SmartERP';wb.created=new Date(snapshot.generatedAt);
  const ws=wb.addWorksheet('Report',{views:[{state:'frozen',ySplit:4}]});
  ws.addRow([snapshot.title]);ws.addRow([`Generated ${snapshot.generatedAt}`]);ws.addRow([`Timezone ${snapshot.query.timezone}`]);ws.addRow([`Filters ${JSON.stringify(snapshot.query)}`]);
  ws.addRow(snapshot.columns.map(c=>c.label));
  ws.autoFilter={from:'A5',to:{row:5,column:snapshot.columns.length}};
  for(const row of snapshot.rows)ws.addRow(snapshot.columns.map(c=>this.formulaSafe(row.cells[c.key]??null)));
  ws.addRow([]);ws.addRow(['Total','Group','Value','Known','Missing']);
  for(const t of snapshot.totals)ws.addRow([t.key,t.group,t.value,t.known,t.missing]);
  const buffer=await wb.xlsx.writeBuffer();return Buffer.from(buffer);
 }
 private formulaSafe(value:string|null){return sanitizeReportSpreadsheetCell(value);}
}
