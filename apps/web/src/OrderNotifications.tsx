import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import type { Session } from '@yascai/shared';
import { getOrderNotifications, readOrderNotification } from './orders-api';

export function OrderNotificationsPanel({ session, onClose }: { session: Session; onClose?: () => void }) {
 const client = useQueryClient();
 const query = useQuery({ queryKey: ['order-notifications', session.user.id], queryFn: getOrderNotifications, refetchInterval: 30000, retry: false });
 const read = useMutation({ mutationFn: (id: string) => readOrderNotification(id, session.csrfToken), onSuccess: () => client.invalidateQueries({ queryKey: ['order-notifications'] }) });
 const [filter, setFilter] = useState<'all' | 'unread'>('all');
 const [search, setSearch] = useState('');
 const items = query.data?.items.filter(n =>
  (filter === 'all' || !n.readAt) &&
  `${n.title} ${n.message}`.toLowerCase().includes(search.toLowerCase())
 ) ?? [];

 return <section className="popover order-popover notification-center" aria-label="Workflow notifications">
  <div className="notification-center-head">
   <div><p className="eyebrow">Notification center</p><h2>Workflow notifications</h2></div>
   {onClose && <button className="icon-button notification-close" aria-label="Close notifications" onClick={onClose}><X size={17}/></button>}
  </div>
  <Link to="/notifications" onClick={onClose}>Open notification center</Link>
  {query.isPending ? <p role="status">Loading notifications...</p> :
   query.isError ? <p role="alert">Unable to load notifications. <button onClick={() => void query.refetch()}>Retry</button></p> : <>
    <div className="notification-tools">
     <span role="status" className="notification-unread">{query.data.unreadCount} unread</span>
     <div className="notification-filter" aria-label="Notification status">
      <button className={filter === 'all' ? 'active' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
      <button className={filter === 'unread' ? 'active' : ''} aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>Unread</button>
     </div>
    </div>
    <label className="notification-search"><Search size={16}/><span className="sr-only">Search notifications</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search notifications"/></label>
    {items.length ? <ul>{items.map(n => <li className={n.readAt ? '' : 'unread'} key={n.id}>
     <div className="notification-row-head">
      <Link to={n.link} onClick={onClose}>{n.title}</Link>
      {n.readAt ? <span className="notification-read">Read</span> : <button disabled={read.isPending} onClick={() => read.mutate(n.id)} aria-label={'Mark ' + n.title + ' read'}>Mark read</button>}
     </div>
     <p>{n.message}</p>
     <small>{new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(n.createdAt))}</small>
    </li>)}</ul> : <div className="notification-empty"><p>No notifications match this view.</p></div>}
    {query.data.hasMore && <p className="notification-limit">Showing the latest 20 notifications.</p>}
   </>}
  {read.error && <p role="alert">{read.error.message}</p>}
 </section>;
}
