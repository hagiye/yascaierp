import { test } from 'node:test';
import assert from 'node:assert/strict';
import { permissionsForRoles,qmsCommandSchema,type QmsCommand,type SessionUser,type Role } from '@yascai/shared';
import { approvedDocument,calibrationCovers,qaAuthority,requireCompleteInvestigations } from '../src/qms/rules.js';
import { QmsService } from '../src/qms/qms.service.js';
import { CustomerCareService } from '../src/customer-care/customer-care.service.js';
import { eligibleReceipt } from '../src/shipping/eligibility.js';
import type { DatabaseService } from '../src/database.service.js';
import type { OrderNotifications } from '../src/orders/notifications.js';
import { Prisma } from '../src/generated/prisma/client.js';
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const user=(roles:Role[],n=1)=>({id:id(n),roles,permissions:permissionsForRoles(roles)} as SessionUser);
const reason='DEMO/UNAPPROVED test evidence';
function fixture(){
 const decisions:{decision:string;actorId:string}[]=[];
 const doc={id:id(3),kind:'SOP',code:'DEMO-SOP',revision:1,createdById:id(9),body:{demoOnly:false},decisions};
 const capa={id:id(4),ownerId:id(2),status:'OPEN',rootCause:'DEMO cause',correctiveAction:'DEMO correction',preventiveAction:'DEMO prevention'};
 const commands=new Map<string,{hash:string;result:Prisma.InputJsonValue}>();let audits=0,events=0,writes=0;
 const tx={$queryRaw:async()=>[],qualityCommand:{findUnique:async({where}:{where:{key:string}})=>commands.get(where.key),create:async({data}:{data:{key:string;hash:string;result:Prisma.InputJsonValue}})=>{commands.set(data.key,data);}},qualityDocument:{findUnique:async()=>doc,findMany:async()=>[],findFirst:async()=>null,create:async({data}:{data:object})=>{writes++;return {id:id(3),...data};}},qualityDecision:{create:async({data}:{data:{decision:string;actorId:string}})=>{decisions.push(data);return data;}},capaRecord:{findUniqueOrThrow:async()=>capa,update:async({data}:{data:object})=>{Object.assign(capa,data);return capa;}},auditEntry:{create:async()=>{audits++;}},qARelease:{findUnique:async()=>null},recallBatch:{count:async()=>0},recallAffectedShipment:{count:async()=>0}};
 const db={client:{$transaction:async(run:(v:typeof tx)=>unknown)=>run(tx)}} as unknown as DatabaseService;
 const eventsService={publishWorkflow:async()=>{events++;}} as unknown as OrderNotifications;
 const service=new QmsService(db,eventsService);
 return {service,tx,doc,capa,commands,audits:()=>audits,events:()=>events,writes:()=>writes,run:(c:QmsCommand,actor=user(['QA_MANAGER']),key=id(10))=>service.execute(actor,key,c)};
}
test('independent QA authority excludes ADMIN, Production and dual Production/QA users',()=>{
 for(const roles of [['ADMIN'],['PRODUCTION'],['PRODUCTION','QA_MANAGER']] as Role[][])assert.throws(()=>qaAuthority(user(roles)),/QA Manager/);
 qaAuthority(user(['QA_MANAGER']));
});
test('SOP activation requires separate QA and Production approvals and rejects demo or withdrawal',()=>{
 const d={kind:'SOP',body:{demoOnly:false},decisions:[{decision:'QA_APPROVE',actorId:id(1)}]};
 assert.equal(approvedDocument(d),false);d.decisions.push({decision:'PRODUCTION_APPROVE',actorId:id(2)});assert.equal(approvedDocument(d),true);
 assert.equal(approvedDocument({...d,body:{demoOnly:true}}),false);d.decisions.push({decision:'WITHDRAW',actorId:id(1)});assert.equal(approvedDocument(d),false);
});
test('calibration pass validity uses Nairobi dates and blocks due day, failure and missing approval',()=>{
 const d={kind:'CALIBRATION',body:{validFrom:'2026-01-01',validUntil:'2026-02-01',outcome:'PASS'},decisions:[{decision:'QA_APPROVE',actorId:id(1)}]};
 assert.equal(calibrationCovers(d,new Date('2026-01-31T20:59:59Z')),true);assert.equal(calibrationCovers(d,new Date('2026-01-31T21:00Z')),false);
 assert.equal(calibrationCovers({...d,decisions:[]},new Date('2026-01-02')),false);assert.equal(calibrationCovers({...d,body:{...d.body,outcome:'FAIL'}},new Date('2026-01-02')),false);
});
test('command boundary rejects forged status, missing evidence and invalid calibration dates',()=>{
 assert.equal(qmsCommandSchema.safeParse({action:'sop',code:'DEMO',title:'DEMO',content:reason,reason,status:'APPROVED'}).success,false);
 assert.equal(qmsCommandSchema.safeParse({action:'calibration',instrumentReference:'DEMO',certificateReference:'DEMO',validFrom:'2026-02-01',validUntil:'2026-01-01',outcome:'PASS',reason,evidence:reason}).success,false);
 assert.equal(qmsCommandSchema.safeParse({action:'capa-implement',capaId:id(4),reason}).success,false);
});
test('quality commands persist audit/event once, replay safely and reject key reuse by another actor',async()=>{
 const f=fixture(),c:QmsCommand={action:'sop',code:'DEMO',title:'DEMO',content:reason,demoOnly:true,reason};
 await f.run(c);await f.run(c);assert.equal(f.writes(),1);assert.equal(f.audits(),1);assert.equal(f.events(),1);
 await assert.rejects(()=>f.run(c,user(['QA_MANAGER'],2)),/different content or actor/);
});
test('author cannot approve own evidence and Production cannot issue CoA',async()=>{
 const f=fixture();f.doc.createdById=id(1);
 await assert.rejects(()=>f.run({action:'review',documentId:id(3),decision:'QA_APPROVE',reason}),/own evidence/);
 await assert.rejects(()=>f.run({action:'coa',releaseId:id(5),sopId:id(3),reason},user(['PRODUCTION'])),/QA Manager/);
 assert.equal(f.audits(),0);
});
test('CAPA cannot close before implementation and owner cannot verify their own work',async()=>{
 const f=fixture();await assert.rejects(()=>f.run({action:'capa-verify',capaId:id(4),effective:true,evidence:reason,reason}),/Implementation evidence/);
 await f.run({action:'capa-implement',capaId:id(4),evidence:reason,reason},user(['PRODUCTION'],2));assert.equal(f.capa.status,'EFFECTIVENESS_CHECK');
 await assert.rejects(()=>f.run({action:'capa-verify',capaId:id(4),effective:true,evidence:reason,reason},user(['QA_MANAGER'],2),id(11)),/Independent effectiveness/);
 await f.run({action:'capa-verify',capaId:id(4),effective:true,evidence:reason,reason},user(['QA_MANAGER']),id(12));assert.equal(f.capa.status,'CLOSED');
});
test('ineffective CAPA returns to open and keeps verification evidence in audit',async()=>{
 const f=fixture();f.capa.status='EFFECTIVENESS_CHECK';await f.run({action:'capa-verify',capaId:id(4),effective:false,evidence:reason,reason});assert.equal(f.capa.status,'OPEN');assert.equal(f.audits(),1);
});
test('both departments must complete investigations before closure',()=>{
 assert.throws(()=>requireCompleteInvestigations([{department:'QA',status:'COMPLETE'}]),/QA and Production/);
 assert.throws(()=>requireCompleteInvestigations([{department:'QA',status:'COMPLETE'},{department:'PRODUCTION',status:'ASSIGNED'}]));
});
test('active recall blocks direct eligibility calls before any stock movement',async()=>{
 const tx={preDeliveryReceipt:{findUnique:async()=>({transfer:{workflowManaged:true,status:'RECEIVED',lot:{batch:{id:id(4)}}}})},recallBatch:{count:async()=>1}};
 await assert.rejects(()=>eligibleReceipt(tx as unknown as Prisma.TransactionClient,id(5)),/recall containment/);
});

