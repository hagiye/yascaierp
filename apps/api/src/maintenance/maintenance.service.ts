import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  maintenanceDashboardSchema,
  maintenanceOptionsSchema,
  type EquipmentCreate,
  type MaintenancePlanCreate,
  type SessionUser,
  type SparePartIssue,
  type WorkOrderAction,
  type WorkOrderCreate,
} from '@yascai/shared';
import { DatabaseService } from '../database.service.js';
import { OrderNotifications } from '../orders/notifications.js';
import { D } from '../materials/calculation.js';

@Injectable()
export class MaintenanceService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(OrderNotifications) private readonly events: OrderNotifications,
  ) {}

  async options() {
    const [workCenters, equipment, spareParts] = await Promise.all([
      this.db.client.workCenter.findMany({ where: { active: true }, select: { id: true, code: true, name: true }, orderBy: { code: 'asc' } }),
      this.db.client.maintenanceEquipment.findMany({ select: { id: true, code: true, name: true, status: true }, orderBy: { code: 'asc' } }),
      this.db.client.maintenanceSparePart.findMany({ select: { id: true, code: true, name: true, availableQuantity: true }, orderBy: { code: 'asc' } }),
    ]);
    return maintenanceOptionsSchema.parse({
      workCenters,
      equipment,
      spareParts: spareParts.map(part => ({ id: part.id, code: part.code, name: part.name, availableQuantity: part.availableQuantity.toFixed() })),
    });
  }

  async dashboard() {
    const now = new Date();
    const [equipmentCount, overduePlans, workOrders, downtime, openParts] = await Promise.all([
      this.db.client.maintenanceEquipment.count(),
      this.db.client.maintenancePlan.count({ where: { active: true, nextDueAt: { lt: now } } }),
      this.db.client.maintenanceWorkOrder.findMany({
        where: { status: { in: ['DRAFT','SCHEDULED','IN_PROGRESS','ON_HOLD'] } },
        include: { equipment: { select: { id: true, code: true, name: true, workCenterId: true } } },
        orderBy: [{ priority: 'desc' }, { scheduledStartAt: 'asc' }],
      }),
      this.db.client.maintenanceWorkOrder.aggregate({ _sum: { downtimeMinutes: true } }),
      this.db.client.maintenanceSparePart.count(),
    ]);
    void openParts;
    const capacityBlocks = workOrders
      .filter(order => order.equipment.workCenterId)
      .map(order => ({
        workCenterId: order.equipment.workCenterId!,
        workCenterName: '',
        workOrderId: order.id,
        startAt: order.scheduledStartAt.toISOString(),
        endAt: order.scheduledEndAt.toISOString(),
      }));
    if (capacityBlocks.length) {
      const centers = await this.db.client.workCenter.findMany({ where: { id: { in: capacityBlocks.map(v => v.workCenterId) } }, select: { id: true, name: true } });
      for (const block of capacityBlocks) block.workCenterName = centers.find(center => center.id === block.workCenterId)?.name ?? 'Unknown work center';
    }
    return maintenanceDashboardSchema.parse({
      equipmentCount,
      overduePlans,
      openWorkOrders: workOrders.length,
      criticalWorkOrders: workOrders.filter(order => order.priority === 'CRITICAL').length,
      totalDowntimeMinutes: downtime._sum.downtimeMinutes ?? 0,
      workOrders: workOrders.map(order => ({
        id: order.id, reference: order.reference, status: order.status, type: order.type, priority: order.priority,
        description: order.description, scheduledStartAt: order.scheduledStartAt.toISOString(), scheduledEndAt: order.scheduledEndAt.toISOString(),
        actualStartAt: order.actualStartAt?.toISOString() ?? null, actualEndAt: order.actualEndAt?.toISOString() ?? null,
        downtimeMinutes: order.downtimeMinutes, equipment: order.equipment,
      })),
      capacityBlocks,
    });
  }

  async createEquipment(input: EquipmentCreate, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      if (await tx.maintenanceEquipment.findUnique({ where: { code: input.code } })) throw new ConflictException('Equipment code already exists');
      if (input.workCenterId) {
        const center = await tx.workCenter.findUnique({ where: { id: input.workCenterId } });
        if (!center?.active) throw new BadRequestException('Active work center required');
      }
      const equipment = await tx.maintenanceEquipment.create({
        data: {
          code: input.code, name: input.name, serialNumber: input.serialNumber, location: input.location,
          workCenterId: input.workCenterId, criticality: input.criticality,
        },
      });
      await tx.auditEntry.create({ data: {
        actorId: actor.id, entityType: 'MaintenanceEquipment', entityId: equipment.id,
        action: 'MAINTENANCE_EQUIPMENT_CREATED', reason: input.reason,
        priorState: {}, currentState: { code: equipment.code, status: equipment.status, workCenterId: input.workCenterId },
      } });
      await this.events.publishWorkflow(tx, {
        id: equipment.id, entityType: 'MaintenanceEquipment', actorId: actor.id,
        key: input.idempotencyKey, requestHash: input.idempotencyKey,
        action: 'MAINTENANCE_EQUIPMENT_CREATED', reason: input.reason,
        roles: ['PRODUCTION','GENERAL_MANAGER'], link: '/maintenance',
      });
      return equipment;
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async createPlan(input: MaintenancePlanCreate, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.maintenancePlan.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return duplicate;
      const equipment = await tx.maintenanceEquipment.findUnique({ where: { id: input.equipmentId } });
      if (!equipment || equipment.status === 'RETIRED') throw new NotFoundException('Active equipment not found');
      const plan = await tx.maintenancePlan.create({ data: {
        idempotencyKey: input.idempotencyKey, equipmentId: input.equipmentId, name: input.name,
        frequencyDays: input.frequencyDays, meterInterval: input.meterInterval, nextDueAt: new Date(input.nextDueAt), instructions: input.instructions,
      } });
      await tx.auditEntry.create({ data: {
        actorId: actor.id, entityType: 'MaintenancePlan', entityId: plan.id,
        action: 'PREVENTIVE_MAINTENANCE_PLANNED', reason: input.reason,
        priorState: {}, currentState: { equipmentId: input.equipmentId, nextDueAt: input.nextDueAt },
      } });
      await this.events.publishWorkflow(tx, {
        id: plan.id, entityType: 'MaintenancePlan', actorId: actor.id,
        key: input.idempotencyKey, requestHash: input.idempotencyKey,
        action: 'PREVENTIVE_MAINTENANCE_PLANNED', reason: input.reason,
        roles: ['PRODUCTION','GENERAL_MANAGER'], link: '/maintenance',
      });
      return plan;
    }, { isolationLevel: 'RepeatableRead', timeout: 15000 });
  }

  async createWorkOrder(input: WorkOrderCreate, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.maintenanceWorkOrder.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return duplicate;
      const equipment = await tx.maintenanceEquipment.findUnique({ where: { id: input.equipmentId } });
      if (!equipment || equipment.status === 'RETIRED') throw new NotFoundException('Active equipment not found');
      if (input.planId) {
        const plan = await tx.maintenancePlan.findUnique({ where: { id: input.planId } });
        if (!plan || plan.equipmentId !== input.equipmentId) throw new BadRequestException('Plan/equipment mismatch');
      }
      const start = new Date(input.scheduledStartAt), end = new Date(input.scheduledEndAt);
      if (equipment.workCenterId) {
        const conflict = await tx.maintenanceWorkOrder.findFirst({
          where: {
            equipment: { workCenterId: equipment.workCenterId },
            status: { in: ['DRAFT','SCHEDULED','IN_PROGRESS','ON_HOLD'] },
            scheduledStartAt: { lt: end },
            scheduledEndAt: { gt: start },
          },
        });
        if (conflict) throw new ConflictException('Equipment work-center downtime overlaps another maintenance work order');
      }
      const workOrder = await tx.maintenanceWorkOrder.create({
        data: {
          idempotencyKey: input.idempotencyKey, reference: 'WO-' + input.idempotencyKey.replaceAll('-', '').slice(0, 10).toUpperCase(),
          equipmentId: input.equipmentId, planId: input.planId, type: input.type, priority: input.priority,
          status: 'SCHEDULED', description: input.description, scheduledStartAt: start, scheduledEndAt: end,
          createdById: actor.id,
        },
      });
      await tx.auditEntry.create({ data: {
        actorId: actor.id, entityType: 'MaintenanceWorkOrder', entityId: workOrder.id,
        action: 'MAINTENANCE_WORK_ORDER_CREATED', reason: input.reason,
        priorState: { equipmentStatus: equipment.status }, currentState: { status: workOrder.status, scheduledStartAt: input.scheduledStartAt },
      } });
      await this.events.publishWorkflow(tx, {
        id: workOrder.id, entityType: 'MaintenanceWorkOrder', actorId: actor.id,
        key: input.idempotencyKey, requestHash: input.idempotencyKey,
        action: 'MAINTENANCE_WORK_ORDER_CREATED', reason: input.reason,
        roles: ['PRODUCTION','GENERAL_MANAGER'], link: '/maintenance',
      });
      return workOrder;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }

  async workOrderAction(id: string, input: WorkOrderAction, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "MaintenanceWorkOrder" WHERE id=${id}::uuid FOR UPDATE`;
      const workOrder = await tx.maintenanceWorkOrder.findUnique({ where: { id }, include: { equipment: true } });
      if (!workOrder) throw new NotFoundException('Work order not found');
      let status: 'IN_PROGRESS'|'ON_HOLD'|'COMPLETED'|'CANCELLED'|null = null;
      let data: Record<string, unknown> = {};
      if (input.action === 'START') {
        if (workOrder.status !== 'SCHEDULED') throw new ConflictException('Only scheduled work orders can start');
        status = 'IN_PROGRESS';
        data = { status, actualStartAt: input.startedAt ? new Date(input.startedAt) : new Date() };
      } else if (input.action === 'HOLD') {
        if (workOrder.status !== 'IN_PROGRESS') throw new ConflictException('Only in-progress work orders can be held');
        status = 'ON_HOLD';
        data = { status };
      } else if (input.action === 'CANCEL') {
        if (workOrder.status === 'COMPLETED') throw new ConflictException('Completed work orders cannot be cancelled');
        status = 'CANCELLED';
        data = { status, actualEndAt: new Date() };
      } else {
        if (workOrder.status !== 'IN_PROGRESS' && workOrder.status !== 'ON_HOLD') throw new ConflictException('Work order is not controllable');
        status = 'COMPLETED';
        data = {
          status, actualEndAt: input.completedAt ? new Date(input.completedAt) : new Date(),
          downtimeMinutes: input.downtimeMinutes ?? workOrder.downtimeMinutes,
          failureCause: input.failureCause, workPerformed: input.workPerformed, completedById: actor.id,
        };
      }
      const updated = await tx.maintenanceWorkOrder.update({ where: { id }, data });
      if (input.action === 'START') await tx.maintenanceEquipment.update({ where: { id: workOrder.equipmentId }, data: { status: 'UNDER_MAINTENANCE' } });
      if (status === 'COMPLETED' || status === 'CANCELLED') await tx.maintenanceEquipment.update({ where: { id: workOrder.equipmentId }, data: { status: 'ACTIVE' } });
      await tx.auditEntry.create({ data: {
        actorId: actor.id, entityType: 'MaintenanceWorkOrder', entityId: id,
        action: 'MAINTENANCE_WORK_ORDER_' + input.action, reason: input.reason,
        priorState: { status: workOrder.status }, currentState: { status },
      } });
      await this.events.publishWorkflow(tx, {
        id, entityType: 'MaintenanceWorkOrder', actorId: actor.id,
        key: input.idempotencyKey, requestHash: input.idempotencyKey,
        action: 'MAINTENANCE_WORK_ORDER_' + input.action, reason: input.reason,
        roles: ['PRODUCTION','GENERAL_MANAGER'], link: '/maintenance',
      });
      return updated;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }

  async issueSparePart(workOrderId: string, input: SparePartIssue, actor: SessionUser) {
    return this.db.client.$transaction(async tx => {
      const duplicate = await tx.maintenancePartIssue.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (duplicate) return duplicate;
      const workOrder = await tx.maintenanceWorkOrder.findUnique({ where: { id: workOrderId } });
      if (!workOrder || workOrder.status === 'COMPLETED' || workOrder.status === 'CANCELLED') throw new ConflictException('Spare parts require an active work order');
      const part = await tx.maintenanceSparePart.findUnique({ where: { code: input.partCode } });
      if (!part) {
        const created = await tx.maintenanceSparePart.create({ data: { code: input.partCode, name: input.partName, availableQuantity: '0' } });
        throw new ConflictException(`No stock exists for spare part ${created.code}`);
      }
      const quantity = new D(input.quantity);
      const available = new D(part.availableQuantity.toFixed());
      if (quantity.gt(available)) throw new ConflictException('Insufficient spare-part stock');
      await tx.maintenanceSparePart.update({ where: { id: part.id }, data: { availableQuantity: available.minus(quantity).toFixed() } });
      const issue = await tx.maintenancePartIssue.create({ data: {
        idempotencyKey: input.idempotencyKey, workOrderId, partId: part.id,
        quantity: quantity.toFixed(), actorId: actor.id, reason: input.reason,
      } });
      await tx.auditEntry.create({ data: {
        actorId: actor.id, entityType: 'MaintenancePartIssue', entityId: issue.id,
        action: 'MAINTENANCE_SPARE_PART_ISSUE', reason: input.reason,
        priorState: { availableQuantity: available.toFixed() },
        currentState: { availableQuantity: available.minus(quantity).toFixed(), workOrderId },
      } });
      return issue;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  }
}
