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
} from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { D } from '../materials/calculation.js';

@Injectable()
export class SalesHrService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async snapshot() {
    const [quotations, creditProfiles, promises, payrollRuns] = await Promise.all([
      this.db.client.quotation.findMany({ include: { customer: true }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.db.client.customerCreditProfile.findMany({ include: { customer: true }, orderBy: { updatedAt: 'desc' }, take: 100 }),
      this.db.client.collectionPromise.findMany({ include: { customer: true, document: true }, orderBy: { promisedAt: 'asc' }, take: 100 }),
      this.db.client.payrollIntegrationRun.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    ]);
    return salesHrSnapshotSchema.parse({
      quotations: quotations.map(row => ({
        id: row.id, reference: row.reference, status: row.status, customerId: row.customerId,
        customerName: row.customer.name, validUntil: row.validUntil, currency: row.currency, total: row.total.toFixed(),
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
