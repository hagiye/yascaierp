import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query';
import type { ReportQuery,Session } from '@yascai/shared';
import { getReportCatalog,getReportRecipients,getReportSchedules,getScheduleRuns,previewReport,runReport,runSavedReport,saveReportSchedule,reportExportUrl } from './reports-api';
import { getAttendanceEmployees,getAttendanceShifts,getAttendanceRecords,getMonthlyAttendance } from './attendance-api';
import { getPlanningRun,getPlanningRuns,createPlanningRun,getProductionPlans,getProductionPlan,createProductionPlan,approveProductionPlan } from './planning-api';
import { CalendarDays, Download, FileChartColumn, CalendarCheck, PackageSearch } from 'lucide-react';

const demo = 'DEMO/UNAPPROVED';

function PageHeading({eyebrow,title,description,action}:{eyebrow:string;title:string;description:string;action?:string}) {
 return <div className="page-heading enterprise-heading">
  <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="muted">{description}</p></div>
  <div className="heading-actions"><span className="tag">{demo}</span>{action && <button className="primary compact" type="button">{action}</button>}</div>
 </div>;
}

export function PlanningPage({session}:{session:Session}) {
 const [openedAt]=useState(()=>Date.now());
 const [params,setParams]=useSearchParams();
 const tab=(['MRP','Calendar','Capacity'].includes(params.get('tab')??'')?params.get('tab'):params.has('planId')?'Calendar':'MRP') as 'MRP'|'Calendar'|'Capacity';
 const select=(key:string,value:string)=>setParams(prior=>{const next=new URLSearchParams(prior);next.set(key,value);return next;});
 const setTab=(value:string)=>select('tab',value);
 const selected=params.get('runId')??'';
 const setSelected=(value:string)=>select('runId',value);
 const client=useQueryClient();
 const runs=useQuery({queryKey:['planning-runs'],queryFn:getPlanningRuns});
 const activeId=selected||runs.data?.[0]?.id;
 const run=useQuery({queryKey:['planning-run',activeId],queryFn:()=>getPlanningRun(activeId!),enabled:!!activeId});
 const create=useMutation({mutationFn:(form:HTMLFormElement)=>{const f=new FormData(form);const from=String(f.get('from'));const to=String(f.get('to'));const bucket=String(f.get('bucket')) as 'WEEK'|'MONTH';return createPlanningRun({idempotencyKey:crypto.randomUUID(),reason:String(f.get('reason')),from,to,bucket,demandPlanId:null},session.csrfToken);},onSuccess:async value=>{await client.invalidateQueries({queryKey:['planning-runs']});setSelected(value.id);}});
 const plans=useQuery({queryKey:['production-plans'],queryFn:getProductionPlans});
 const planId=params.get('planId')??'';
 const setPlanId=(value:string)=>select('planId',value);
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

export function ReportsPage({session}:{session:Session}) {
const [tab,setTab]=useState('Catalog');
const [kind,setKind]=useState<ReportQuery['kind']>('ORDERS');
const [from,setFrom]=useState('2026-11-01');
const [to,setTo]=useState('2026-11-30');
const [groupBy,setGroupBy]=useState<ReportQuery['groupBy']>('MONTH');
const [search,setSearch]=useState('');
const [scheduleName,setScheduleName]=useState('');
const [frequency,setFrequency]=useState<'DAILY'|'WEEKLY'|'MONTHLY'|'QUARTERLY'>('WEEKLY');
const [recipientIds,setRecipientIds]=useState<string[]>([]);
const [selectedScheduleId,setSelectedScheduleId]=useState('');
const catalog=useQuery({queryKey:['report-catalog'],queryFn:getReportCatalog});
const recipients=useQuery({queryKey:['report-recipients'],queryFn:getReportRecipients});
const schedules=useQuery({queryKey:['report-schedules'],queryFn:getReportSchedules});
const scheduleRuns=useQuery({queryKey:['report-schedule-runs',selectedScheduleId],queryFn:()=>getScheduleRuns(selectedScheduleId),enabled:Boolean(selectedScheduleId)});
const query:ReportQuery={kind,from,to,timezone:'Africa/Nairobi',groupBy,search};
const preview=useQuery({queryKey:['report-preview',query],queryFn:()=>previewReport(query),enabled:false});
const run=useMutation({mutationFn:()=>runReport({idempotencyKey:crypto.randomUUID(),query},session.csrfToken)});
const save=useMutation({mutationFn:(recipientIds:string[])=>saveReportSchedule({idempotencyKey:crypto.randomUUID(),expectedVersion:0,name:scheduleName||catalog.data?.find(r=>r.kind===kind)?.title||'Report schedule',query,recipientIds,enabled:true,frequency,time:'09:00',timezone:'Africa/Nairobi',weekday:1,dayOfMonth:1,window:'PREVIOUS_PERIOD'},session.csrfToken),onSuccess:()=>schedules.refetch()});
const runSaved=useMutation({mutationFn:(id:string)=>runSavedReport(id,session.csrfToken)});
const active=catalog.data?.find(r=>r.kind===kind);
return <>
 <PageHeading eyebrow="Reporting & intelligence" title="Reports" description="Server-filtered persisted reports, same-data PDF/XLSX exports and authorized local schedules." action="Saved schedules"/>
 <div className="demo-banner">Report values are DEMO/UNAPPROVED until department owners validate the calculations. Export URLs require an authenticated report recipient.</div>
 <div className="enterprise-tabs" role="tablist" aria-label="Reporting views">{['Catalog','Filter builder','Scheduled runs'].map(v=><button key={v} role="tab" aria-selected={tab===v} className={tab===v?'active':''} onClick={()=>setTab(v)}>{v}</button>)}</div>
 {tab==='Catalog'&&<>
  <section className="filter-bar" aria-label="Report filters"><label>Report<select value={kind} onChange={e=>setKind(e.target.value as ReportQuery['kind'])}>{catalog.data?.map(r=><option key={r.kind} value={r.kind}>{r.title}</option>)}</select></label><label>Date from<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Date to<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><label>Time grouping<select value={groupBy} onChange={e=>setGroupBy(e.target.value as ReportQuery['groupBy'])}><option value="DAY">Daily</option><option value="WEEK">Weekly</option><option value="MONTH">Monthly</option><option value="QUARTER">Quarterly</option><option value="YEAR">Yearly</option></select></label><label>Search<input value={search} onChange={e=>setSearch(e.target.value)} maxLength={200}/></label><button className="primary" onClick={()=>void preview.refetch()}>Apply filters</button></section>
  {preview.isError&&<p role="alert">{preview.error.message}</p>}
  {preview.data&&<div className="report-layout"><section className="panel report-catalog"><div className="panel-heading"><div><p className="eyebrow">Available reports</p><h2>{active?.title}</h2></div><FileChartColumn size={20}/></div><p className="muted">{active?.description}</p><p><b>Date basis:</b> {preview.data.dateBasis}</p>{preview.data.warnings.map(w=><p className="warning" key={w}>{w}</p>)}</section><section className="panel"><div className="panel-heading"><div><p className="eyebrow">Server preview</p><h2>Preview</h2></div><div className="heading-actions"><button className="secondary" disabled={run.isPending} onClick={()=>run.mutate()}><Download size={15}/> Run & prepare exports</button></div></div>{preview.data.rows.length?<div className="table-scroll"><table><thead><tr>{preview.data.columns.map(c=><th key={c.key}>{c.label}</th>)}</tr></thead><tbody>{preview.data.rows.slice(0,100).map(row=><tr key={row.id}>{preview.data!.columns.map(c=><td key={c.key}>{row.cells[c.key]??'—'}</td>)}</tr>)}</tbody></table></div>:<p>No persisted rows match these filters.</p>}<h3>Totals</h3>{preview.data.totals.map(t=><p key={t.key+t.group}>{t.key} / {t.group}: {t.value??'Unknown'} ({t.known} known, {t.missing} missing)</p>)}</section></div>}
  {run.data&&<section className="panel"><p role="status">Prepared report run {run.data.id}: {run.data.status}</p>{run.data.status==='SUCCEEDED'&&<div className="catalog-actions"><a className="secondary" href={reportExportUrl(run.data.id,'PDF')} download>Download PDF</a><a className="secondary" href={reportExportUrl(run.data.id,'XLSX')} download>Download XLSX</a></div>}</section>}
 </>}
 {tab==='Filter builder'&&<section className="panel"><h2>Advanced report definition</h2><label>Schedule name<input value={scheduleName} onChange={e=>setScheduleName(e.target.value)} maxLength={120}/></label><label>Frequency<select value={frequency} onChange={e=>setFrequency(e.target.value as typeof frequency)}><option>DAILY</option><option>WEEKLY</option><option>MONTHLY</option><option>QUARTERLY</option></select></label><label>Recipients<select multiple value={recipientIds.length?recipientIds:[session.user.id]} onChange={e=>setRecipientIds(Array.from(e.target.selectedOptions,o=>o.value))}>{recipients.data?.map(r=><option key={r.id} value={r.id}>{r.displayName}</option>)}</select></label><p className="muted">Schedules are created only for active users with report access. The owner is included.</p><button className="primary" disabled={!recipients.data||save.isPending} onClick={()=>save.mutate(Array.from(new Set([session.user.id,...recipientIds])))}>Save report schedule</button>{save.error&&<p role="alert">{save.error.message}</p>}</section>}
 {tab==='Scheduled runs'&&<section className="panel"><div className="panel-heading"><div><p className="eyebrow">Authorized schedules</p><h2>Past and upcoming runs</h2></div><span className="tag subtle">Local pilot worker</span></div>{schedules.isPending?<p>Loading schedules…</p>:schedules.data?.length?<><div className="table-scroll"><table><thead><tr><th>Name</th><th>Frequency</th><th>Next run</th><th>Recipients</th><th>Status</th><th>Action</th></tr></thead><tbody>{schedules.data.map(s=><tr key={s.id}><td>{s.name}</td><td>{s.frequency}</td><td>{s.nextRunAt?new Intl.DateTimeFormat('en-GB',{timeZone:s.timezone,dateStyle:'medium',timeStyle:'short'}).format(new Date(s.nextRunAt)): 'Disabled'}</td><td>{s.recipientIds.length}</td><td>{s.enabled?'Enabled':'Disabled'}</td><td><button className="secondary" disabled={runSaved.isPending} onClick={()=>{setSelectedScheduleId(s.id);runSaved.mutate(s.id);}}>Run now</button></td></tr>)}</tbody></table></div><label>Schedule history<select value={selectedScheduleId} onChange={e=>setSelectedScheduleId(e.target.value)}><option value="">Select schedule</option>{schedules.data.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>{scheduleRuns.data&&<div className="table-scroll"><table><thead><tr><th>Run</th><th>Status</th><th>Scheduled</th><th>Completed</th><th>Attempts</th><th>Error</th></tr></thead><tbody>{scheduleRuns.data.map(r=><tr key={r.id}><td>{r.id}</td><td>{r.status}</td><td>{r.scheduledFor??'Manual'}</td><td>{r.completedAt??'—'}</td><td>{r.attempts}</td><td>{r.error??'—'}</td></tr>)}</tbody></table></div>}</>:<p>No report schedules saved.</p>}{runSaved.data&&<p role="status">Run {runSaved.data.id}: {runSaved.data.status}</p>}</section>}
</>;
}

export function AttendancePage() {
 const [tab,setTab]=useState('Daily');
 const [date,setDate]=useState('2026-11-30');
 const [month,setMonth]=useState('2026-11');
 const [department,setDepartment]=useState('');
 const [search,setSearch]=useState('');
 const employees=useQuery({queryKey:['attendance-employees',search,department],queryFn:()=>getAttendanceEmployees(search,department)});
 const shifts=useQuery({queryKey:['attendance-shifts'],queryFn:getAttendanceShifts});
 const records=useQuery({queryKey:['attendance-records',date],queryFn:()=>getAttendanceRecords(date)});
 const monthly=useQuery({queryKey:['attendance-monthly',month,department],queryFn:()=>getMonthlyAttendance(month,department)});
 return <>
  <PageHeading eyebrow="People & payroll readiness" title="Attendance" description="Reviewed attendance records, leave, overtime and corrections. No payroll integration or biometric template is claimed." action="HR module"/>
  <div className="demo-banner">Attendance data is DEMO/UNAPPROVED until HR validates shifts, holidays, approval rules and employee mappings.</div>
  <div className="enterprise-tabs" role="tablist" aria-label="Attendance views">{['Daily','Employees','Shifts','Exceptions','Leave','Overtime','Imports','Monthly summary'].map(v=><button key={v} role="tab" aria-selected={tab===v} className={tab===v?'active':''} onClick={()=>setTab(v)}>{v}</button>)}</div>
  {tab==='Daily'&&<><section className="filter-bar"><label>Date<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label>Department<select value={department} onChange={e=>setDepartment(e.target.value)}><option value="">All departments</option>{['MARKETING','PRODUCTION','STORE','PROCUREMENT','FINANCE','QC','QA','DISPATCH','PLANNING','MANAGEMENT','HR'].map(v=><option key={v}>{v}</option>)}</select></label><label>Search<input value={search} onChange={e=>setSearch(e.target.value)} maxLength={200}/></label></section><section className="panel"><div className="panel-heading"><div><p className="eyebrow">{date}</p><h2>Daily attendance</h2></div><span className="tag subtle">Africa/Nairobi</span></div>{records.isPending?<p>Loading attendance…</p>:records.data?.length?<div className="table-scroll"><table><thead><tr><th>Employee</th><th>Check in</th><th>Check out</th><th>Status</th><th>Missing punch</th><th>Reviewed</th></tr></thead><tbody>{records.data.map(r=><tr key={r.id}><td>{r.employeeId}</td><td>{r.checkInAt?new Date(r.checkInAt).toLocaleString(): '—'}</td><td>{r.checkOutAt?new Date(r.checkOutAt).toLocaleString(): '—'}</td><td>{r.status}</td><td>{r.missingPunch?'Yes':'No'}</td><td>{r.reviewedAt?'Yes':'Pending'}</td></tr>)}</tbody></table></div>:<p>No persisted attendance records match this date.</p>}</section></>}
  {tab==='Employees'&&<section className="panel"><div className="panel-heading"><div><p className="eyebrow">Employee registry</p><h2>Employees</h2></div><span className="tag subtle">HR managed</span></div>{employees.isPending?<p>Loading employees…</p>:employees.data?.length?<div className="table-scroll"><table><thead><tr><th>Code</th><th>Name</th><th>Department</th><th>Timezone</th><th>Status</th></tr></thead><tbody>{employees.data.map(e=><tr key={e.id}><td>{e.employeeCode}</td><td>{e.displayName}</td><td>{e.department}</td><td>{e.timezone}</td><td>{e.active?'Active':'Inactive'}</td></tr>)}</tbody></table></div>:<p>No employees match this filter.</p>}</section>}
  {tab==='Shifts'&&<section className="panel"><div className="panel-heading"><div><p className="eyebrow">Work shifts</p><h2>Shifts</h2></div></div>{shifts.isPending?<p>Loading shifts…</p>:shifts.data?.length?<div className="table-scroll"><table><thead><tr><th>Name</th><th>Timezone</th><th>Start</th><th>End</th><th>Crosses midnight</th><th>Grace</th></tr></thead><tbody>{shifts.data.map(s=><tr key={s.id}><td>{s.name}</td><td>{s.timezone}</td><td>{s.startTime}</td><td>{s.endTime}</td><td>{s.crossesMidnight?'Yes':'No'}</td><td>{s.lateGraceMinutes} min</td></tr>)}</tbody></table></div>:<p>No persisted shifts are configured.</p>}</section>}
  {tab==='Monthly summary'&&<section className="panel"><div className="panel-heading"><div><p className="eyebrow">Monthly attendance</p><h2>{month}</h2></div><label>Month<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label></div>{monthly.isPending?<p>Loading summary…</p>:monthly.data?.rows.length?<div className="table-scroll"><table><thead><tr><th>Employee</th><th>Present</th><th>Absent</th><th>Leave</th><th>Late</th><th>Missing punch</th><th>Approved overtime</th><th>Reviewed</th></tr></thead><tbody>{monthly.data.rows.map(r=><tr key={r.employeeId}><td>{r.employeeCode} — {r.employeeName}</td><td>{r.present}</td><td>{r.absent}</td><td>{r.leave}</td><td>{r.late}</td><td>{r.missingPunch}</td><td>{r.approvedOvertimeMinutes} min</td><td>{r.reviewed?'Ready':'Pending review'}</td></tr>)}</tbody></table></div>:<p>No monthly records match this filter.</p>}</section>}
  {['Exceptions','Leave','Overtime','Imports'].includes(tab)&&<section className="empty-workspace"><span>{tab==='Imports'?<PackageSearch/>:tab==='Leave'?<CalendarCheck/>:<CalendarDays/>}</span><h2>{tab}</h2><p>Persisted {tab.toLowerCase()} records are available through the authenticated attendance API. Review actions require the configured HR, supervisor or payroll roles.</p></section>}
 </>;
}

