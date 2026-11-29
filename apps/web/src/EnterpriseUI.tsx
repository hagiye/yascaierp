import { useState, type FormEvent } from 'react';
import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query';
import type { Session } from '@yascai/shared';
import { getPlanningRun,getPlanningRuns,createPlanningRun,getProductionPlans,getProductionPlan,createProductionPlan,approveProductionPlan } from './planning-api';
import { CalendarDays, Download, FileChartColumn, Clock3, Users, CalendarCheck, PackageSearch } from 'lucide-react';

const demo = 'DEMO/UNAPPROVED';

function PageHeading({eyebrow,title,description,action}:{eyebrow:string;title:string;description:string;action?:string}) {
 return <div className="page-heading enterprise-heading">
  <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="muted">{description}</p></div>
  <div className="heading-actions"><span className="tag">{demo}</span>{action && <button className="primary compact" type="button">{action}</button>}</div>
 </div>;
}

export function PlanningPage({session}:{session:Session}) {
 const [openedAt]=useState(()=>Date.now());
 const [tab,setTab]=useState<'MRP'|'Calendar'|'Capacity'>('MRP');
 const [selected,setSelected]=useState('');
 const client=useQueryClient();
 const runs=useQuery({queryKey:['planning-runs'],queryFn:getPlanningRuns});
 const activeId=selected||runs.data?.[0]?.id;
 const run=useQuery({queryKey:['planning-run',activeId],queryFn:()=>getPlanningRun(activeId!),enabled:!!activeId});
 const create=useMutation({mutationFn:(form:HTMLFormElement)=>{const f=new FormData(form);const from=String(f.get('from'));const to=String(f.get('to'));const bucket=String(f.get('bucket')) as 'WEEK'|'MONTH';return createPlanningRun({idempotencyKey:crypto.randomUUID(),reason:String(f.get('reason')),from,to,bucket,demandPlanId:null},session.csrfToken);},onSuccess:async value=>{await client.invalidateQueries({queryKey:['planning-runs']});setSelected(value.id);}});
 const plans=useQuery({queryKey:['production-plans'],queryFn:getProductionPlans});
 const [planId,setPlanId]=useState('');
 const activePlanId=planId||plans.data?.[0]?.id;
 const plan=useQuery({queryKey:['production-plan',activePlanId],queryFn:()=>getProductionPlan(activePlanId!),enabled:!!activePlanId});
 const makePlan=useMutation({mutationFn:(form:HTMLFormElement)=>{const f=new FormData(form);return createProductionPlan({idempotencyKey:crypto.randomUUID(),reason:String(f.get('reason')),from:String(f.get('from')),to:String(f.get('to')),demandPlanId:null},session.csrfToken);},onSuccess:async value=>{await client.invalidateQueries({queryKey:['production-plans']});setPlanId(value.id);}});
 const approve=useMutation({mutationFn:(reason:string)=>approveProductionPlan(activePlanId!,{idempotencyKey:crypto.randomUUID(),reason},session.csrfToken),onSuccess:async()=>{await client.invalidateQueries({queryKey:['production-plan',activePlanId]});await client.invalidateQueries({queryKey:['production-plans']});}});
 const runView=run.data;
 const shortageCount=runView?.projections.filter(p=>Number(p.shortage)>0).length??0;
 const pastDue=runView?.recommendations.filter(r=>r.infeasible).length??0;
 const baseBudget=runView?.recommendations.reduce((sum,r)=>sum+Number(r.baseCurrencyBudget),0)??0;
 return <>
  <PageHeading eyebrow="Planning & production control" title="Planning" description="Time-phased material needs, production capacity and delivery exceptions." action="Create planning run"/>
  <div className="demo-banner">MRP recommendations are planning snapshots only. Procurement conversion still requires Finance approval; no purchase or stock authorization is created.</div>
  <section className="stat-grid" aria-label="Planning KPIs">
   <article className="stat-card"><span>Projected shortage periods</span><strong>{shortageCount}</strong><small>{runView?'From saved MRP snapshot':'No run loaded'}</small></article>
   <article className="stat-card gold"><span>Past-due recommendations</span><strong>{pastDue}</strong><small>Latest placement has passed</small></article>
   <article className="stat-card green"><span>Purchase recommendations</span><strong>{runView?.recommendations.length??0}</strong><small>No committed purchase</small></article>
   <article className="stat-card red"><span>Forecast funding</span><strong>{baseBudget.toLocaleString(undefined,{maximumFractionDigits:2})}</strong><small>ETB assumption</small></article>
  </section>
  <div className="enterprise-tabs" role="tablist" aria-label="Planning views">
   {(['MRP','Calendar','Capacity'] as const).map(v=><button key={v} role="tab" aria-selected={tab===v} className={tab===v?'active':''} onClick={()=>setTab(v)}>{v==='MRP'?'Material requirements':v}</button>)}
  </div>
  {tab==='MRP' && <>
   <section className="panel">
    <div className="panel-heading"><div><p className="eyebrow">Recalculate against demand plan</p><h2>Create planning run</h2></div></div>
    <form className="filter-bar" onSubmit={(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();create.mutate(e.currentTarget);}}>
     <label>From<input type="date" name="from" required defaultValue={new Date().toISOString().slice(0,10)}/></label>
     <label>To<input type="date" name="to" required defaultValue={new Date(openedAt+180*86400000).toISOString().slice(0,10)}/></label>
     <label>Period<select name="bucket" defaultValue="MONTH"><option value="MONTH">Monthly</option><option value="WEEK">Weekly</option></select></label>
     <label>Run reason<input name="reason" required minLength={8} defaultValue="DEMO/UNAPPROVED planning snapshot"/></label>
     <button className="primary" disabled={create.isPending}>{create.isPending?'Calculating…':'Run MRP'}</button>
    </form>
    {create.error&&<p role="alert" className="warning">{create.error.message}</p>}
   </section>
   {runs.isError&&<p role="alert" className="warning">Planning runs could not be loaded.</p>}
   {runs.data&&runs.data.length>0&&<section className="panel">
    <div className="panel-heading"><div><p className="eyebrow">Saved immutable snapshots</p><h2>Planning runs</h2></div><label>Selected run<select value={activeId} onChange={e=>setSelected(e.target.value)}>{runs.data.map(r=><option key={r.id} value={r.id}>{new Date(r.createdAt).toLocaleString()} · {r.recommendationCount} recommendations</option>)}</select></label></div>
   </section>}
   {run.isPending&&<p role="status">Loading planning run…</p>}
   {run.error&&<p role="alert" className="warning">{run.error.message}</p>}
   {runView&&<>
    <section className="panel">
     <div className="panel-heading"><div><p className="eyebrow">Time-phased projection</p><h2>Material requirements</h2></div><span className="tag subtle">{runView.bucket.toLowerCase()} snapshot</span></div>
     <div className="table-scroll"><table><caption>Decimal stock values in each material’s stock unit</caption><thead><tr><th>Material</th><th>Period</th><th>Opening</th><th>Reservations</th><th>Gross requirement</th><th>Scheduled receipts</th><th>Safety</th><th>Ending</th><th>Shortage</th><th>Recommended buy</th><th>Latest order</th></tr></thead><tbody>{runView.projections.map(p=><tr key={p.id}><td><strong>{p.material.name}</strong></td><td>{new Date(p.periodStart).toLocaleDateString()}–{new Date(p.periodEnd).toLocaleDateString()}</td><td>{p.openingInventory}</td><td>{p.reservations}</td><td>{p.grossRequirement}</td><td>{p.scheduledReceipts}</td><td>{p.safetyStock}</td><td>{p.endingInventory}</td><td>{Number(p.shortage)>0?<span className="tag danger">{p.shortage} {p.unit.code}</span>:<span className="tag ok">None</span>}</td><td>{p.plannedPurchase} {p.unit.code}</td><td>{p.latestOrderAt?new Date(p.latestOrderAt).toLocaleDateString():'—'}{p.infeasible&&(<><br/><span className="tag danger">Past due</span></>)}</td></tr>)}</tbody></table></div>
    </section>
    <section className="panel">
     <div className="panel-heading"><div><p className="eyebrow">Procurement planning, not purchase authority</p><h2>Purchase recommendations & funding</h2></div><span className="tag subtle">Forecast ETB: {baseBudget.toLocaleString(undefined,{maximumFractionDigits:2})}</span></div>
     {runView.recommendations.length?<div className="table-scroll"><table><thead><tr><th>Material</th><th>Supplier</th><th>Quantity</th><th>Need by</th><th>Latest placement</th><th>Currency</th><th>Estimated unit</th><th>Landed cost</th><th>Base budget</th><th>Status</th></tr></thead><tbody>{runView.recommendations.map(r=><tr key={r.id}><td><strong>{r.material.name}</strong></td><td>{r.supplier?.name??'Supplier not selected'}</td><td>{r.quantity} {r.unit.code}</td><td>{new Date(r.needAt).toLocaleDateString()}</td><td>{new Date(r.latestOrderAt).toLocaleDateString()}</td><td>{r.currency}</td><td>{r.estimatedUnitCost}</td><td>{r.landedCost}</td><td>{r.baseCurrencyBudget}</td><td>{r.infeasible?<span className="tag danger">Past due</span>:<span className="tag warn">{r.status}</span>}</td></tr>)}</tbody></table></div>:<p>No purchase recommendation is required in this snapshot.</p>}
    </section>
   </>}
   {!runView&&!runs.isPending&&<section className="panel"><h2>No planning run yet</h2><p>Create a snapshot after a saved demand plan has approved, non-demo BOM coverage.</p></section>}
  </>}
  {tab==='Calendar' && <>
   <section className="panel"><div className="panel-heading"><div><p className="eyebrow">Persisted production plan</p><h2>Production calendar</h2></div></div>
    <form className="filter-bar" onSubmit={(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();makePlan.mutate(e.currentTarget);}}>
     <label>From<input type="date" name="from" required defaultValue={new Date().toISOString().slice(0,10)}/></label>
     <label>To<input type="date" name="to" required defaultValue={new Date(openedAt+90*86400000).toISOString().slice(0,10)}/></label>
     <label>Plan reason<input name="reason" required minLength={8} defaultValue="DEMO/UNAPPROVED production plan"/></label>
     <button className="primary" disabled={makePlan.isPending}>{makePlan.isPending?'Creating…':'Create draft plan'}</button>
    </form>
    {makePlan.error&&<p role="alert" className="warning">{makePlan.error.message}</p>}
   </section>
   {plans.data&&plans.data.length>0&&<section className="panel"><div className="panel-heading"><div><p className="eyebrow">Draft / approved plans</p><h2>Production plan register</h2></div><label>Selected plan<select value={activePlanId} onChange={e=>setPlanId(e.target.value)}>{plans.data.map(p=><option key={p.id} value={p.id}>{p.reference} · {p.status}</option>)}</select></label></div>
    {plan.data&&<>
     <div className="catalog-actions"><span className="tag">{plan.data.status}</span><span className="tag subtle">{plan.data.batches.length} planned batches</span>{plan.data.status==='DRAFT'&&<button className="primary" onClick={()=>approve.mutate('Named PRODUCTION approval for the draft plan')}>Approve as Production</button>}</div>
     {approve.error&&<p role="alert" className="warning">{approve.error.message}</p>}
     <div className="table-scroll"><table><thead><tr><th>Batch</th><th>Product</th><th>Work center</th><th>Planned quantity</th><th>Start</th><th>End</th><th>Status</th><th>Exception</th></tr></thead><tbody>{plan.data.batches.map((b,i)=><tr key={b.id}><td><strong>PB-{i+1}</strong></td><td>{b.product.name}</td><td>{b.workCenter.name}</td><td>{b.plannedQuantity} {b.unit.code}</td><td>{new Date(b.plannedStartAt).toLocaleString()}</td><td>{new Date(b.plannedEndAt).toLocaleString()}</td><td><span className={b.status==='APPROVED'?'tag ok':'tag warn'}>{b.status}</span></td><td>{b.delayReason??'—'}</td></tr>)}</tbody></table></div>
     {plan.data.exceptions.length>0&&<div className="warning">{plan.data.exceptions.map(e=><p key={e.code+'-'+(e.entityId??'')}><strong>{e.severity}: </strong>{e.message}</p>)}</div>}
    </>}
   </section>}
   {!plans.data?.length&&!plans.isPending&&<section className="panel"><h2>No production plan yet</h2><p>Create a draft plan from a saved demand plan.</p></section>}
  </>}
  {tab==='Capacity' && <section className="panel"><div className="panel-heading"><div><p className="eyebrow">Committed work-center load</p><h2>Capacity exceptions</h2></div><span className="tag subtle">Approved plans only</span></div>
   {plan.data?<div className="capacity-list">{plan.data.batches.map((b,i)=><div key={b.id}><span><b>{b.workCenter.name}</b><small>{new Date(b.plannedStartAt).toLocaleDateString()} · PB-{i+1}</small></span><div className="progress"><i style={{width:plan.data?.status==='APPROVED'?'100%':'70%',background:b.status==='RESCHEDULED'||plan.data?.status==='DRAFT'?'#f5a315':'#26845e'}} /></div><strong>{b.status==='RESCHEDULED'?'Reschedule':'Committed'}</strong></div>)}</div>:<p>Create or select a production plan to inspect capacity conflicts.</p>}
  </section>}
</>;
}

