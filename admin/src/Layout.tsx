import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './auth';
import { useApi } from './hooks';
import { Avatar, Brand, Drawer, Icon } from './ui';
import { ago } from './format';
import { api, loadMediaKey, onMediaKey } from './api';
import { useMeta } from './erp/common';

type NavItem = [string, string, string, string?]; // path, label, icon, ERP module needed
export const erpNav: { group: string; items: NavItem[] }[] = [
  { group: 'SHOWROOM', items: [['/erp', 'Business dashboard', 'chart', 'reports'], ['/erp/sales', 'Sales & bills', 'receipt', 'sales'], ['/erp/deliveries', 'Deliveries', 'truck', 'delivery'], ['/erp/recovery', 'Recovery (udhari)', 'phone', 'recovery'], ['/erp/complaints', 'Complaints', 'alert', 'complaints']] },
  { group: 'STOCK & PURCHASE', items: [['/erp/purchase', 'Purchase orders', 'cart', 'purchase'], ['/erp/grn', 'Goods received', 'box', 'inventory'], ['/erp/stock', 'Stock', 'box', 'inventory'], ['/erp/returns', 'Returns', 'undo', 'returns'], ['/erp/masters/products', 'Products & parties', 'tag', 'masters']] },
  { group: 'MONEY', items: [['/erp/accounts', 'Accounts', 'wallet', 'accounts'], ['/erp/expenses', 'Expenses', 'receipt']] },
  { group: 'CONTROL', items: [['/erp/approvals', 'Approvals', 'check', 'boss_or_manager'], ['/erp/workflows', 'Workflows', 'flow', 'boss_or_manager'], ['/erp/access', 'Roles & approval rules', 'shield', 'boss_or_manager'], ['/erp/reports', 'Business reports', 'chart', 'reports'], ['/erp/tally', 'Tally sync', 'sync', 'tally'], ['/erp/business', 'Business profile & card', 'tag', 'boss_or_manager']] },
];
/** Modules that can be switched off, and their pages */
export const MODULE_PATHS: Record<string, string> = { sales: '/erp/sales', delivery: '/erp/deliveries', purchase_orders: '/erp/purchase', inventory: '/erp/stock' };

const nav: { group: string; items: NavItem[] }[] = [
  { group: 'WORK', items: [['/', 'Dashboard', 'dashboard'], ['/tasks', 'Tasks', 'tasks'], ['/recurring', 'Recurring tasks', 'repeat'], ['/templates', 'Task rules & templates', 'tasks'], ['/knowledge', 'Knowledge base', 'goal'], ['/goals', 'Goals', 'goal'], ['/marketing', 'Marketing & field sales', 'pin'], ['/campaigns', 'Campaigns', 'megaphone']] },
  { group: 'PEOPLE', items: [['/employees', 'Employees', 'users'], ['/attendance', 'Attendance & timesheets', 'clock'], ['/leave', 'Leave', 'calendar'], ['/location', 'Live location', 'pin'], ['/performance', 'Performance & rewards', 'trophy']] },
  { group: 'INSIGHTS', items: [['/reports', 'Reports', 'chart'], ['/settings', 'Settings', 'settings']] },
];

