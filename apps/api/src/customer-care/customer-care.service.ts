import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  ComplaintCreate,
  ComplaintTriage,
  ComplaintDisposition,
  ReturnCreate,
  ReturnReceive,
  RecallCreate,
  RecallAction,
  RecallRecover,
  SessionUser,
} from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { OrderNotifications } from '../orders/notifications.js';
import { D } from '../materials/calculation.js';
import type { Prisma } from '../generated/prisma/client.js';
import { createHash } from 'node:crypto';

@Injectable()
export class CustomerCareService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(OrderNotifications) private readonly events: OrderNotifications,
  ) {}

  private reference(prefix: string, key: string) { return `${prefix}-${key.replaceAll('-', '').slice(0, 12).toUpperCase()}`; }

  async create(input: ComplaintCreate, actor: SessionUser) {
    if (!actor.roles.includes('MARKETING') && !actor.roles.includes('GENERAL_MANAGER')) throw new BadRequestException('Marketing or authorized management owns complaint intake');
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.customerComplaint.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return this.detail(duplicate.id, tx);
      const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
      if (!customer?.active) throw new ConflictException('An active customer is required');
      if (input.shipmentId) {
        const shipment = await tx.shipment.findUnique({ where: { id: input.shipmentId }, include: { order: true } });
        if (!shipment || shipment.order.customerId !== input.customerId) throw new ConflictException('Shipment/customer mismatch');
        if (input.orderId && shipment.orderId !== input.orderId) throw new ConflictException('Shipment/order mismatch');
      }
      if (input.orderId) {
        const order = await tx.salesOrder.findUnique({ where: { id: input.orderId } });
        if (!order || order.customerId !== input.customerId) throw new ConflictException('Order/customer mismatch');
      }
      if (input.batchId) {
        const batch = await tx.productionBatch.findUnique({ where: { id: input.batchId } });
        if (!batch) throw new NotFoundException('Affected batch not found');
      }
      if (new Date(input.promisedResponseAt) <= new Date(input.reportedAt)) throw new BadRequestException('Promised response must follow the report time');
      const complaint = await tx.customerComplaint.create({
        data: {
          reference: this.reference('CMP', input.idempotencyKey),
          idempotencyKey: input.idempotencyKey,
          status: 'RECEIVED',
          severity: input.severity,
          customerId: input.customerId,
          shipmentId: input.shipmentId,
          orderId: input.orderId,
          batchId: input.batchId,
          ownerId: actor.id,
          quantity: input.quantity,
          allegedIssue: input.allegedIssue,
          evidenceJson: input.evidence,
          reportedAt: new Date(input.reportedAt),
          promisedResponseAt: new Date(input.promisedResponseAt),
        },
      });
      await tx.auditEntry.create({
        data: { actorId: actor.id, entityType: 'CustomerComplaint', entityId: complaint.id, action: 'COMPLAINT_RECEIVED', reason: input.allegedIssue, priorState: {}, currentState: { status: complaint.status, severity: complaint.severity } },
      });
      await this.events.publishWorkflow(tx, {
        id: complaint.id, entityType: 'CustomerComplaint', actorId: actor.id, key: input.idempotencyKey,
        requestHash: input.idempotencyKey, action: 'CUSTOMER_COMPLAINT_CREATED', reason: input.allegedIssue,
        roles: input.severity === 'CRITICAL' ? ['MARKETING','QA_MANAGER','PRODUCTION','GENERAL_MANAGER'] : ['MARKETING','QA_MANAGER','PRODUCTION'],
        link: '/customer-care/complaints/' + complaint.id,
      });
      if (input.severity === 'CRITICAL') await this.events.publishWorkflow(tx, {
        id: complaint.id, entityType: 'CustomerComplaint', actorId: actor.id, key: input.idempotencyKey + ':critical',
        requestHash: input.idempotencyKey, action: 'COMPLAINT_CRITICAL_ESCALATED', reason: input.allegedIssue,
        roles: ['QA_MANAGER','PRODUCTION','GENERAL_MANAGER'], link: '/customer-care/complaints/' + complaint.id,
      });
      return this.detail(complaint.id, tx);
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async triage(id: string, input: ComplaintTriage, actor: SessionUser) {
    if (!actor.roles.includes('MARKETING') && !actor.roles.includes('GENERAL_MANAGER')) throw new BadRequestException('Only Marketing or authorized management may triage');
    return this.db.client.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "CustomerComplaint" WHERE id=${id}::uuid FOR UPDATE`;
      const complaint = await tx.customerComplaint.findUniqueOrThrow({ where: { id } });
      if (!['RECEIVED','TRIAGED','REOPENED'].includes(complaint.status)) throw new ConflictException('Complaint is not in triage');
      if(input.qaOwnerId===input.productionOwnerId)throw new BadRequestException('Separate QA and Production investigation owners required');
      for (const [ownerId,requiredRole] of [[input.qaOwnerId,'QA_MANAGER'],[input.productionOwnerId,'PRODUCTION']] as const) {
        const owner = await tx.user.findUnique({ where: { id: ownerId }, include: { roleAssignment_user: { where: { revokedAt: null } } } });
        if (!owner?.active||!owner.roleAssignment_user.some(r=>r.role===requiredRole)) throw new BadRequestException('Investigation owner must be active with the required department role');
      }
      await tx.complaintInvestigation.createMany({
        data: [
          { complaintId: id, department: 'QA', ownerId: input.qaOwnerId, dueAt: new Date(input.dueAt), checklistJson: { type: 'QA_COMPLAINT_INVESTIGATION', evidenceRequired: true } },
          { complaintId: id, department: 'PRODUCTION', ownerId: input.productionOwnerId, dueAt: new Date(input.dueAt), checklistJson: { type: 'PRODUCTION_COMPLAINT_INVESTIGATION', evidenceRequired: true } },
        ],
        skipDuplicates: true,
      });
      await tx.customerComplaint.update({ where: { id }, data: { status: 'ASSIGNED_QA_AND_PRODUCTION', severity: input.severity ?? complaint.severity, version: { increment: 1 } } });
      await tx.auditEntry.create({ data: { actorId: actor.id, entityType: 'CustomerComplaint', entityId: id, action: 'COMPLAINT_TRIAGED', reason: input.reason, priorState: { status: complaint.status, version: complaint.version }, currentState: { status: 'ASSIGNED_QA_AND_PRODUCTION', qaOwnerId: input.qaOwnerId, productionOwnerId: input.productionOwnerId } } });
      await this.events.publishWorkflow(tx, { id, entityType: 'CustomerComplaint', actorId: actor.id, key: input.idempotencyKey, requestHash: input.idempotencyKey, action: 'COMPLAINT_INVESTIGATION_ASSIGNED', reason: input.reason, roles: ['QA_MANAGER','PRODUCTION'], link: '/customer-care/complaints/' + id });
      return this.detail(id, tx);
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async disposition(id: string, input: ComplaintDisposition, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "CustomerComplaint" WHERE id=${id}::uuid FOR UPDATE`;
      const complaint = await tx.customerComplaint.findUnique({ where: { id }, include: { investigations: true, capas: true } });
      if (!complaint) throw new NotFoundException('Complaint not found');
      if (!['INVESTIGATING','AWAITING_DISPOSITION','ASSIGNED_QA_AND_PRODUCTION','CONTAINMENT_OR_RECALL','RESOLUTION_IN_PROGRESS'].includes(complaint.status)) throw new ConflictException('Complaint is not awaiting disposition');
      const assigned = complaint.investigations.filter(i => i.department === 'QA' || i.department === 'PRODUCTION');
      if (assigned.length !== 2) throw new ConflictException('Both QA and Production investigations are required');
      const unresolved = assigned.some(i => i.status !== 'COMPLETE');
      if (unresolved) throw new ConflictException('Both investigations must complete before disposition');
      await tx.customerComplaint.update({ where: { id }, data: { status: input.disposition === 'RECALL' ? 'CONTAINMENT_OR_RECALL' : 'RESOLUTION_IN_PROGRESS', disposition: input.disposition, dispositionReason: input.reason, dispositionAt: new Date(), version: { increment: 1 } } });
      if (input.rootCause || input.correctiveAction || input.preventiveAction) {
        await tx.capaRecord.create({ data: { reference: this.reference('CAPA', input.idempotencyKey), idempotencyKey: input.idempotencyKey, complaintId: id, status: 'OPEN', ownerId: actor.id, rootCause: input.rootCause, correctiveAction: input.correctiveAction, preventiveAction: input.preventiveAction, dueAt: new Date(Date.now() + 30 * 86400000) } });
      }
      await tx.auditEntry.create({ data: { actorId: actor.id, entityType: 'CustomerComplaint', entityId: id, action: 'COMPLAINT_DISPOSITION', reason: input.reason, priorState: { status: complaint.status }, currentState: { disposition: input.disposition } } });
      await this.events.publishWorkflow(tx, { id, entityType: 'CustomerComplaint', actorId: actor.id, key: input.idempotencyKey, requestHash: input.idempotencyKey, action: 'COMPLAINT_DISPOSITION', reason: input.reason, roles: ['MARKETING','FINANCE','PRODUCTION','QA_MANAGER'], link: '/customer-care/complaints/' + id });
      return this.detail(id, tx);
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async createReturn(input: ReturnCreate, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.returnAuthorization.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return this.detail(duplicate.complaintId, tx);
      const complaintId = input.complaintId;
      await tx.$queryRaw`SELECT id FROM "CustomerComplaint" WHERE id=${complaintId}::uuid FOR UPDATE`;
      const complaint = await tx.customerComplaint.findUnique({ where: { id: complaintId }, include: { shipment: { include: { shipmentItem_shipment: { include: { receipt: { include: { transfer: true } } } } } } } });
      if (!complaint) throw new NotFoundException('Complaint not found');
      if (new D(input.quantity).gt(complaint.quantity)) throw new ConflictException('RMA quantity cannot exceed complained quantity');
      let lotId: string | undefined;
      if (complaint.shipment) {
        let delivered = new D('0');
        for (const line of complaint.shipment.shipmentItem_shipment) {
          delivered = delivered.plus(line.quantity);
          lotId ??= line.receipt.transfer.lotId;
        }
        if (new D(input.quantity).gt(delivered)) throw new ConflictException('RMA quantity cannot exceed delivered quantity');
      }
      const rma = await tx.returnAuthorization.create({ data: { reference: this.reference('RMA', input.idempotencyKey), idempotencyKey: input.idempotencyKey, complaintId, shipmentId: complaint.shipmentId, finishedLotId: lotId, expectedQuantity: input.quantity, location: 'DEMO/UNAPPROVED QUARANTINE', status: 'REQUESTED', reason: input.reason, actorId: actor.id } });
      await tx.customerComplaint.update({ where: { id: complaintId }, data: { status: 'RESOLUTION_IN_PROGRESS', version: { increment: 1 } } });
      await tx.auditEntry.create({ data: { actorId: actor.id, entityType: 'ReturnAuthorization', entityId: rma.id, action: 'RMA_CREATED', reason: input.reason, priorState: {}, currentState: { complaintId, status: rma.status, expectedQuantity: input.quantity } } });
      await this.events.publishWorkflow(tx, { id: rma.id, entityType: 'ReturnAuthorization', actorId: actor.id, key: input.idempotencyKey, requestHash: input.idempotencyKey, action: 'RETURN_RECEIVED', reason: input.reason, roles: ['STORE','QA_MANAGER','MARKETING'], link: '/customer-care/complaints/' + complaintId });
      return this.detail(complaintId, tx);
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async receiveReturn(id: string, input: ReturnReceive, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "ReturnAuthorization" WHERE id=${id}::uuid FOR UPDATE`;
      const rma = await tx.returnAuthorization.findUniqueOrThrow({ where: { id } });
      if (rma.status !== 'REQUESTED') throw new ConflictException('RMA is not awaiting receipt');
      if (new D(input.receivedQuantity).gt(rma.expectedQuantity)) throw new ConflictException('Recovered quantity cannot exceed expected RMA quantity');
      await tx.returnAuthorization.update({ where: { id }, data: { status: 'QUARANTINED', receivedQuantity: input.receivedQuantity, receivedAt: new Date(), location: input.location, dispositionReason: input.reason } });
      if (rma.finishedLotId) await tx.finishedStockMovement.create({ data: { reference: this.reference('RET', input.idempotencyKey), idempotencyKey: input.idempotencyKey, kind: 'RETURN_RECEIPT', lotId: rma.finishedLotId, quantityDelta: '0', actorId: actor.id, reason: input.reason } });
      await tx.auditEntry.create({ data: { actorId: actor.id, entityType: 'ReturnAuthorization', entityId: id, action: 'RMA_RECEIVED_QUARANTINE', reason: input.reason, priorState: { status: rma.status, receivedQuantity: rma.receivedQuantity.toFixed() }, currentState: { status: 'QUARANTINED', receivedQuantity: input.receivedQuantity, location: input.location } } });
      await this.events.publishWorkflow(tx, { id, entityType: 'ReturnAuthorization', actorId: actor.id, key: input.idempotencyKey, requestHash: input.idempotencyKey, action: 'RETURN_RECEIVED', reason: input.reason, roles: ['QA_MANAGER','MARKETING','FINANCE'], link: '/customer-care/complaints/' + rma.complaintId });
      return this.detail(rma.complaintId, tx);
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async createRecall(input: RecallCreate, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.recallCase.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return { id: duplicate.id, reference: duplicate.reference };
      const complaintId = input.complaintId;
      const affected: { shipmentId: string; deliveredQuantity: string }[] = [];
      const batchIds=new Set<string>();
      for (const scope of input.scope) {
        const shipment = await tx.shipment.findUnique({ where: { id: scope.shipmentId }, include: { shipmentItem_shipment: {include:{receipt:{include:{transfer:{include:{lot:true}}}}}} } });
        if (!shipment) throw new NotFoundException('Affected shipment not found');
        for(const line of [...shipment.shipmentItem_shipment].sort((a,b)=>a.receipt.transfer.lotId.localeCompare(b.receipt.transfer.lotId))){await tx.$queryRaw`SELECT id FROM "FinishedGoodsLot" WHERE id=${line.receipt.transfer.lotId}::uuid FOR UPDATE`;batchIds.add(line.receipt.transfer.lot.batchId);}
        const delivered = shipment.shipmentItem_shipment.reduce((sum, line) => sum.plus(line.quantity), new D('0'));
        if (new D(scope.deliveredQuantity).gt(delivered)) throw new ConflictException('Recall scope exceeds delivered shipment quantity');
        affected.push({ shipmentId: scope.shipmentId, deliveredQuantity: scope.deliveredQuantity });
      }
      const recall = await tx.recallCase.create({
        data: {
          reference: this.reference('REC', input.idempotencyKey),
          idempotencyKey: input.idempotencyKey,
          complaintId: complaintId,
          severity: input.severity,
          status: 'PENDING_APPROVAL',
          reason: input.reason,
          scopeJson: affected,
          scopeSnapshot: affected,
          scopeVersion: 1,
          containedBatches:{create:[...batchIds].map(batchId=>({batchId}))},
        },
      });
      await tx.recallAffectedShipment.createMany({ data: affected.map(a => ({ recallId: recall.id, shipmentId: a.shipmentId, deliveredQuantity: a.deliveredQuantity })) });
      if (complaintId) await tx.customerComplaint.update({ where: { id: complaintId }, data: { status: 'CONTAINMENT_OR_RECALL', version: { increment: 1 } } });
      await tx.auditEntry.create({ data: { actorId: actor.id, entityType: 'RecallCase', entityId: recall.id, action: 'RECALL_CREATED', reason: input.reason, priorState: {}, currentState: { status: recall.status, scopeVersion: 1, affectedCount: affected.length } } });
      await this.events.publishWorkflow(tx, { id: recall.id, entityType: 'RecallCase', actorId: actor.id, key: input.idempotencyKey, requestHash: input.idempotencyKey, action: 'RECALL_APPROVAL_REQUIRED', reason: input.reason, roles: ['QA_MANAGER','GENERAL_MANAGER'], link: '/customer-care/recalls/' + recall.id });
      return recall;
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async approveRecall(id: string, input: RecallAction, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "RecallCase" WHERE id=${id}::uuid FOR UPDATE`;
      const recall = await tx.recallCase.findUniqueOrThrow({ where: { id } });
      if (recall.status !== 'PENDING_APPROVAL') throw new ConflictException('Recall is not awaiting approval');
      await tx.recallCase.update({ where: { id }, data: { status: 'APPROVED', approvedById: actor.id, approvedAt: new Date() } });
      await tx.auditEntry.create({ data: { actorId: actor.id, entityType: 'RecallCase', entityId: id, action: 'RECALL_APPROVED', reason: input.reason, priorState: { status: recall.status, scopeVersion: recall.scopeVersion }, currentState: { status: 'APPROVED', approvedById: actor.id, scopeVersion: recall.scopeVersion } } });
      await this.events.publishWorkflow(tx, { id, entityType: 'RecallCase', actorId: actor.id, key: input.idempotencyKey, requestHash: input.idempotencyKey, action: 'RECALL_APPROVED', reason: input.reason, roles: ['MARKETING','STORE','DISPATCH','FINANCE','PRODUCTION','QA_MANAGER'], link: '/customer-care/recalls/' + id });
      return recall;
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async recoverRecall(id: string, input: RecallRecover, actor: SessionUser) {
    if(new Set(input.affected.map(v=>v.shipmentId)).size!==input.affected.length)throw new BadRequestException('List each affected shipment once per recovery request');
    const hash=createHash('sha256').update(JSON.stringify({actor:actor.id,operation:'recall-recovery',id,input})).digest('hex');
    return this.db.client.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('yascai-qms',0))::text`;
      const prior=await tx.qualityCommand.findUnique({where:{key:input.idempotencyKey}});
      if(prior){if(prior.hash!==hash)throw new ConflictException('Recovery key has different content or actor');return prior.result;}
      await tx.$queryRaw`SELECT id FROM "RecallCase" WHERE id=${id}::uuid FOR UPDATE`;
      const recall = await tx.recallCase.findUnique({ where: { id }, include: { affected: true } });
      if (!recall || !['APPROVED','ACTIVE'].includes(recall.status)) throw new ConflictException('Approved active recall is required');
      for (const item of input.affected) {
        const affected = recall.affected.find(a => a.shipmentId === item.shipmentId);
        if (!affected) throw new ConflictException('Shipment is outside immutable recall scope');
        const recovered = affected.recoveredQuantity.plus(item.recoveredQuantity);
        const disposed = affected.dispositionQuantity.plus(item.dispositionQuantity);
        if (recovered.plus(disposed).gt(affected.deliveredQuantity)) throw new ConflictException('Recovered plus disposition cannot exceed delivered quantity');
        if (recovered.plus(disposed).lt(affected.deliveredQuantity) && !item.unrecoveredReason) throw new ConflictException('Unrecovered quantity requires an accepted reason');
        await tx.auditEntry.create({data:{actorId:actor.id,entityType:'RecallAffectedShipment',entityId:affected.id,action:'RECALL_QUANTITY_RECOVERED',reason:input.reason,priorState:{recoveredQuantity:affected.recoveredQuantity.toFixed(),dispositionQuantity:affected.dispositionQuantity.toFixed(),unrecoveredReason:affected.unrecoveredReason},currentState:{recoveredQuantity:recovered.toFixed(),dispositionQuantity:disposed.toFixed(),unrecoveredReason:item.unrecoveredReason??null}}});
        await tx.recallAffectedShipment.update({ where: { id: affected.id }, data: { recoveredQuantity: recovered, dispositionQuantity: disposed, unrecoveredReason: item.unrecoveredReason } });
      }
      const updated=await tx.recallCase.update({ where: { id }, data: { status: 'ACTIVE' } });
      await tx.auditEntry.create({ data: { actorId: actor.id, entityType: 'RecallCase', entityId: id, action: 'RECALL_RECOVERY_RECORDED', reason: input.reason, priorState: { status: recall.status }, currentState: { status: 'ACTIVE', affectedCount: input.affected.length } } });
      await this.events.publishWorkflow(tx,{id,entityType:'RecallCase',actorId:actor.id,key:input.idempotencyKey,requestHash:hash,action:'QMS_RECALL_CHANGED',reason:input.reason,roles:['QA_MANAGER','STORE','DISPATCH','MARKETING'],link:'/quality-management'});
      await tx.qualityCommand.create({data:{key:input.idempotencyKey,hash,result:JSON.parse(JSON.stringify(updated)) as Prisma.InputJsonValue}});
      return updated;
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async closeRecall(id: string, input: RecallAction, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "RecallCase" WHERE id=${id}::uuid FOR UPDATE`;
      const recall = await tx.recallCase.findUnique({ where: { id }, include: { affected: true } });
      if (!recall || !['APPROVED','ACTIVE'].includes(recall.status)) throw new ConflictException('Approved recall is required');
      for (const affected of recall.affected) {
        if (affected.recoveredQuantity.plus(affected.dispositionQuantity).lt(affected.deliveredQuantity) && !affected.unrecoveredReason) throw new ConflictException('Every shipment quantity must be recovered or have an accepted discrepancy');
      }
      await tx.recallCase.update({ where: { id }, data: { status: 'CLOSED', closedAt: new Date(), closureReason: input.reason } });
      await tx.auditEntry.create({ data: { actorId: actor.id, entityType: 'RecallCase', entityId: id, action: 'RECALL_CLOSED', reason: input.reason, priorState: { status: recall.status, scopeVersion: recall.scopeVersion }, currentState: { status: 'CLOSED', scopeVersion: recall.scopeVersion } } });
      await this.events.publishWorkflow(tx, { id, entityType: 'RecallCase', actorId: actor.id, key: input.idempotencyKey, requestHash: input.idempotencyKey, action: 'RECALL_CLOSED', reason: input.reason, roles: ['MARKETING','QA_MANAGER','PRODUCTION','FINANCE','GENERAL_MANAGER'], link: '/customer-care/recalls/' + id });
      return recall;
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async list(client:Pick<Prisma.TransactionClient,'customerComplaint'>=this.db.client) {
    const rows = await client.customerComplaint.findMany({ include: { customer: true, shipment: true, order: true, batch: true, owner: true, investigations: { include: {} }, returns: true, recalls: true, capas: true }, orderBy: [{ reportedAt: 'desc' }] });
    return rows.map(row => ({
      id: row.id, reference: row.reference, status: row.status, severity: row.severity,
      customer: { id: row.customerId, name: row.customer.name },
      shipment: row.shipment ? { id: row.shipment.id, reference: row.shipment.reference } : null,
      order: row.order ? { id: row.order.id, reference: row.order.reference } : null,
      batch: row.batch ? { id: row.batch.id, reference: row.batch.reference } : null,
      owner: row.owner.displayName, quantity: row.quantity.toFixed(), allegedIssue: row.allegedIssue,
      reportedAt: row.reportedAt.toISOString(), promisedResponseAt: row.promisedResponseAt.toISOString(),
      disposition: row.disposition, dispositionReason: row.dispositionReason,
      investigations: row.investigations.map(i => ({ id: i.id, department: i.department, owner: i.ownerId, dueAt: i.dueAt.toISOString(), status: i.status, findings: i.findings, rootCause: i.rootCause })),
      returns: row.returns.map(r => ({ id: r.id, reference: r.reference, status: r.status, expectedQuantity: r.expectedQuantity.toFixed(), receivedQuantity: r.receivedQuantity.toFixed(), location: r.location })),
      recalls: row.recalls.map(r => ({ id: r.id, reference: r.reference, status: r.status, severity: r.severity, scopeVersion: r.scopeVersion })),
      capas: row.capas.map(c => ({ id: c.id, reference: c.reference, status: c.status, dueAt: c.dueAt.toISOString(), rootCause: c.rootCause })),
    }));
  }

  async detail(id: string,client:Pick<Prisma.TransactionClient,'customerComplaint'>=this.db.client) {
    const row = await client.customerComplaint.findUnique({ where: { id }, include: { customer: true, shipment: true, order: true, batch: true, owner: true, investigations: true, returns: true, recalls: true, capas: true } });
    if (!row) throw new NotFoundException('Complaint not found');
    return (await this.list(client)).find(item => item.id === id) ?? row;
  }
}