export function ReportsPage() {
 const [tab,setTab]=useState('Catalog');
 const reports=['Customer fulfillment','Demand forecast accuracy','Material shortages','Procurement commitments','Finance cash projection','Production plan vs actual','QC pass/fail and holds','Shipment timeliness','Notification escalation','Audit activity'];
 return <>
  <PageHeading eyebrow="Reporting & intelligence" title="Reports" description="Department filters, reusable schedules and server-ready export views." action="Save report schedule"/>
  <div className="demo-banner">Report rows are DEMO/UNAPPROVED examples. PDF/XLSX exports require the Prompt 18 report service.</div>
  <div className="enterprise-tabs" role="tablist" aria-label="Reporting views">
   {['Catalog','Filter builder','Scheduled runs'].map(v=><button key={v} role="tab" aria-selected={tab===v} className={tab===v?'active':''} onClick={()=>setTab(v)}>{v}</button>)}
  </div>
  {tab==='Catalog' && <><section className="filter-bar" aria-label="Report filters"><label>Date from<input type="date" defaultValue="2026-11-01"/></label><label>Date to<input type="date" defaultValue="2026-11-28"/></label><label>Department<select defaultValue="Management"><option>Management</option><option>Marketing</option><option>Production</option><option>Procurement</option><option>Finance</option><option>QC / QA</option><option>Dispatch</option></select></label><label>Time grouping<select defaultValue="Monthly"><option>Daily</option><option>Weekly</option><option>Monthly</option><option>Quarterly</option></select></label><button className="primary">Apply filters</button></section>
  <div className="report-layout"><section className="panel report-catalog"><div className="panel-heading"><div><p className="eyebrow">Available reports</p><h2>Report catalog</h2></div><FileChartColumn size={20}/></div>{reports.map((r,i)=><button className={i===0?'report-row active':'report-row'} key={r}><span><FileChartColumn size={17}/><b>{r}</b></span><small>›</small></button>)}</section>
  <section className="panel"><div className="panel-heading"><div><p className="eyebrow">Customer fulfillment</p><h2>Preview</h2></div><div className="heading-actions"><button className="secondary"><Download size={15}/> PDF</button><button className="secondary"><Download size={15}/> XLSX</button></div></div><div className="table-scroll"><table><thead><tr><th>Customer</th><th>Order</th><th>Ordered kg</th><th>Shipped kg</th><th>Fulfillment</th></tr></thead><tbody><tr><td>Heineken Breweries</td><td>SO-DEMO-1028</td><td>2,400</td><td>1,800</td><td><span className="tag warn">75%</span></td></tr><tr><td>BGI Ethiopia</td><td>SO-DEMO-1031</td><td>1,850</td><td>1,850</td><td><span className="tag ok">100%</span></td></tr></tbody></table></div></section></div></>}
  {tab==='Filter builder' && <section className="panel"><h2>Advanced report definition</h2><div className="form-grid"><label>Customer<select><option>All customers</option></select></label><label>Product<select><option>All six product categories</option></select></label><label>Raw material<input placeholder="Search raw material"/></label><label>Supplier<input placeholder="Search supplier"/></label><label>Status<select><option>All statuses</option></select></label><label>Assignee<input placeholder="Search assignee"/></label></div><div className="catalog-actions"><button className="primary">Preview report</button><button className="secondary">Clear filters</button></div></section>}
  {tab==='Scheduled runs' && <section className="panel"><div className="panel-heading"><div><p className="eyebrow">Authorized schedules</p><h2>Past and upcoming runs</h2></div><span className="tag subtle">Local pilot</span></div><div className="table-scroll"><table><thead><tr><th>Report</th><th>Frequency</th><th>Next run</th><th>Recipients</th><th>Status</th></tr></thead><tbody><tr><td>Weekly fulfillment</td><td>Weekly</td><td>Mon 09:00 EAT</td><td>Management</td><td><span className="tag ok">Scheduled</span></td></tr><tr><td>QC exception history</td><td>Monthly</td><td>01 Dec 2026</td><td>QA / Production</td><td><span className="tag warn">Review</span></td></tr></tbody></table></div></section>}
</>;
}

