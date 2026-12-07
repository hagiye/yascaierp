import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@yascai/shared';
import {
  createEquipment,
  createMaintenancePlan,
  createWorkOrder,
  getMaintenanceDashboard,
  getMaintenanceOptions,
  maintenanceWorkOrderAction,
  issueMaintenanceSparePart,
} from './maintenance-api';

export function Maintenance({ session }: { session: Session }) {
  const client = useQueryClient();
  const options = useQuery({ queryKey: ['maintenance-options'], queryFn: getMaintenanceOptions });
  const dashboard = useQuery({ queryKey: ['maintenance-dashboard'], queryFn: getMaintenanceDashboard });
  const [tab, setTab] = useState<'Overview'|'Register'|'Plans'|'WorkOrders'>('Overview');
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ['maintenance-dashboard'] });
    await client.invalidateQueries({ queryKey: ['maintenance-options'] });
  };
  const createEquipmentMutation = useMutation({ mutationFn: (form: HTMLFormElement) => {
    const f = new FormData(form);
    return createEquipment({
      idempotencyKey: crypto.randomUUID(), code: String(f.get('code')), name: String(f.get('name')),
      serialNumber: String(f.get('serialNumber') || '') || null, location: String(f.get('location')),
      workCenterId: String(f.get('workCenterId') || '') || null, criticality: String(f.get('criticality')),
      reason: String(f.get('reason')),
    }, session.csrfToken);
  }, onSuccess: refresh });
  const createPlanMutation = useMutation({ mutationFn: (form: HTMLFormElement) => {
    const f = new FormData(form);
    return createMaintenancePlan({
      idempotencyKey: crypto.randomUUID(), equipmentId: String(f.get('equipmentId')), name: String(f.get('name')),
      frequencyDays: Number(f.get('frequencyDays')), meterInterval: String(f.get('meterInterval') || '') || null,
      nextDueAt: new Date(String(f.get('nextDueAt'))).toISOString(),
      instructions: String(f.get('instructions')), reason: String(f.get('reason')),
    }, session.csrfToken);
  }, onSuccess: refresh });
  const workOrderMutation = useMutation({ mutationFn: (form: HTMLFormElement) => {
    const f = new FormData(form);
    return createWorkOrder({
      idempotencyKey: crypto.randomUUID(), equipmentId: String(f.get('equipmentId')), planId: null,
      type: String(f.get('type')), priority: String(f.get('priority')), description: String(f.get('description')),
      scheduledStartAt: new Date(String(f.get('scheduledStartAt'))).toISOString(),
      scheduledEndAt: new Date(String(f.get('scheduledEndAt'))).toISOString(), reason: String(f.get('reason')),
    }, session.csrfToken);
  }, onSuccess: refresh });
  const actionMutation = useMutation({ mutationFn: ({ id, action }: { id: string; action: 'START'|'COMPLETE'|'HOLD'|'CANCEL' }) =>
    maintenanceWorkOrderAction(id, { idempotencyKey: crypto.randomUUID(), action, reason: 'DEMO/UNAPPROVED maintenance work-order action' }, session.csrfToken),
  onSuccess: refresh });
  const spareMutation = useMutation({ mutationFn: (form: HTMLFormElement) => {
    const f = new FormData(form);
    const workOrderId = String(f.get('workOrderId'));
    return issueMaintenanceSparePart(workOrderId, {
      idempotencyKey: crypto.randomUUID(), workOrderId, partCode: String(f.get('partCode')),
      partName: String(f.get('partName')), quantity: String(f.get('quantity')), reason: String(f.get('reason')),
    }, session.csrfToken);
  }, onSuccess: refresh });
  const submit = (e: FormEvent<HTMLFormElement>, mutation: { mutate: (value: HTMLFormElement) => void }) => {
    e.preventDefault();
    mutation.mutate(e.currentTarget);
  };
  const data = dashboard.data;
  return <>
    <div className="page-heading enterprise-heading">
      <div><p className="eyebrow">Production support</p><h1>Equipment Maintenance</h1><p className="muted">Register, preventive plans, breakdown work orders, spare parts and downtime capacity blocks.</p></div>
      <div className="heading-actions"><span className="tag">DEMO/UNAPPROVED</span></div>
    </div>
    <div className="demo-banner">Maintenance records are operational planning data. Real service procedures, intervals and spare-part specifications require authorized YASCAI maintenance approval.</div>
    <section className="stat-grid" aria-label="Maintenance KPIs">
      <article className="stat-card"><span>Registered equipment</span><strong>{data?.equipmentCount ?? '—'}</strong><small>Persisted assets</small></article>
      <article className="stat-card gold"><span>Overdue plans</span><strong>{data?.overduePlans ?? '—'}</strong><small>Requires scheduling</small></article>
      <article className="stat-card red"><span>Open work orders</span><strong>{data?.openWorkOrders ?? '—'}</strong><small>{data?.criticalWorkOrders ?? 0} critical</small></article>
      <article className="stat-card green"><span>Total downtime</span><strong>{data?.totalDowntimeMinutes ?? '—'}</strong><small>Minutes recorded</small></article>
    </section>
    <div className="enterprise-tabs" role="tablist" aria-label="Maintenance views">
      {(['Overview','Register','Plans','WorkOrders'] as const).map(v => <button key={v} role="tab" aria-selected={tab === v} className={tab === v ? 'active' : ''} onClick={() => setTab(v)}>{v === 'WorkOrders' ? 'Work orders' : v}</button>)}
    </div>
    {tab === 'Overview' && <>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Production capacity</p><h2>Scheduled downtime blocks</h2></div></div>
        {data?.capacityBlocks.length ? <div className="table-scroll"><table><thead><tr><th>Work center</th><th>Work order</th><th>From</th><th>To</th></tr></thead><tbody>{data.capacityBlocks.map(block => <tr key={block.workOrderId}><td>{block.workCenterName}</td><td>{block.workOrderId}</td><td>{new Date(block.startAt).toLocaleString()}</td><td>{new Date(block.endAt).toLocaleString()}</td></tr>)}</tbody></table></div> : <p>No scheduled maintenance blocks are linked to work centers.</p>}
      </section>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Live register</p><h2>Open work orders</h2></div></div>
        {data?.workOrders.length ? <div className="table-scroll"><table><thead><tr><th>Reference</th><th>Equipment</th><th>Type</th><th>Priority</th><th>Status</th><th>Schedule</th><th>Actions</th></tr></thead><tbody>{data.workOrders.map(order => <tr key={order.id}><td><strong>{order.reference}</strong></td><td>{order.equipment.name}</td><td>{order.type}</td><td>{order.priority}</td><td>{order.status}</td><td>{new Date(order.scheduledStartAt).toLocaleString()}</td><td><button className="secondary compact" onClick={() => actionMutation.mutate({ id: order.id, action: order.status === 'SCHEDULED' ? 'START' : order.status === 'IN_PROGRESS' ? 'COMPLETE' : 'HOLD' })}>{order.status === 'SCHEDULED' ? 'Start' : order.status === 'IN_PROGRESS' ? 'Complete' : 'Hold'}</button></td></tr>)}</tbody></table></div> : <p>No open maintenance work orders.</p>}
      </section>
    </>}
    {tab === 'Register' && <section className="panel">
      <div className="panel-heading"><div><p className="eyebrow">Asset master</p><h2>Register equipment</h2></div></div>
      <form className="filter-bar" onSubmit={e => submit(e, createEquipmentMutation)}>
        <label>Code<input name="code" required minLength={2} placeholder="EQ-MIX-01" /></label>
        <label>Name<input name="name" required minLength={2} /></label>
        <label>Serial number<input name="serialNumber" /></label>
        <label>Location<input name="location" required minLength={2} /></label>
        <label>Work center<select name="workCenterId" defaultValue=""><option value="">Not linked</option>{options.data?.workCenters.map(center => <option key={center.id} value={center.id}>{center.name}</option>)}</select></label>
        <label>Criticality<select name="criticality" defaultValue="MEDIUM"><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option></select></label>
        <label>Reason<input name="reason" required minLength={8} defaultValue="DEMO/UNAPPROVED equipment register entry" /></label>
        <button className="primary" disabled={createEquipmentMutation.isPending}>Register equipment</button>
      </form>
      {createEquipmentMutation.error && <p role="alert" className="warning">{createEquipmentMutation.error.message}</p>}
      {options.data?.equipment.length ? <div className="table-scroll"><table><thead><tr><th>Code</th><th>Name</th><th>Status</th></tr></thead><tbody>{options.data.equipment.map(equipment => <tr key={equipment.id}><td><strong>{equipment.code}</strong></td><td>{equipment.name}</td><td>{equipment.status}</td></tr>)}</tbody></table></div> : <p>No equipment registered.</p>}
    </section>}
    {tab === 'Plans' && <section className="panel">
      <div className="panel-heading"><div><p className="eyebrow">Preventive maintenance</p><h2>Create maintenance plan</h2></div></div>
      <form className="filter-bar" onSubmit={e => submit(e, createPlanMutation)}>
        <label>Equipment<select name="equipmentId" required>{options.data?.equipment.filter(e => e.status !== 'RETIRED').map(equipment => <option key={equipment.id} value={equipment.id}>{equipment.code} · {equipment.name}</option>)}</select></label>
        <label>Plan name<input name="name" required minLength={2} /></label>
        <label>Frequency days<input name="frequencyDays" type="number" min="1" max="3650" required defaultValue="30" /></label>
        <label>Meter interval<input name="meterInterval" placeholder="Optional decimal" /></label>
        <label>Next due<input name="nextDueAt" type="datetime-local" required /></label>
        <label>Instructions<input name="instructions" required minLength={8} /></label>
        <label>Reason<input name="reason" required minLength={8} defaultValue="DEMO/UNAPPROVED preventive plan" /></label>
        <button className="primary" disabled={createPlanMutation.isPending}>Create plan</button>
      </form>
      {createPlanMutation.error && <p role="alert" className="warning">{createPlanMutation.error.message}</p>}
    </section>}
    {tab === 'WorkOrders' && <>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Breakdown or preventive execution</p><h2>Create work order</h2></div></div>
        <form className="filter-bar" onSubmit={e => submit(e, workOrderMutation)}>
          <label>Equipment<select name="equipmentId" required>{options.data?.equipment.map(equipment => <option key={equipment.id} value={equipment.id}>{equipment.code} · {equipment.name}</option>)}</select></label>
          <label>Type<select name="type"><option>PREVENTIVE</option><option>BREAKDOWN</option><option>CORRECTIVE</option><option>CALIBRATION</option></select></label>
          <label>Priority<select name="priority"><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option></select></label>
          <label>Description<input name="description" required minLength={8} /></label>
          <label>Scheduled start<input name="scheduledStartAt" type="datetime-local" required /></label>
          <label>Scheduled end<input name="scheduledEndAt" type="datetime-local" required /></label>
          <label>Reason<input name="reason" required minLength={8} defaultValue="DEMO/UNAPPROVED work order" /></label>
          <button className="primary" disabled={workOrderMutation.isPending}>Create work order</button>
        </form>
        {workOrderMutation.error && <p role="alert" className="warning">{workOrderMutation.error.message}</p>}
      </section>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Stock issue</p><h2>Issue spare parts</h2></div></div>
        <form className="filter-bar" onSubmit={e => submit(e, spareMutation)}>
          <label>Work order ID<input name="workOrderId" required placeholder="UUID" /></label>
          <label>Part code<input name="partCode" required /></label>
          <label>Part name<input name="partName" required /></label>
          <label>Quantity<input name="quantity" required placeholder="1.000000" /></label>
          <label>Reason<input name="reason" required minLength={8} defaultValue="DEMO/UNAPPROVED spare issue" /></label>
          <button className="primary" disabled={spareMutation.isPending}>Issue part</button>
        </form>
        {spareMutation.error && <p role="alert" className="warning">{spareMutation.error.message}</p>}
        {options.data?.spareParts.length ? <div className="table-scroll"><table><thead><tr><th>Code</th><th>Name</th><th>Available</th></tr></thead><tbody>{options.data.spareParts.map(part => <tr key={part.id}><td>{part.code}</td><td>{part.name}</td><td>{part.availableQuantity}</td></tr>)}</tbody></table></div> : <p>No spare-part stock is registered.</p>}
      </section>
    </>}
  </>;
}
