import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  salesHrSnapshotSchema,
  type CollectionPromise,
  type CreditProfile,
  type PayrollRunCreate,
  type PayrollRunDecision,
  type QuotationCreate,
  type QuotationDecision,
  type SessionUser,
  type TenantScope,
  type QuotationRevision,
  type SalesNegotiation,
  type ContractSign,
  type ContractAmendment,
  type QuotationConvert,
} from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { D } from '../materials/calculation.js';

@Injectable()
export class SalesHrService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async snapshot() {
    const [quotations, contracts, creditProfiles, promises, payrollRuns] = await Promise.all([
      this.db.client.quotation.findMany({ include: { customer: true }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.db.client.contractReference.findMany({ include: { customer: true }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.db.client.customerCreditProfile.findMany({ include: { customer: true }, orderBy: { updatedAt: 'desc' }, take: 100 }),
      this.db.client.collectionPromise.findMany({ include: { customer: true, document: true }, orderBy: { promisedAt: 'asc' }, take: 100 }),
      this.db.client.payrollIntegrationRun.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    ]);
    return salesHrSnapshotSchema.parse({
      quotations: quotations.map(row => ({
        id: row.id, reference: row.reference, status: row.status, version: row.version, customerId: row.customerId,
        customerName: row.customer.name, validUntil: row.validUntil, currency: row.currency, total: row.total.toFixed(),
      })),
      contracts: contracts.map(row => ({
        id: row.id, reference: row.reference, customerId: row.customerId, customerName: row.customer.name,
        status: row.status, version: row.version, signedAt: row.signedAt?.toISOString() ?? null,
      })),
      creditProfiles: creditProfiles.map(row => ({
        id: row.id, customerId: row.customerId, customerName: row.customer.name, status: row.status,
        creditLimit: row.creditLimit.toFixed(), currency: row.currency, approvedUntil: row.approvedUntil,
      })),
      collectionPromises: promises.map(row => ({
        id: row.id, reference: row.reference, documentId: row.documentId, customerName: row.customer.name,
        promisedAmount: row.promisedAmount.toFixed(), promisedAt: row.promisedAt, status: row.status,
      })),
      payrollRuns: payrollRuns.map(row => ({
        id: row.id, reference: row.reference, month: row.month, status: row.status,
        approvedAt: row.approvedAt?.toISOString() ?? null, employeeCount: row.employeeCount,
      })),
    });
  }

  async createQuotation(input: QuotationCreate, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.quotation.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return duplicate;
      const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
      if (!customer?.active) throw new BadRequestException('Active customer required');
      const credit = await tx.customerCreditProfile.findUnique({ where: { customerId: input.customerId } });
      if (credit && credit.status === 'SUSPENDED') throw new BadRequestException('Customer credit is suspended');
      if (credit && credit.approvedUntil < new Date().toISOString().slice(0, 10)) throw new BadRequestException('Customer credit profile is expired');
      if (!credit || credit.status !== 'APPROVED' || credit.currency !== input.currency) throw new BadRequestException('An approved matching-currency credit profile is required');
      const products = await tx.product.findMany({ where: { id: { in: input.lines.map(line => line.productId) }, active: true }, include: { unit: true } });
      let subtotal = new D('0');
      const lines = input.lines.map((line, index) => {
        const product = products.find(row => row.id === line.productId);
        if (!product) throw new BadRequestException(`Active product required on line ${index + 1}`);
        const lineTotal = new D(line.quantity).mul(line.unitPrice);
        subtotal = subtotal.plus(lineTotal);
        return { lineNumber: index + 1, productId: product.id, productCode: product.code, quantity: line.quantity, unitCode: product.unit.code, unitPrice: line.unitPrice, lineTotal: lineTotal.toFixed() };
      });
      if (subtotal.gt(credit.creditLimit)) throw new ConflictException('Quotation total exceeds the approved customer credit limit');
      const quote = await tx.quotation.create({
        data: {
          idempotencyKey: input.idempotencyKey, reference: 'QT-' + input.idempotencyKey.replaceAll('-', '').slice(0, 10).toUpperCase(),
          customerId: input.customerId, validUntil: input.validUntil, currency: input.currency,
          subtotal: subtotal.toFixed(), taxTotal: '0', total: subtotal.toFixed(), lines,
          createdById: actor.id, reason: input.reason,
        },
      });
      await tx.auditEntry.create({
        data: { actorId: actor.id, action: 'QUOTATION_CREATED', entityType: 'Quotation', entityId: quote.id,
          reason: input.reason, priorState: {}, currentState: { status: quote.status, total: subtotal.toFixed() } },
      });
      return quote;
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async decideQuotation(id: string, input: QuotationDecision, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const quote = await tx.quotation.findUnique({ where: { id } });
      if (!quote) throw new NotFoundException('Quotation not found');
      if (quote.status === 'APPROVED' || quote.status === 'CONVERTED') throw new ConflictException('Approved or converted quotations are immutable');
      if (input.decision === 'APPROVE' && quote.validUntil < new Date().toISOString().slice(0, 10)) throw new BadRequestException('Expired quotation cannot be approved');
      const status = input.decision === 'APPROVE' ? 'APPROVED' : input.decision === 'SEND' ? 'SENT' : 'REJECTED';
      const updated = await tx.quotation.update({
        where: { id },
        data: input.decision === 'APPROVE'
          ? { status, approvedById: actor.id, approvedAt: new Date() }
          : { status },
      });
      await tx.auditEntry.create({
        data: { actorId: actor.id, action: 'QUOTATION_' + input.decision, entityType: 'Quotation', entityId: id,
          reason: input.reason, priorState: { status: quote.status }, currentState: { status } },
      });
      return updated;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }

  async reviseQuotation(id: string, input: QuotationRevision, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.quotationRevision.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return tx.quotation.findUniqueOrThrow({ where: { id } });
      const quote = await tx.quotation.findUnique({ where: { id } });
      if (!quote) throw new NotFoundException('Quotation not found');
      if (quote.status === 'CONVERTED' || quote.status === 'APPROVED') throw new ConflictException('Approved or converted quotations cannot be revised');
      const products = await tx.product.findMany({ where: { id: { in: input.lines.map(line => line.productId) }, active: true }, include: { unit: true } });
      let subtotal = new D('0');
      const lines = input.lines.map((line, index) => {
        const product = products.find(row => row.id === line.productId);
        if (!product) throw new BadRequestException(`Active product required on line ${index + 1}`);
        const lineTotal = new D(line.quantity).mul(line.unitPrice);
        subtotal = subtotal.plus(lineTotal);
        return { lineNumber: index + 1, productId: product.id, productCode: product.code, quantity: line.quantity, unitCode: product.unit.code, unitPrice: line.unitPrice, lineTotal: lineTotal.toFixed() };
      });
      const credit = await tx.customerCreditProfile.findUnique({ where: { customerId: quote.customerId } });
      if (!credit || credit.status !== 'APPROVED' || credit.currency !== input.currency || credit.approvedUntil < new Date().toISOString().slice(0, 10)) throw new BadRequestException('A valid approved matching-currency customer credit profile is required');
      if (subtotal.gt(credit.creditLimit)) throw new ConflictException('Quotation revision exceeds the approved customer credit limit');
      const nextVersion = quote.version + 1;
      const snapshot = { status: quote.status, validUntil: input.validUntil, currency: input.currency, lines, subtotal: subtotal.toFixed(), total: subtotal.toFixed() };
      await tx.quotationRevision.create({ data: { quotationId: id, version: nextVersion, idempotencyKey: input.idempotencyKey, snapshot, reason: input.reason, actorId: actor.id } });
      const updated = await tx.quotation.update({ where: { id }, data: { status: 'DRAFT', version: nextVersion, validUntil: input.validUntil, currency: input.currency, subtotal: subtotal.toFixed(), taxTotal: '0', total: subtotal.toFixed(), lines, reason: input.reason } });
      await tx.auditEntry.create({ data: { actorId: actor.id, action: 'QUOTATION_REVISED', entityType: 'Quotation', entityId: id, reason: input.reason, priorState: { status: quote.status, version: quote.version }, currentState: { status: updated.status, version: nextVersion, total: subtotal.toFixed() } } });
      return updated;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }

  async recordNegotiation(id: string, input: SalesNegotiation, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.salesNegotiation.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return duplicate;
      const quote = await tx.quotation.findUnique({ where: { id } });
      if (!quote) throw new NotFoundException('Quotation not found');
      if (quote.status === 'CONVERTED') throw new ConflictException('Negotiation history cannot change a converted quotation');
      const row = await tx.salesNegotiation.create({ data: { idempotencyKey: input.idempotencyKey, quotationId: id, type: input.type, summary: input.summary, outcome: input.outcome, nextFollowUpAt: input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : null, actorId: actor.id } });
      await tx.auditEntry.create({ data: { actorId: actor.id, action: 'QUOTATION_NEGOTIATION_RECORDED', entityType: 'Quotation', entityId: id, reason: input.reason, priorState: {}, currentState: { negotiationId: row.id, type: input.type, outcome: input.outcome } } });
      return row;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }

  async signContract(id: string, input: ContractSign, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.contractReference.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return duplicate;
      const contract = await tx.contractReference.findUnique({ where: { id } });
      if (!contract) throw new NotFoundException('Contract not found');
      if (contract.status === 'SIGNED' || contract.status === 'ACTIVE' || contract.status === 'AMENDED') throw new ConflictException('Contract is already signed');
      const effective = new Date(`${input.effectiveAt}T00:00:00Z`);
      const expires = input.expiresAt ? new Date(`${input.expiresAt}T00:00:00Z`) : null;
      if (expires && expires <= effective) throw new BadRequestException('Contract expiry must follow its effective date');
      const updated = await tx.contractReference.update({ where: { id }, data: { idempotencyKey: input.idempotencyKey, status: 'SIGNED', effectiveAt: effective, expiresAt: expires, signedAt: new Date(), signedDocumentUrl: input.signedDocumentUrl, parties: input.parties, totalCommitment: input.totalCommitment, currency: input.currency, paymentSchedule: input.paymentSchedule, approvedById: actor.id, approvedAt: contract.approvedAt ?? new Date(), approvalEvidence: input.reason, version: contract.version + 1 } });
      await tx.auditEntry.create({ data: { actorId: actor.id, action: 'CONTRACT_SIGNED_APPROVED', entityType: 'ContractReference', entityId: id, reason: input.reason, priorState: { status: contract.status, version: contract.version }, currentState: { status: 'SIGNED', version: updated.version, signedAt: updated.signedAt } } });
      return updated;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }

  async amendContract(id: string, input: ContractAmendment, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.contractAmendment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return duplicate;
      const contract = await tx.contractReference.findUnique({ where: { id } });
      if (!contract) throw new NotFoundException('Contract not found');
      if (!['SIGNED','ACTIVE','AMENDED'].includes(contract.status)) throw new ConflictException('Only a signed or active contract can be amended');
      const amendmentNumber = contract.version + 1;
      const amendment = await tx.contractAmendment.create({ data: { contractId: id, amendmentNumber, idempotencyKey: input.idempotencyKey, changes: input.changes as Prisma.InputJsonValue, reason: input.reason, actorId: actor.id, approvedById: actor.id, approvedAt: new Date(), effectiveAt: new Date(`${input.effectiveAt}T00:00:00Z`) } });
      const updated = await tx.contractReference.update({ where: { id }, data: { status: 'AMENDED', version: amendmentNumber } });
      await tx.auditEntry.create({ data: { actorId: actor.id, action: 'CONTRACT_AMENDED', entityType: 'ContractReference', entityId: id, reason: input.reason, priorState: { status: contract.status, version: contract.version }, currentState: { status: 'AMENDED', version: updated.version, amendmentId: amendment.id } } });
      return amendment;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }

  async convertQuotation(id: string, input: QuotationConvert, actor: SessionUser, scope: TenantScope) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.salesOrder.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return duplicate;
      const quote = await tx.quotation.findUnique({ where: { id } });
      if (!quote) throw new NotFoundException('Quotation not found');
      if (quote.status !== 'APPROVED') throw new ConflictException('Only an approved quotation can be converted');
      if (quote.validUntil < new Date().toISOString().slice(0, 10)) throw new BadRequestException('Expired quotation cannot be converted');
      const contract = await tx.contractReference.findFirst({ where: { id: input.contractId, customerId: quote.customerId, companyId: scope.companyId, branchId: scope.branchId!, departmentId: scope.departmentId!, status: { in: ['SIGNED','ACTIVE','AMENDED'] } } });
      if (!contract || !contract.signedAt || !contract.approvedById || !contract.signedDocumentUrl) throw new BadRequestException('A signed contract with approved evidence is required');
      if (Date.parse(input.deliveryDueAt) <= Date.now()) throw new BadRequestException('Delivery deadline must be in the future');
      const rawLines = Array.isArray(quote.lines) ? quote.lines as Array<{ productId?: string; quantity?: string }> : [];
      if (!rawLines.length) throw new ConflictException('Quotation has no convertible lines');
      const products = await tx.product.findMany({ where: { id: { in: rawLines.map(line => line.productId!).filter(Boolean) }, active: true }, include: { unit: true } });
      if (products.length !== rawLines.length) throw new ConflictException('Quotation contains an inactive or missing product');
      const order = await tx.salesOrder.create({ data: {
        reference: input.reference, idempotencyKey: input.idempotencyKey, customerId: quote.customerId, contractId: contract.id,
        deliveryDueAt: new Date(input.deliveryDueAt), requirements: input.requirements || `Converted from ${quote.reference}`,
        createdById: actor.id, companyId: scope.companyId, branchId: scope.branchId!, departmentId: scope.departmentId!,
        status: 'CONFIRMED', confirmedAt: new Date(),
        orderItem_order: { create: rawLines.map((line, index) => {
          const product = products.find(row => row.id === line.productId)!;
          return { lineNumber: index + 1, productId: product.id, unitId: product.unitId, quantity: line.quantity! };
        }) },
      } });
      await tx.orderTransition.create({ data: { orderId: order.id, actorId: actor.id, action: 'CONFIRM', fromStatus: null, toStatus: 'CONFIRMED', version: 0, reason: input.reason, idempotencyKey: input.idempotencyKey } });
      await tx.quotation.update({ where: { id }, data: { status: 'CONVERTED', salesOrderId: order.id, contractId: contract.id } });
      await tx.auditEntry.create({ data: { actorId: actor.id, action: 'QUOTATION_CONVERTED_TO_ORDER', entityType: 'Quotation', entityId: id, reason: input.reason, priorState: { status: 'APPROVED' }, currentState: { status: 'CONVERTED', salesOrderId: order.id } } });
      await tx.auditEntry.create({ data: { actorId: actor.id, action: 'ORDER_CONFIRMED', entityType: 'SalesOrder', entityId: order.id, reason: input.reason, priorState: { status: null }, currentState: { status: 'CONFIRMED', quotationId: id } } });
      await tx.outboxEvent.create({ data: { actorId: actor.id, eventType: 'sales.order.confirmed', entityType: 'SalesOrder', entityId: order.id, deduplicationKey: 'orders:'+input.idempotencyKey, payload: { quotationId: id, contractId: contract.id }, status: 'DELIVERED', deliveredAt: new Date() } });
      return order;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }

  async approveCredit(input: CreditProfile, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.customerCreditProfile.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return duplicate;
      const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
      if (!customer?.active) throw new BadRequestException('Active customer required');
      if (input.approvedUntil < new Date().toISOString().slice(0, 10)) throw new BadRequestException('Credit approval cannot already be expired');
      const profile = await tx.customerCreditProfile.upsert({
        where: { customerId: input.customerId },
        create: { idempotencyKey: input.idempotencyKey, customerId: input.customerId, status: 'APPROVED', creditLimit: input.creditLimit,
          currency: input.currency, approvedUntil: input.approvedUntil, approvedById: actor.id, approvedAt: new Date(), reason: input.reason },
        update: { status: 'APPROVED', creditLimit: input.creditLimit, currency: input.currency, approvedUntil: input.approvedUntil,
          approvedById: actor.id, approvedAt: new Date(), reason: input.reason },
      });
      await tx.auditEntry.create({
        data: { actorId: actor.id, action: 'CUSTOMER_CREDIT_APPROVED', entityType: 'CustomerCreditProfile', entityId: profile.id,
          reason: input.reason, priorState: {}, currentState: { status: 'APPROVED', creditLimit: input.creditLimit } },
      });
      return profile;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }

  async createCollectionPromise(input: CollectionPromise, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.collectionPromise.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return duplicate;
      const document = await tx.accountingDocument.findUnique({ where: { id: input.documentId }, include: { customer: true, payments: true } });
      if (!document || document.kind !== 'INVOICE' || document.status !== 'POSTED' || !document.customerId) throw new BadRequestException('Posted customer invoice required');
      const paid = document.payments.reduce((sum, payment) => sum.plus(payment.amount), new D('0'));
      const outstanding = new D(document.total.toFixed()).minus(paid);
      const promised = new D(input.promisedAmount);
      if (promised.gt(outstanding)) throw new ConflictException('Promise cannot exceed the invoice outstanding balance');
      const promise = await tx.collectionPromise.create({
        data: { idempotencyKey: input.idempotencyKey, reference: 'CP-' + input.idempotencyKey.replaceAll('-', '').slice(0, 10).toUpperCase(),
          documentId: document.id, customerId: document.customerId, promisedAmount: promised.toFixed(), promisedAt: input.promisedAt,
          status: 'PENDING', reason: input.reason, actorId: actor.id },
      });
      await tx.auditEntry.create({
        data: { actorId: actor.id, action: 'COLLECTION_PROMISE_RECORDED', entityType: 'CollectionPromise', entityId: promise.id,
          reason: input.reason, priorState: {}, currentState: { status: 'PENDING', promisedAmount: promised.toFixed(), promisedAt: input.promisedAt } },
      });
      return promise;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }

  async createPayrollRun(input: PayrollRunCreate, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.payrollIntegrationRun.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return duplicate;
      const start = `${input.month}-01`;
      const next = new Date(`${start}T00:00:00Z`);
      next.setUTCMonth(next.getUTCMonth() + 1);
      const end = next.toISOString().slice(0, 10);
      const employees = await tx.employee.findMany({ where: { active: true }, include: { overtime: { where: { date: { gte: start, lt: end }, status: 'APPROVED' } }, records: { where: { date: { gte: start, lt: end } } } }, orderBy: { employeeCode: 'asc' } });
      const snapshot = employees.map(employee => ({
        employeeId: employee.id, employeeCode: employee.employeeCode, displayName: employee.displayName,
        reviewed: employee.records.length > 0 && employee.records.every(record => !!record.reviewedAt),
        presentDays: employee.records.filter(record => record.status === 'PRESENT').length,
        approvedOvertimeMinutes: employee.overtime.reduce((sum, row) => sum + row.minutes, 0),
      }));
      const unreviewed = snapshot.filter(row => !row.reviewed).length;
      if (unreviewed) throw new ConflictException(`${unreviewed} employee attendance records are not fully reviewed for this month`);
      const bytes = Buffer.from(JSON.stringify(snapshot));
      const hash = createHash('sha256').update(bytes).digest('hex');
      const run = await tx.payrollIntegrationRun.create({
        data: { idempotencyKey: input.idempotencyKey, reference: 'PR-' + input.month + '-' + input.idempotencyKey.slice(0, 8),
          month: input.month, status: 'PREVIEW', snapshot, snapshotHash: hash, employeeCount: snapshot.length,
          actorId: actor.id, reason: input.reason },
      });
      await tx.auditEntry.create({
        data: { actorId: actor.id, action: 'PAYROLL_INTEGRATION_PREVIEW', entityType: 'PayrollIntegrationRun', entityId: run.id,
          reason: input.reason, priorState: {}, currentState: { status: 'PREVIEW', employeeCount: snapshot.length, snapshotHash: hash } },
      });
      return run;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }

  async decidePayrollRun(id: string, input: PayrollRunDecision, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const run = await tx.payrollIntegrationRun.findUnique({ where: { id } });
      if (!run) throw new NotFoundException('Payroll run not found');
      let status: 'APPROVED'|'REJECTED'|'EXPORTED'|'CANCELLED';
      if (input.decision === 'APPROVE') {
        if (run.status !== 'PREVIEW') throw new ConflictException('Only preview payroll runs can be approved');
        status = 'APPROVED';
      } else if (input.decision === 'REJECT') {
        if (run.status !== 'PREVIEW') throw new ConflictException('Only preview payroll runs can be rejected');
        status = 'REJECTED';
      } else {
        if (run.status !== 'APPROVED') throw new ConflictException('Only approved payroll runs can be marked exported');
        status = 'EXPORTED';
      }
      const updated = await tx.payrollIntegrationRun.update({
        where: { id },
        data: input.decision === 'APPROVE'
          ? { status, approvedById: actor.id, approvedAt: new Date() }
          : input.decision === 'MARK_EXPORTED'
            ? { status, exportedAt: new Date() }
            : { status },
      });
      await tx.auditEntry.create({
        data: { actorId: actor.id, action: 'PAYROLL_RUN_' + input.decision, entityType: 'PayrollIntegrationRun', entityId: id,
          reason: input.reason, priorState: { status: run.status }, currentState: { status } },
      });
      return updated;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }
}