export function AttendancePage() {
 const [tab,setTab]=useState('Daily');
 return <>
  <PageHeading eyebrow="People & payroll readiness" title="Attendance" description="Daily presence, leave, overtime and reviewed monthly summaries." action="Import attendance"/>
  <div className="demo-banner">Employee and attendance records are DEMO/UNAPPROVED examples. No payroll integration or biometric template is claimed.</div>
  <div className="enterprise-tabs" role="tablist" aria-label="Attendance views">
   {['Daily','Employees','Shifts','Exceptions','Leave','Overtime','Imports','Monthly summary'].map(v=><button key={v} role="tab" aria-selected={tab===v} className={tab===v?'active':''} onClick={()=>setTab(v)}>{v}</button>)}
  </div>
  {tab==='Daily' && <><section className="attendance-actions"><div className="clock-card"><Clock3 size={22}/><div><strong>07:36 EAT</strong><small>Saturday, 28 November 2026</small></div></div><div className="catalog-actions"><button className="primary">Check in</button><button className="secondary">Record leave</button></div></section><section className="panel"><div className="panel-heading"><div><p className="eyebrow">Today</p><h2>Daily attendance</h2></div><span className="tag subtle">Reviewed shifts</span></div><div className="table-scroll"><table><thead><tr><th>Employee</th><th>Department</th><th>Shift</th><th>Check in</th><th>Check out</th><th>Status</th></tr></thead><tbody><tr><td>Demo Employee 01</td><td>Production</td><td>06:00–14:00</td><td>05:58</td><td>14:04</td><td><span className="tag ok">Present</span></td></tr><tr><td>Demo Employee 02</td><td>QC / QA</td><td>08:00–16:00</td><td>08:11</td><td>—</td><td><span className="tag warn">Late</span></td></tr></tbody></table></div></section></>}
  {tab==='Monthly summary' && <section className="panel"><div className="panel-heading"><div><p className="eyebrow">November 2026</p><h2>Monthly attendance summary</h2></div><button className="secondary"><Download size={15}/> Export</button></div><div className="table-scroll"><table><thead><tr><th>Employee</th><th>Present</th><th>Absent</th><th>Leave</th><th>Late</th><th>Overtime hours</th><th>Reviewed</th></tr></thead><tbody><tr><td>Demo Employee 01</td><td>22</td><td>0</td><td>1</td><td>0</td><td>4.0</td><td><span className="tag ok">Ready</span></td></tr><tr><td>Demo Employee 02</td><td>20</td><td>1</td><td>1</td><td>2</td><td>2.5</td><td><span className="tag warn">Pending review</span></td></tr></tbody></table></div></section>}
  {!['Daily','Monthly summary'].includes(tab) && <section className="empty-workspace"><span>{tab==='Employees'?<Users/>:tab==='Imports'?<PackageSearch/>:tab==='Leave'?<CalendarCheck/>:<CalendarDays/>}</span><h2>{tab}</h2><p>The {tab.toLowerCase()} UI is ready for implementation against the authorized HR record model.</p><button className="primary">Open {tab.toLowerCase()}</button></section>}
</>;
}

