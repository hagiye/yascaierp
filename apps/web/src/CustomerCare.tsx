import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { Session } from '@yascai/shared';
import { createComplaint, createReturn, getComplaint, getComplaints, triageComplaint } from './customer-care-api';

export function CustomerCare({ session }: { session: Session }) {
  const [selectedId, setSelectedId] = useState('');
  const client = useQueryClient();
  const list = useQuery({ queryKey: ['customer-care'], queryFn: getComplaints });
  const detail = useQuery({ queryKey: ['customer-care', selectedId], queryFn: () => getComplaint(selectedId), enabled: !!selectedId });
  const create = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return createComplaint({
        idempotencyKey: crypto.randomUUID(),
        customerId: String(data.get('customerId')),
        shipmentId: String(data.get('shipmentId') || '') || undefined,
        batchId: String(data.get('batchId') || '') || undefined,
        quantity: String(data.get('quantity')),
        allegedIssue: String(data.get('issue')),
        severity: String(data.get('severity')),
        reportedAt: new Date().toISOString(),
        promisedResponseAt: data.get('promise')
          ? new Date(String(data.get('promise'))).toISOString()
          : new Date(Date.now() + 86400000).toISOString(),
        evidence: [],
      }, session.csrfToken);
    },
    onSuccess: async value => {
      await client.invalidateQueries({ queryKey: ['customer-care'] });
      setSelectedId(value.id);
    },
  });
  const triage = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return triageComplaint(selectedId, {
        idempotencyKey: crypto.randomUUID(), reason: String(data.get('reason')),
        qaOwnerId: String(data.get('qaOwnerId')), productionOwnerId: String(data.get('productionOwnerId')),
        dueAt: new Date(String(data.get('dueAt'))).toISOString(),
      }, session.csrfToken);
    },
    onSuccess: async () => client.invalidateQueries({ queryKey: ['customer-care', selectedId] }),
  });
  const rma = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return createReturn(selectedId, {
        idempotencyKey: crypto.randomUUID(), reason: String(data.get('reason')), quantity: String(data.get('quantity')),
      }, session.csrfToken);
    },
    onSuccess: async () => client.invalidateQueries({ queryKey: ['customer-care', selectedId] }),
  });

  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Marketing / QA / Production</p><h1>Customer Care</h1><p className="muted">Complaints, joint investigations, RMAs and authorized recalls.</p></div>
      <span className="tag">DEMO/UNAPPROVED</span>
    </div>
    <div className="demo-banner">Customer remedy, recall scope and regulatory action require YASCAI authorization. Complaint records do not authorize a recall or stock disposition.</div>
    <section className="stat-grid">
      <article className="stat-card"><span>Open complaints</span><strong>{list.data?.filter(c => c.status !== 'CLOSED').length ?? '—'}</strong></article>
      <article className="stat-card red"><span>Critical / high</span><strong>{list.data?.filter(c => c.severity === 'CRITICAL' || c.severity === 'HIGH').length ?? '—'}</strong></article>
      <article className="stat-card gold"><span>Joint investigations</span><strong>{list.data?.reduce((n,c) => n + c.investigations.length, 0) ?? '—'}</strong></article>
    </section>
    <section className="panel">
      <div className="panel-heading"><div><p className="eyebrow">Marketing intake</p><h2>Register complaint</h2></div></div>
      <form className="filter-bar" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); create.mutate(event.currentTarget); }}>
        <label>Customer ID<input name="customerId" required pattern="[0-9a-fA-F-]{36}" /></label>
        <label>Shipment ID<input name="shipmentId" pattern="[0-9a-fA-F-]{36}" /></label>
        <label>Batch ID<input name="batchId" pattern="[0-9a-fA-F-]{36}" /></label>
        <label>Quantity<input name="quantity" required defaultValue="1" /></label>
        <label>Severity<select name="severity" defaultValue="MEDIUM"><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option></select></label>
        <label>Promised response<input name="promise" type="datetime-local" /></label>
        <label>Alleged issue<textarea name="issue" required minLength={5} /></label>
        <button className="primary" disabled={create.isPending}>{create.isPending ? 'Registering…' : 'Send to QA + Production'}</button>
      </form>
      {create.error && <p role="alert" className="warning">{create.error.message}</p>}
    </section>
    {list.isPending && <p role="status">Loading complaints…</p>}
    {list.error && <p role="alert" className="warning">Complaints could not be loaded.</p>}
    {list.data && <section className="panel">
      <div className="panel-heading"><div><p className="eyebrow">Work queue</p><h2>Complaint register</h2></div></div>
      <div className="table-scroll"><table><thead><tr><th>Reference</th><th>Customer</th><th>Severity</th><th>Status</th><th>Response due</th><th>Open</th></tr></thead><tbody>{list.data.map(row => <tr key={row.id}><td><strong>{row.reference}</strong></td><td>{row.customer.name}</td><td>{row.severity}</td><td>{row.status}</td><td>{new Date(row.promisedResponseAt).toLocaleString()}</td><td><button className="secondary compact" onClick={() => setSelectedId(row.id)}>Open</button></td></tr>)}</tbody></table></div>
    </section>}
    {detail.data && <section className="panel">
      <div className="panel-heading"><div><p className="eyebrow">Case timeline</p><h2>{detail.data.reference}</h2></div><span className="tag">{detail.data.status}</span></div>
      <p><strong>Issue:</strong> {detail.data.allegedIssue}</p>
      <p><strong>Owner:</strong> {detail.data.owner} · <strong>Quantity:</strong> {detail.data.quantity}</p>
      {detail.data.investigations.length > 0 ? <ul>{detail.data.investigations.map(i => <li key={i.id}><strong>{i.department}:</strong> {i.status} · due {new Date(i.dueAt).toLocaleString()}</li>)}</ul> : <form className="filter-bar" onSubmit={event => { event.preventDefault(); triage.mutate(event.currentTarget); }}>
        <label>QA owner ID<input name="qaOwnerId" required /></label><label>Production owner ID<input name="productionOwnerId" required /></label><label>Due<input name="dueAt" type="datetime-local" required /></label><label>Reason<input name="reason" required defaultValue="DEMO/UNAPPROVED joint investigation" /></label><button className="primary" disabled={triage.isPending}>Assign QA + Production</button>
      </form>}
      {detail.data.status !== 'CLOSED' && <form className="filter-bar" onSubmit={event => { event.preventDefault(); rma.mutate(event.currentTarget); }}>
        <label>RMA quantity<input name="quantity" required defaultValue={detail.data.quantity} /></label><label>Reason<input name="reason" required defaultValue="DEMO/UNAPPROVED customer return" /></label><button className="secondary" disabled={rma.isPending}>Create quarantined RMA</button>
      </form>}
      {(triage.error || rma.error) && <p role="alert" className="warning">{triage.error?.message ?? rma.error?.message}</p>}
    </section>}
  </>;
}
