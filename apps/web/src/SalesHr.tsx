import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@yascai/shared';
import {
  approveCredit,
  createCollectionPromise,
  createPayrollRun,
  createQuotation,
  decidePayrollRun,
  decideQuotation,
  getSalesHrSnapshot,
} from './sales-hr-api';

export function SalesHr({ session }: { session: Session }) {
  const client = useQueryClient();
  const snapshot = useQuery({ queryKey: ['sales-hr'], queryFn: getSalesHrSnapshot });
  const [tab, setTab] = useState<'Quotations'|'Credit'|'Collections'|'Payroll'>('Quotations');
  const refresh = () => client.invalidateQueries({ queryKey: ['sales-hr'] });
  const quotation = useMutation({ mutationFn: (form: HTMLFormElement) => {
    const f = new FormData(form);
    return createQuotation({
      idempotencyKey: crypto.randomUUID(), customerId: String(f.get('customerId')), validUntil: String(f.get('validUntil')),
      currency: String(f.get('currency')), lines: [{ productId: String(f.get('productId')), quantity: String(f.get('quantity')), unitPrice: String(f.get('unitPrice')) }],
      reason: String(f.get('reason')),
    }, session.csrfToken);
  }, onSuccess: refresh });
  const credit = useMutation({ mutationFn: (form: HTMLFormElement) => {
    const f = new FormData(form);
    return approveCredit({
      idempotencyKey: crypto.randomUUID(), customerId: String(f.get('customerId')), creditLimit: String(f.get('creditLimit')),
      currency: String(f.get('currency')), approvedUntil: String(f.get('approvedUntil')), reason: String(f.get('reason')),
    }, session.csrfToken);
  }, onSuccess: refresh });
  const collection = useMutation({ mutationFn: (form: HTMLFormElement) => {
    const f = new FormData(form);
    return createCollectionPromise({
      idempotencyKey: crypto.randomUUID(), documentId: String(f.get('documentId')), promisedAmount: String(f.get('promisedAmount')),
      promisedAt: String(f.get('promisedAt')), reason: String(f.get('reason')),
    }, session.csrfToken);
  }, onSuccess: refresh });
  const payroll = useMutation({ mutationFn: (form: HTMLFormElement) => {
    const f = new FormData(form);
    return createPayrollRun({
      idempotencyKey: crypto.randomUUID(), month: String(f.get('month')), reason: String(f.get('reason')),
    }, session.csrfToken);
  }, onSuccess: refresh });
  const submit = (e: FormEvent<HTMLFormElement>, mutation: { mutate: (value: HTMLFormElement) => void }) => {
    e.preventDefault();
    mutation.mutate(e.currentTarget);
  };
  const quoteDecision = useMutation({ mutationFn: ({ id, decision }: { id: string; decision: 'APPROVE'|'REJECT'|'SEND' }) =>
    decideQuotation(id, { idempotencyKey: crypto.randomUUID(), decision, reason: 'DEMO/UNAPPROVED quotation decision' }, session.csrfToken),
  onSuccess: refresh });
  const payrollDecision = useMutation({ mutationFn: ({ id, decision }: { id: string; decision: 'APPROVE'|'REJECT'|'MARK_EXPORTED' }) =>
    decidePayrollRun(id, { idempotencyKey: crypto.randomUUID(), decision, reason: 'DEMO/UNAPPROVED payroll integration decision' }, session.csrfToken),
  onSuccess: refresh });
  const data = snapshot.data;
  return <>
    <div className="page-heading enterprise-heading">
      <div><p className="eyebrow">Sales and HR extensions</p><h1>Sales & Payroll</h1><p className="muted">Approved quotations, customer credit, collection promises and payroll-ready monthly snapshots.</p></div>
      <div className="heading-actions"><span className="tag">DEMO/UNAPPROVED</span></div>
    </div>
    <div className="demo-banner">No external payroll provider or tax calculation is connected. External payroll approval and tax treatment require authorized Finance and HR sign-off.</div>
    <div className="enterprise-tabs" role="tablist" aria-label="Sales and payroll views">
      {(['Quotations','Credit','Collections','Payroll'] as const).map(v => <button key={v} role="tab" aria-selected={tab === v} className={tab === v ? 'active' : ''} onClick={() => setTab(v)}>{v}</button>)}
    </div>
    {snapshot.isError && <p role="alert" className="warning">Sales and payroll snapshot could not be loaded.</p>}
    {tab === 'Quotations' && <>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Pricing control</p><h2>Create quotation</h2></div></div>
        <form className="filter-bar" onSubmit={e => submit(e, quotation)}>
          <label>Customer ID<input name="customerId" required placeholder="UUID" /></label>
          <label>Product ID<input name="productId" required placeholder="UUID" /></label>
          <label>Quantity<input name="quantity" required placeholder="1.000000" /></label>
          <label>Unit price<input name="unitPrice" required placeholder="0.000000" /></label>
          <label>Currency<input name="currency" required defaultValue="ETB" /></label>
          <label>Valid until<input name="validUntil" type="date" required /></label>
          <label>Reason<input name="reason" required minLength={8} defaultValue="DEMO/UNAPPROVED quotation" /></label>
          <button className="primary" disabled={quotation.isPending}>Create quotation</button>
        </form>
        {quotation.error && <p role="alert" className="warning">{quotation.error.message}</p>}
      </section>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Quotation register</p><h2>Open quotations</h2></div></div>
        {data?.quotations.length ? <div className="table-scroll"><table><thead><tr><th>Reference</th><th>Customer</th><th>Total</th><th>Valid until</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data.quotations.map(row => <tr key={row.id}><td><strong>{row.reference}</strong></td><td>{row.customerName}</td><td>{row.total} {row.currency}</td><td>{row.validUntil}</td><td>{row.status}</td><td>{row.status === 'DRAFT' || row.status === 'SENT' ? <><button className="secondary compact" onClick={() => quoteDecision.mutate({ id: row.id, decision: 'APPROVE' })}>Approve</button>{' '}<button className="secondary compact" onClick={() => quoteDecision.mutate({ id: row.id, decision: 'REJECT' })}>Reject</button></> : '—'}</td></tr>)}</tbody></table></div> : <p>No quotations.</p>}
      </section>
    </>}
    {tab === 'Credit' && <section className="panel">
      <div className="panel-heading"><div><p className="eyebrow">Finance-approved credit</p><h2>Customer credit profile</h2></div></div>
      <form className="filter-bar" onSubmit={e => submit(e, credit)}>
        <label>Customer ID<input name="customerId" required placeholder="UUID" /></label>
        <label>Credit limit<input name="creditLimit" required /></label>
        <label>Currency<input name="currency" required defaultValue="ETB" /></label>
        <label>Approved until<input name="approvedUntil" type="date" required /></label>
        <label>Reason<input name="reason" required minLength={8} defaultValue="DEMO/UNAPPROVED credit approval" /></label>
        <button className="primary" disabled={credit.isPending}>Approve credit</button>
      </form>
      {credit.error && <p role="alert" className="warning">{credit.error.message}</p>}
      {data?.creditProfiles.length ? <div className="table-scroll"><table><thead><tr><th>Customer</th><th>Limit</th><th>Status</th><th>Approved until</th></tr></thead><tbody>{data.creditProfiles.map(row => <tr key={row.id}><td>{row.customerName}</td><td>{row.creditLimit} {row.currency}</td><td>{row.status}</td><td>{row.approvedUntil}</td></tr>)}</tbody></table></div> : <p>No credit profiles.</p>}
    </section>}
    {tab === 'Collections' && <section className="panel">
      <div className="panel-heading"><div><p className="eyebrow">Invoice collection</p><h2>Record payment promise</h2></div></div>
      <form className="filter-bar" onSubmit={e => submit(e, collection)}>
        <label>Invoice document ID<input name="documentId" required placeholder="UUID" /></label>
        <label>Promised amount<input name="promisedAmount" required /></label>
        <label>Promise date<input name="promisedAt" type="date" required /></label>
        <label>Reason<input name="reason" required minLength={8} defaultValue="DEMO/UNAPPROVED collection promise" /></label>
        <button className="primary" disabled={collection.isPending}>Record promise</button>
      </form>
      {collection.error && <p role="alert" className="warning">{collection.error.message}</p>}
      {data?.collectionPromises.length ? <div className="table-scroll"><table><thead><tr><th>Reference</th><th>Customer</th><th>Amount</th><th>Date</th><th>Status</th></tr></thead><tbody>{data.collectionPromises.map(row => <tr key={row.id}><td><strong>{row.reference}</strong></td><td>{row.customerName}</td><td>{row.promisedAmount}</td><td>{row.promisedAt}</td><td>{row.status}</td></tr>)}</tbody></table></div> : <p>No collection promises.</p>}
    </section>}
    {tab === 'Payroll' && <>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">Reviewed attendance snapshot</p><h2>Create payroll integration preview</h2></div></div>
        <form className="filter-bar" onSubmit={e => submit(e, payroll)}>
          <label>Month<input name="month" required placeholder="2026-12" /></label>
          <label>Reason<input name="reason" required minLength={8} defaultValue="DEMO/UNAPPROVED payroll preview" /></label>
          <button className="primary" disabled={payroll.isPending}>Create preview</button>
        </form>
        {payroll.error && <p role="alert" className="warning">{payroll.error.message}</p>}
      </section>
      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">No external provider claim</p><h2>Payroll runs</h2></div></div>
        {data?.payrollRuns.length ? <div className="table-scroll"><table><thead><tr><th>Reference</th><th>Month</th><th>Employees</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data.payrollRuns.map(row => <tr key={row.id}><td><strong>{row.reference}</strong></td><td>{row.month}</td><td>{row.employeeCount}</td><td>{row.status}</td><td>{row.status === 'PREVIEW' ? <><button className="secondary compact" onClick={() => payrollDecision.mutate({ id: row.id, decision: 'APPROVE' })}>Approve</button>{' '}<button className="secondary compact" onClick={() => payrollDecision.mutate({ id: row.id, decision: 'REJECT' })}>Reject</button></> : row.status === 'APPROVED' ? <button className="secondary compact" onClick={() => payrollDecision.mutate({ id: row.id, decision: 'MARK_EXPORTED' })}>Mark exported</button> : '—'}</td></tr>)}</tbody></table></div> : <p>No payroll integration runs.</p>}
      </section>
    </>}
  </>;
}