test('CoA issuance freezes actual final results and rejects missing calibration evidence',async()=>{
 const f=fixture();f.doc.decisions.push({decision:'QA_APPROVE',actorId:id(7)},{decision:'PRODUCTION_APPROVE',actorId:id(8)});
 const release={id:id(5),reference:'DEMO-QA',decision:'APPROVE',batchId:id(6),batch:{status:'RELEASED',reference:'DEMO-BATCH',unit:{code:'KG'},orderItem:{product:{name:'DEMO product'},order:{reference:'DEMO-ORDER',customer:{name:'DEMO customer'}}}},createdAt:new Date('2026-01-02T00:00Z'),expiresOn:new Date('2099-01-01'),quantity:new Prisma.Decimal('2.123456'),specificationId:id(9),specificationVersion:3,reviewerId:id(7),finalProductionId:id(12),finalProduction:{productLotReference:'DEMO-LOT'},finalAttempt:{finalProductionId:id(12),instrumentReference:'DEMO-INSTRUMENT',observedAt:new Date('2026-01-01T10:00Z'),sampleIdentity:'DEMO-SAMPLE',qCReview_attempt:[{outcome:'PASS'}],qCResult_attempt:[{checkId:id(11),outcome:'PASS',numericValue:new Prisma.Decimal('1.234567'),qualitativeValue:null,evidence:{reference:'DEMO measurement'},check:{code:'DEMO-CHECK',methodReference:'DEMO METHOD',lowerLimit:new Prisma.Decimal('1'),upperLimit:new Prisma.Decimal('2'),expectedValue:null,unit:{code:'DEMO UNIT'}}}]}};
 Object.assign(f.tx.qARelease,{findUnique:async()=>release});Object.assign(f.tx,{frozenQCCheck:{findMany:async()=>[{id:id(11),mandatory:true}]}});
 const command:QmsCommand={action:'coa',releaseId:id(5),sopId:id(3),reason};
 await assert.rejects(()=>f.run(command),/calibration/);assert.equal(f.writes(),0);
 const calibration={id:id(14),kind:'CALIBRATION',body:{validFrom:'2026-01-01',validUntil:'2026-02-01',outcome:'PASS'},decisions:[{decision:'QA_APPROVE',actorId:id(7)}]};
 Object.assign(f.tx.qualityDocument,{findMany:async({where}:{where:{kind:string}})=>where.kind==='CALIBRATION'?[calibration]:[]});
 const result=await f.run(command) as {body:{results:{value:string}[];quantity:string;calibrationId:string}};
 assert.equal(result.body.results[0]!.value,'1.234567');assert.equal(result.body.quantity,'2.123456');assert.equal(result.body.calibrationId,id(14));assert.equal(f.audits(),1);
});

