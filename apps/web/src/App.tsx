import { Accounting } from './Accounting';
import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation, Link, Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { navigationModules, type Session } from '@yascai/shared';
import { LoginPage, MyWork } from './Auth';
import { Catalog } from './Catalog';
import { Orders } from './Orders';
import { Materials } from './Materials';
import { Procurement,FinanceApprovals } from './Procurement';
import { IncomingQC } from './IncomingQC';
import { Manufacturing } from './Manufacturing';
import { Quality } from './Quality';
import { Release } from './Release';
import { PreDelivery } from './PreDelivery';
import { Shipping } from './Shipping';
import { Forecasting } from './Forecasting';
import { NotificationsPage } from './Notifications';
import { OrderNotificationsPanel } from './OrderNotifications';
import { getOrderNotifications } from './orders-api';
import { getDashboardSummary,getDashboardTrends } from './dashboard-api';
import { PlanningPage, ReportsPage, AttendancePage } from './EnterpriseUI';
import { Activity, Bell, Menu, X, FlaskConical, LayoutDashboard, ClipboardList, TrendingUp, CalendarDays, Boxes, ShoppingCart, Wallet, Factory, ShieldCheck, BadgeCheck, Warehouse, Truck, ChartNoAxesCombined, Clock, UserRound, type LucideIcon } from 'lucide-react';
import { CustomerCare } from './CustomerCare';
import { QualityManagement } from './QualityManagement';
import { getHealth, getReadiness, getSession, logout } from './api';
import { Maintenance } from './Maintenance';
import { SalesHr } from './SalesHr';
const modules: {name:string;path:string;icon:LucideIcon;phase:string}[] = [
 {name:'Dashboard',path:'/',icon:LayoutDashboard,phase:'16'},
 {name:'Products & Specifications',path:'/products',icon:Boxes,phase:'04'},
 {name:'Orders',path:'/orders',icon:ClipboardList,phase:'05'},
 {name:'Forecasting',path:'/forecasting',icon:TrendingUp,phase:'13'},
 {name:'Planning',path:'/planning',icon:CalendarDays,phase:'14-15'},
 {name:'Materials',path:'/materials',icon:Boxes,phase:'06'},
 {name:'Procurement',path:'/procurement',icon:ShoppingCart,phase:'07'},
 {name:'Finance Approvals',path:'/finance',icon:Wallet,phase:'07'},
 {name:'Manufacturing',path:'/manufacturing',icon:Factory,phase:'08'},
 {name:'Incoming QC',path:'/incoming-qc',icon:ShieldCheck,phase:'07'},
 {name:'QC',path:'/qc',icon:ShieldCheck,phase:'09'},
 {name:'QA Release',path:'/qa-release',icon:BadgeCheck,phase:'10'},
 {name:'Pre-Delivery',path:'/pre-delivery',icon:Warehouse,phase:'11'},
 {name:'Shipping',path:'/shipping',icon:Truck,phase:'12'},
 {name:'Reports',path:'/reports',icon:ChartNoAxesCombined,phase:'18'},
 {name:'Accounting',path:'/accounting',icon:Wallet,phase:'Accounting'},
 {name:'Attendance',path:'/attendance',icon:Clock,phase:'19'},
 {name:'Customer Care',path:'/customer-care',icon:ShieldCheck,phase:'16'},
 {name:'Quality Management',path:'/quality-management',icon:ShieldCheck,phase:'QMS'},
 {name:'Equipment Maintenance',path:'/maintenance',icon:Factory,phase:'Follow-up'},
 {name:'Sales & Payroll',path:'/sales-hr',icon:Wallet,phase:'Follow-up'},
];
function SystemHealth() {
 const health=useQuery({queryKey:['health'],queryFn:getHealth,refetchInterval:30000});
 const ready=useQuery({queryKey:['readiness'],queryFn:getReadiness,refetchInterval:30000});
 return <section className="panel" aria-labelledby="health-heading"><div className="panel-heading"><Activity size={20}/><h2 id="health-heading">Local system connection</h2></div><p className="muted">Live checks from the NestJS API. Refreshes every 30 seconds.</p><div className="health-grid"><div><span>API service</span><strong role="status">{health.isPending?'Checking...':health.isError?'Unavailable':'Connected'}</strong></div><div><span>PostgreSQL readiness</span><strong role="status">{ready.isPending?'Checking...':ready.isError?'Unavailable':ready.data.database==='up'?'Ready':'Unavailable'}</strong></div></div>{(health.isError || ready.isError) && <p className="warning">Check that the API and local PostgreSQL service are running.</p>}<button className="secondary" onClick={()=>{void health.refetch();void ready.refetch();}}>Refresh connection</button></section>;
}
function Placeholder({name,phase,session}:{name:string;phase:string;session:Session}) {
 const summary=useQuery({queryKey:['dashboard-summary'],queryFn:()=>getDashboardSummary(),enabled:name==='Dashboard'});
 const trends=useQuery({queryKey:['dashboard-trends'],queryFn:()=>getDashboardTrends(),enabled:name==='Dashboard'});
 return <>
  <div className="page-heading">
   <div><p className="eyebrow">YASCAI & Family PLC / SmartERP</p><h1>{name==='Dashboard'?'CEO Command Center':name}</h1><p className="muted">{name==='Dashboard'?'Executive view of orders, operations, quality and delivery readiness.':'An integrated workspace from customer order to shipment.'}</p></div>
   <div className="heading-actions"><span className="tag">{name==='Dashboard'?'DEMO/UNAPPROVED':'Prompt '+phase}</span>{name==='Dashboard' && <button className="primary compact" type="button">Monthly report</button>}</div>
  </div>
  {name==='Dashboard' ? <>
   <div className="demo-banner">{summary.isPending||trends.isPending?'Loading persisted executive KPIs…':summary.isError||trends.isError?'Dashboard aggregate unavailable; no demo KPI was substituted.':'Executive KPI figures come from persisted ERP records and respect module permissions.'}</div>
   <section className="stat-grid" aria-label="Executive KPI summary">
    <Link className="stat-card" to="/orders"><span>Open customer orders</span><strong>{summary.data?.openOrders??'—'}</strong><small>Persisted confirmed orders</small></Link>
    <Link className="stat-card green" to="/materials"><span>Material shortages</span><strong>{summary.data?.rawMaterialShortages??'—'}</strong><small>Quarantined lots / import risks</small></Link>
    <Link className="stat-card gold" to="/qc"><span>QC pending / failed</span><strong>{summary.data?`${summary.data.qcPendingFailed.pending} / ${summary.data.qcPendingFailed.failed}`:'—'}</strong><small>Hold gates in focus</small></Link>
    <Link className="stat-card red" to="/qa-release"><span>Ready for QA release</span><strong>{summary.data?.qaReleaseQueue??'—'}</strong><small>Only independent QA can approve</small></Link>
   </section>
   <div className="dashboard-columns">
    <section className="panel chart-panel" aria-labelledby="demand-heading">
     <div className="panel-heading"><div><p className="eyebrow">Confirmed & forecast demand</p><h2 id="demand-heading">Demand trend</h2></div><span className="tag subtle">DEMO / 6 months</span></div>
     <div className="bar-chart" role="img" aria-label="Persisted confirmed and forecast demand chart">
      {(trends.data?.weeklyDemand??[]).slice(0,6).map(row=><Link className="bar-column" key={row.period} to={`/orders?from=${row.period}`} aria-label={`Confirmed ${row.confirmed}, forecast ${row.forecast}`}><div className="bar-track"><i style={{height:Math.min(100,Number(row.confirmed)||10)+'%'}}/><b>{row.confirmed}</b></div><span>{new Date(row.period).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span></Link>)}
     </div>
     <div className="chart-legend"><span><i className="confirmed"/>Confirmed demand</span><span><i className="forecast"/>Forecast</span></div>
    </section>
    <section className="panel attention-panel" aria-labelledby="attention-heading">
     <div className="panel-heading"><div><p className="eyebrow">Management queue</p><h2 id="attention-heading">Needs attention</h2></div><span className="notification-count" aria-label="5 demo alerts">5</span></div>
     <Link className="attention-item" to="/finance"><span className="attention-icon gold-dot">₣</span><span><strong>Finance approvals</strong><small>2 purchase requests awaiting decision</small></span><b>›</b></Link>
     <Link className="attention-item" to="/qc"><span className="attention-icon red-dot">QC</span><span><strong>QC hold</strong><small>Batch requires documented disposition</small></span><b>›</b></Link>
     <Link className="attention-item" to="/materials"><span className="attention-icon blue-dot">M</span><span><strong>Import lead risk</strong><small>Casein powder projected short</small></span><b>›</b></Link>
    </section>
   </div>
   <SystemHealth/>
   <section className="panel workflow-panel">
    <div className="panel-heading"><div><p className="eyebrow">Live connected modules</p><h2>Order-to-shipment workflow</h2></div><span className="tag subtle">Traceable execution</span></div>
    <div className="workflow">{['Orders','Materials','Manufacturing','QC','QA Release','Shipping'].filter(name=>navigationModules.some(m=>m.name===name && session.user.permissions.includes(m.permission))).map(name=>{const m=modules.find(m=>m.name===name)!;return <Link key={name} to={m.path}><m.icon size={22}/><span>{name}</span><small>{'Open '+name}</small></Link>;})}</div>
    <p className="muted footnote">Live production requires approved specifications, independent QC and authorized QA release.</p>
   </section>
  </> : <section className="placeholder panel"><span className="placeholder-icon"><Factory size={30}/></span><div><p className="eyebrow">Module status</p><h2>This module is planned for Prompt {phase}</h2><p>Business records and actions for this milestone will be available in the requested implementation phase.</p></div></section>}
 </>;
}
function Shell({session,onLogout,logoutPending,logoutError}:{session:Session;onLogout:()=>void;logoutPending:boolean;logoutError:string|undefined}) {
 const alerts=useQuery({queryKey:['order-notifications',session.user.id],queryFn:getOrderNotifications,enabled:session.user.permissions.some(p=>['orders.read','materials.read','procurement.read','incoming.read'].includes(p)),refetchInterval:30000,retry:false});
 const permitted=modules.filter(m=>navigationModules.some(n=>n.path===m.path && session.user.permissions.includes(n.permission)));
 const [open,setOpen]=useState(false); const [notifications,setNotifications]=useState(false); const [user,setUser]=useState(false);
 const location=useLocation(); const current=location.pathname==='/my-work'?{name:'My Work'}:modules.find(m=>m.path===location.pathname || (m.path!=='/' && location.pathname.startsWith(m.path+'/')));
 const groups=[
  ['Executive',[modules[0],modules[14]]],
  ['Commercial',[modules[1],modules[2],modules[3]]],
  ['Supply chain',[modules[4],modules[5],modules[6],modules[7],modules[15]]],
   ['Manufacturing & quality',[modules[8],modules[9],modules[10],modules[11],modules[12],modules[13],modules[18],modules[19]]],
  ['People',[modules[16]]],
  ['Customer action',[modules[17]]],
  ['Sales & HR',[modules[20]]],
 ];
 return <div className="shell"><a className="skip" href="#main">Skip to content</a>{open && <button className="backdrop" aria-label="Close navigation" onClick={()=>setOpen(false)}/>}<aside id="sidebar" className={open?'sidebar open':'sidebar'}><div className="brand"><FlaskConical size={38}/><div><strong>YASCAI</strong><small>SMART ERP / MANUFACTURING</small></div><button className="close-nav icon-button" aria-label="Close navigation" onClick={()=>setOpen(false)}><X/></button></div><nav aria-label="Main navigation"><NavLink className="nav-work" to="/my-work" onClick={()=>setOpen(false)}><ClipboardList size={19}/><span>My Work</span></NavLink><NavLink className="nav-work" to="/notifications" onClick={()=>setOpen(false)}><Bell size={19}/><span>Notifications</span></NavLink>{groups.map(([label,items])=>{const visible=(items as typeof modules).filter(m=>permitted.includes(m));if(!visible.length)return null;return <div className="nav-group" key={String(label)}><p className="nav-label">{String(label)}</p>{visible.map(m=><NavLink key={m.path} to={m.path} end onClick={()=>setOpen(false)}><m.icon size={19}/><span>{m.name}</span></NavLink>)}</div>;})}</nav><footer><strong>YASCAI SmartERP</strong><span>Proposed MVP / Local development only</span></footer></aside><div className="main"><header><div className="header-left"><button className="mobile-toggle icon-button" aria-label="Open navigation" aria-expanded={open} aria-controls="sidebar" onClick={()=>setOpen(!open)}><Menu/></button><nav aria-label="Breadcrumb" className="breadcrumb"><Link to="/">Workspace</Link><span>/</span><span aria-current="page">{location.pathname==='/'?'CEO Command Center':location.pathname.startsWith('/notifications')?'Notifications':current?.name??'Page not found'}</span></nav></div><div className="top-actions"><span className="local-label">Development workspace</span><div className="popover-wrap"><button className="icon-button" aria-label="Notifications" aria-expanded={notifications} onClick={()=>{setNotifications(!notifications);setUser(false);}}><Bell size={21}/>{alerts.data && alerts.data.unreadCount>0 && <span className="notification-badge">{alerts.data.unreadCount}</span>}</button>{notifications && <OrderNotificationsPanel session={session} onClose={()=>setNotifications(false)}/>}</div><div className="popover-wrap"><button className="user-button" aria-label="User menu" aria-expanded={user} onClick={()=>{setUser(!user);setNotifications(false);}}><UserRound size={19}/><span>{session.user.displayName}</span></button>{user && <section className="popover" aria-label="User options"><h2>Account</h2><p>{session.user.email}</p><p>{session.user.roles.join(", ")}</p>{session.user.developmentOnly && <p className="warning">DEMO/UNAPPROVED / Development only</p>}{logoutError && <p role="alert">{logoutError}</p>}<button disabled={logoutPending} onClick={onLogout}>{logoutPending?"Signing out...":"Sign out"}</button><button onClick={()=>setUser(false)}>Close</button></section>}</div></div></header><main id="main" tabIndex={-1}>   <Routes><Route path="/my-work" element={<MyWork session={session}/>}/><Route path="/login" element={<Navigate to="/my-work" replace/>}/><Route path="/notifications" element={<NotificationsPage session={session}/>}/>{modules.map(m=><Route key={m.path} path={m.path==='/shipping'?'/shipping/*':m.path==='/pre-delivery'?'/pre-delivery/*':m.path==='/qa-release'?'/qa-release/*':m.path==='/qc'?'/qc/*':m.path==='/manufacturing'?'/manufacturing/*':m.path==='/procurement'?'/procurement/*':m.path==='/incoming-qc'?'/incoming-qc/*':m.path==='/materials'?'/materials/*':m.path==='/orders'?'/orders/*':m.path==='/products'?'/products/*':m.path} element={permitted.includes(m)?m.path==='/accounting'?<Accounting session={session}/>:m.path==='/forecasting'?<Forecasting session={session}/>: m.path==='/planning'?<PlanningPage session={session}/>: m.path==='/reports'?<ReportsPage session={session}/>:m.path==='/attendance'?<AttendancePage/>:m.path==='/quality-management'?<QualityManagement session={session}/>:m.path==='/maintenance'?<Maintenance session={session}/>:m.path==='/sales-hr'?<SalesHr session={session}/>:m.path==='/customer-care'?<CustomerCare session={session}/>:m.path==='/shipping'?<Shipping session={session}/>:m.path==='/pre-delivery'?<PreDelivery session={session}/>:m.path==='/qa-release'?<Release session={session}/>:m.path==='/qc'?<Quality session={session}/>:m.path==='/manufacturing'?<Manufacturing session={session}/>:m.path==='/procurement'?<Procurement session={session}/>:m.path==='/finance'?<FinanceApprovals session={session}/>:m.path==='/incoming-qc'?<IncomingQC session={session}/>:m.path==='/materials'?<Materials session={session}/>:m.path==='/products'?<Catalog session={session}/>:m.path==='/orders'?<Orders session={session}/>:<Placeholder name={m.name} phase={m.phase} session={session}/>:<section className="panel"><h1>Access denied</h1><p>Your roles do not grant access to this module.</p><Link to="/my-work">My Work</Link></section>}/>)} <Route path="*" element={<section className="panel"><h1>Page not found</h1><Link to="/">Return to Dashboard</Link></section>}/></Routes></main><div className="page-footer">Proposed MVP / Local development only</div></div></div>;
}

export function App() {
 const client=useQueryClient();const location=useLocation();
 const query=useQuery({queryKey:['session'],queryFn:getSession,retry:false,refetchInterval:60000,refetchOnWindowFocus:true,staleTime:0});
 const signOut=useMutation({mutationFn:()=>logout(query.data!.csrfToken),onSuccess:async()=>{await client.cancelQueries();client.removeQueries({predicate:q=>q.queryKey[0]!=='session'});client.getMutationCache().clear();client.setQueryData(['session'],null);}});
 useEffect(()=>{if(query.data===null)client.removeQueries({predicate:q=>q.queryKey[0]!=='session'});},[query.data,client]);
 if(query.isPending)return <main className="login-page"><p role="status">Checking session...</p></main>;
 if(query.isError)return <main className="login-page"><section className="panel"><h1>Unable to connect</h1><p role="alert">Session status could not be checked.</p><button onClick={()=>void query.refetch()}>Retry</button></section></main>;
 if(!query.data){if(location.pathname!=='/login')return <Navigate to="/login" replace/>;return <LoginPage onLogin={async session=>{await client.cancelQueries();client.removeQueries({predicate:q=>q.queryKey[0]!=='session'});client.getMutationCache().clear();client.setQueryData(['session'],session);}}/>;}
 return <Shell key={query.data.user.id} session={query.data} onLogout={()=>signOut.mutate()} logoutPending={signOut.isPending} logoutError={signOut.error?.message}/>;
}