export default function Layout() {
  const { logout, me } = useAuth();
  const { meta } = useMeta();
  const allowed = (mod?: string) => !mod || (mod === 'tally' ? me?.role === 'owner' : mod === 'boss_or_manager' ? me?.role !== 'employee' : !!meta?.perms?.[mod]);
  // Office staff (employee + showroom role) only get the showroom sections; tasks & attendance are in their app
  // modules the boss switched off (Business profile → Modules) are hidden everywhere
  const off: string[] = meta?.modules_off ?? [];
  const loc = useLocation();
  const switchedOff = (path: string) => Object.entries(MODULE_PATHS).some(([m, p]) => off.includes(m) && (path === p || path.startsWith(p + '/')));
  const groups = [...erpNav, ...(me?.role === 'employee' ? [] : nav)].map((g) => ({ ...g, group: g.group === 'STOCK & PURCHASE' && off.includes('inventory') ? 'PURCHASE & PARTIES' : g.group, items: g.items.filter(([path, , , mod]) => allowed(mod) && !switchedOff(path)) })).filter((g) => g.items.length);
  const [menu, setMenu] = useState(false);
  // key for photo / voice-note links (files only) — loaded before pages render, refreshed every few hours
  const [mediaReady, setMediaReady] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    loadMediaKey().finally(() => setMediaReady(true));
    const off = onMediaKey(() => setTick((x) => x + 1));
    const t = setInterval(() => void loadMediaKey(), 30 * 60e3);
    return () => { off(); clearInterval(t); };
  }, []);
  return (
    <div className="shell">
      <div className="mobile-bar"><b style={{ letterSpacing: '.08em' }}>KESHAV</b><button onClick={() => setMenu(!menu)} aria-label="Menu">{menu ? '×' : '☰'}</button></div>
      <aside className={`side ${menu ? 'open' : ''}`} onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setMenu(false); }}>
        <Brand />
        <nav className="nav">
          {groups.map((g) => (
            <div key={g.group}>
              <div className="nav-group">{g.group}</div>
              {g.items.map(([to, label, icon]) => (
                <NavLink key={to} to={to} end={to === '/' || to === '/erp'}>
                  <Icon name={icon} /> {label}
                  {to === '/erp/approvals' && !!meta?.pending_approvals && <i className="nav-badge">{meta.pending_approvals}</i>}
                </NavLink>
              ))}
            </div>
          ))}
          <div className="nav-group" />
          <a href="#" onClick={(e) => { e.preventDefault(); logout(); }}><Icon name="logout" /> Logout</a>
        </nav>
      </aside>
      <main className="main">{!mediaReady ? null : switchedOff(loc.pathname)
        ? <div className="card" style={{ maxWidth: 560 }}><h3>This section is switched off</h3><p className="muted">The boss has switched this module off (Business profile &amp; card → Modules). Old records are kept; switch it on there to use it again.</p></div>
        : <Outlet />}</main>
    </div>
  );
}

/** Page header with search, primary action, notifications and avatar — matches the design's top bar. */
export function Topbar({ title, action, search, onSearch }: { title: string; action?: ReactNode; search?: string; onSearch?: (q: string) => void }) {
  const { me } = useAuth();
  const [open, setOpen] = useState(false);
  const n = useApi<{ items: any[]; unread: number }>('/notifications');
  return (
    <div className="topbar">
      <h1>{title}</h1>
      {onSearch
        ? <input className="search" placeholder="Search tasks, people…" value={search ?? ''} onChange={(e) => onSearch(e.target.value)} />
        : <GlobalSearch />}
      {action}
      <div className="bell" onClick={() => setOpen(true)}>
        <Icon name="bell" />
        {!!n.data?.unread && <i>{n.data.unread}</i>}
      </div>
      <Avatar initials={me?.initials} />
      {open && (
        <Drawer title="Notifications" onClose={() => { setOpen(false); api('/notifications/read', { body: {} }).then(n.reload); }}>
          {n.data?.items.length ? n.data.items.map((x) => (
            <div key={x.id} className="list-item between">
              <div><div style={{ fontWeight: x.read_at ? 400 : 600 }}>{x.title}</div><div className="muted">{x.body}</div></div>
              <span className="muted">{ago(x.created_at)}</span>
            </div>
          )) : <div className="empty">You're all caught up</div>}
        </Drawer>
      )}
    </div>
  );
}

/** Search box on pages without their own search: shows matching people and tasks as you type. */
function GlobalSearch() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const people = useApi<any[]>('/employees');
  const s = q.trim().toLowerCase();
  const hits = s ? (people.data ?? []).filter((p) => `${p.name} ${p.designation ?? ''} ${p.department_name ?? ''}`.toLowerCase().includes(s)).slice(0, 6) : [];
  const goTasks = () => { if (s) { setOpen(false); nav(`/tasks?q=${encodeURIComponent(q.trim())}`); } };
  return (
    <div style={{ position: 'relative' }}>
      <input className="search" placeholder="Search tasks, people…" value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === 'Enter') goTasks(); if (e.key === 'Escape') setOpen(false); }} />
      {open && s && (
        <div className="pop-list" style={{ minWidth: 280 }}>
          <div className="pop-item" onMouseDown={goTasks}>🔎 Tasks with “{q.trim()}”</div>
          {hits.map((p) => (
            <div key={p.id} className="pop-item" onMouseDown={() => { setOpen(false); nav(`/employees?open=${p.id}`); }}>
              <span>👤 {p.name}</span><span className="muted">{[p.designation, p.department_name].filter(Boolean).join(' · ')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