test('recall scope is derived from persisted batch deliveries with Decimal totals',async()=>{
 const f=fixture();let scope:unknown;
 const batch={id:id(6),reference:'DEMO-BATCH',status:'RELEASED',orderItem:{orderId:id(20),product:{name:'DEMO product'},order:{customerId:id(21),customer:{name:'DEMO customer'}}},rawStockMovement_batch:[{lotId:id(22),quantityDelta:new Prisma.Decimal('-2'),lot:{reference:'DEMO-RAW'}}],finishedGoodsLot_batch:[{id:id(23),reference:'DEMO-FG',preDeliveryTransfer_lot:[{preDeliveryReceipt_transfer:[{shipmentItem_receipt:[{id:id(24),shipmentId:id(25),unitId:id(26),quantity:new Prisma.Decimal('0.1'),shipment:{reference:'DEMO-SHIP',status:'CONFIRMED'}},{id:id(27),shipmentId:id(25),unitId:id(26),quantity:new Prisma.Decimal('0.2'),shipment:{reference:'DEMO-SHIP',status:'CONFIRMED'}}]}]}]}]};
 Object.assign(f.tx,{productionBatch:{findMany:async()=>[batch]},finishedGoodsLot:{findMany:async()=>[{id:id(23)}]},recallCase:{create:async({data}:{data:object})=>({id:id(30),reference:'DEMO-RECALL',...data})},recallAffectedShipment:{createMany:async({data}:{data:unknown})=>{scope=data;}}});
 await f.run({action:'recall-start',batchId:id(6),severity:'HIGH',reason});
 assert.equal((scope as {deliveredQuantity:Prisma.Decimal}[])[0]!.deliveredQuantity.toFixed(),'0.3');assert.equal(f.audits(),1);assert.equal(f.events(),1);
});
test('recall recovery cannot exceed frozen delivered quantities or skip reconciliation at closure',async()=>{
 const f=fixture();const affected=[{id:id(31),shipmentId:id(25),deliveredQuantity:new Prisma.Decimal('1'),recoveredQuantity:new Prisma.Decimal('0.2'),dispositionQuantity:new Prisma.Decimal('0'),unrecoveredReason:null}];
 Object.assign(f.tx,{recallCase:{findUniqueOrThrow:async()=>({id:id(30),status:'ACTIVE',affected})}});
 await assert.rejects(()=>f.run({action:'recall-recover',recallId:id(30),shipmentId:id(25),recoveredQuantity:'0.9',dispositionQuantity:'0',reason}),/exceed/);
 await assert.rejects(()=>f.run({action:'recall-close',recallId:id(30),reason}),/Reconcile/);
 assert.equal(f.audits(),0);
});

test('legacy recall recovery replays without counting the same returned quantity twice',async()=>{
 const stored=new Map<string,{hash:string;result:Prisma.InputJsonValue}>();let updates=0;
 const tx={$queryRaw:async()=>[],qualityCommand:{findUnique:async({where}:{where:{key:string}})=>stored.get(where.key),create:async({data}:{data:{key:string;hash:string;result:Prisma.InputJsonValue}})=>{stored.set(data.key,data);}},recallCase:{findUnique:async()=>({id:id(30),status:'APPROVED',affected:[{id:id(31),shipmentId:id(25),deliveredQuantity:new Prisma.Decimal('1'),recoveredQuantity:new Prisma.Decimal('0'),dispositionQuantity:new Prisma.Decimal('0'),unrecoveredReason:null}]}),update:async()=>({id:id(30),status:'ACTIVE'})},recallAffectedShipment:{update:async()=>{updates++;}},auditEntry:{create:async()=>({})}};
 const db={client:{$transaction:async(run:(v:typeof tx)=>unknown)=>run(tx)}} as unknown as DatabaseService;
 const service=new CustomerCareService(db,{publishWorkflow:async()=>{}} as unknown as OrderNotifications);
 const command={idempotencyKey:id(40),reason,affected:[{shipmentId:id(25),recoveredQuantity:'1',dispositionQuantity:'0'}]};
 await assert.rejects(()=>service.recoverRecall(id(30),{...command,affected:[...command.affected,...command.affected]},user(['QA_MANAGER'])),/once per recovery/);
 await service.recoverRecall(id(30),command,user(['QA_MANAGER']));await service.recoverRecall(id(30),command,user(['QA_MANAGER']));assert.equal(updates,1);
 await assert.rejects(()=>service.recoverRecall(id(30),command,user(['QA_MANAGER'],2)),/different content or actor/);
});
