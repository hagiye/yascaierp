import { useState } from 'react';
import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query';
import { Link,useSearchParams } from 'react-router-dom';
import { notificationDepartmentSchema,type NotificationQuery,type Session } from '@yascai/shared';
import { getNotifications,getNotificationSource,changeNotification,getNotificationPreferences,saveNotificationPreferences } from './notifications-api';
const when=(v:string)=>new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Nairobi',dateStyle:'medium',timeStyle:'short'}).format(new Date(v));
export function NotificationsPage({session}:{session:Session}){
 const [filters,setQuery]=useState<NotificationQuery>({search:'',status:'ALL',page:1});
 const [params,setParams]=useSearchParams();
 const sourceId=params.get('sourceId')??undefined;
 const query:NotificationQuery={...filters,sourceId,page:filters.sourceId===sourceId?filters.page:1};
 const client=useQueryClient();
 const data=useQuery({queryKey:['notifications',session.user.id,query],queryFn:()=>getNotifications(query),refetchInterval:30000});
 const prefs=useQuery({queryKey:['notification-preferences',session.user.id],queryFn:getNotificationPreferences});
 const change=useMutation({mutationFn:({id,action}:{id:string;action:'read'|'acknowledge'})=>changeNotification(id,action,session.csrfToken),onSuccess:async()=>{await Promise.all([client.invalidateQueries({queryKey:['notifications']}),client.invalidateQueries({queryKey:['order-notifications']})]);}});
 const preference=useMutation({mutationFn:(departments:string[])=>saveNotificationPreferences(departments,session.csrfToken),onSuccess:()=>client.invalidateQueries({queryKey:['notification-preferences']})});
 const filter=(patch:Partial<NotificationQuery>)=>setQuery({...query,...patch,page:1});
 return <><div className="page-heading"><div><p className="eyebrow">Workflow notifications</p><h1>Notification center</h1><p>Business events, acknowledgement deadlines and escalation history. Times shown in Nairobi.</p></div><span role="status">{data.data?.unreadCount??0} unread</span></div>
 {query.sourceId&&<p>Showing the linked planning evidence. <button onClick={()=>setParams({})}>Show all sources</button></p>}
 <section className="filter-bar" aria-label="Notification filters">
 <label>Search notifications<input value={query.search} maxLength={200} onChange={e=>filter({search:e.target.value})}/></label>
 <label>Status<select value={query.status} onChange={e=>filter({status:e.target.value as NotificationQuery['status']})}>{['ALL','UNREAD','UNACKNOWLEDGED','ESCALATED'].map(s=><option key={s}>{s}</option>)}</select></label>
 <label>Priority<select value={query.priority??''} onChange={e=>filter({priority:e.target.value as NotificationQuery['priority']||undefined})}><option value="">All priorities</option>{['NORMAL','HIGH','CRITICAL'].map(s=><option key={s}>{s}</option>)}</select></label>
 <label>Department<select value={query.department??''} onChange={e=>filter({department:e.target.value as NotificationQuery['department']||undefined})}><option value="">All departments</option>{notificationDepartmentSchema.options.map(s=><option key={s}>{s}</option>)}</select></label></section>
 {data.isPending?<p role="status">Loading notifications…</p>:data.isError?<p role="alert">Unable to load notifications. <button onClick={()=>void data.refetch()}>Retry</button></p>:<section className="panel" aria-label="Notification results">
 <p>{data.data.total} matching notifications</p>
 {data.data.items.length===0?<p>No notifications match this view.</p>:<ul className="notification-items">{data.data.items.map(n=><li key={n.id}><article><h2><Link to={n.link}>{n.title}</Link></h2><p><span className={'tag '+(n.priority==='CRITICAL'?'danger':n.priority==='HIGH'?'warn':'')}>{n.priority}</span> {n.department} · {when(n.createdAt)}</p><p>{n.message}</p>{n.link.startsWith('/notifications?')&&<NotificationSource id={n.id} userId={session.user.id}/>} {n.acknowledgementDueAt&&<p>Acknowledge by {when(n.acknowledgementDueAt)}</p>}{n.escalatedAt&&<p className="warning">Escalated {when(n.escalatedAt)}</p>}<div className="catalog-actions">{n.readAt?<span>Read</span>:<button disabled={change.isPending} onClick={()=>change.mutate({id:n.id,action:'read'})}>Mark read</button>}{n.acknowledgedAt?<span>Acknowledged {when(n.acknowledgedAt)}</span>:<button disabled={change.isPending} onClick={()=>change.mutate({id:n.id,action:'acknowledge'})}>Acknowledge</button>}</div><details><summary>Activity history</summary>{n.activity.length?n.activity.map(a=><p key={a.action}>{a.action} · {when(a.createdAt)}</p>):<p>No acknowledgement activity yet.</p>}</details></article></li>)}</ul>}
 <div className="catalog-actions"><button disabled={query.page===1} onClick={()=>setQuery({...query,page:query.page-1})}>Previous</button><span>Page {query.page}</span><button disabled={!data.data.hasMore} onClick={()=>setQuery({...query,page:query.page+1})}>Next</button></div></section>}
 {change.error&&<p role="alert">{change.error.message}</p>}
 <details className="panel"><summary>Notification preferences</summary><p>Mute normal-priority notices by department. Approval requests, high-priority alerts and critical events remain enabled.</p>{prefs.isPending?<p>Loading preferences…</p>:prefs.isError?<p role="alert">Unable to load preferences.</p>:notificationDepartmentSchema.options.map(d=><label className="notification-preference" key={d}><input type="checkbox" checked={prefs.data.mutedDepartments.includes(d)} disabled={preference.isPending} onChange={e=>preference.mutate(e.target.checked?[...prefs.data.mutedDepartments,d]:prefs.data.mutedDepartments.filter(v=>v!==d))}/>Mute normal {d} notices</label>)}{preference.error&&<p role="alert">{preference.error.message}</p>}</details>
 </>;
}

function NotificationSource({id,userId}:{id:string;userId:string}){
 const [open,setOpen]=useState(false);
 const source=useQuery({queryKey:['notification-source',userId,id],queryFn:()=>getNotificationSource(id),enabled:open});
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>View source snapshot</summary>{source.isPending?<p>Loading source snapshot...</p>:source.isError?<p role="alert">Unable to load authorized source evidence. <button onClick={()=>void source.refetch()}>Retry</button></p>:<dl>{source.data.fields.map(f=><div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>}</details>;
}
