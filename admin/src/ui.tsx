import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { overdueLabel } from './format';

const paths: Record<string, string> = {
  dashboard: 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
  tasks: 'M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V5a2 2 0 012-2h9',
  repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 01-3 3H3',
  goal: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 18a6 6 0 100-12 6 6 0 000 12zM12 14a2 2 0 100-4 2 2 0 000 4z',
  megaphone: 'M3 11v2a1 1 0 001 1h3l5 4V6L7 10H4a1 1 0 00-1 1zM16 8a5 5 0 010 8M19 5a9 9 0 010 14',
  users: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75',
  clock: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2',
  calendar: 'M3 6a2 2 0 012-2h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2zM16 2v4M8 2v4M3 10h18',
  pin: 'M12 22s-7-6.2-7-12a7 7 0 1114 0c0 5.8-7 12-7 12zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3',
  chart: 'M3 3v18h18M7 15l4-4 3 3 6-6',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-2.9 1.2V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-2.9-1.2l-.1.1a2 2 0 11-2.8-2.8l.1-.1A1.7 1.7 0 003 15H3a2 2 0 110-4h.1a1.7 1.7 0 001.2-2.9l-.1-.1a2 2 0 112.8-2.8l.1.1A1.7 1.7 0 009 4.6V3a2 2 0 114 0v.1a1.7 1.7 0 002.9 1.2l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 001.2 2.9H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  bell: 'M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0',
  plus: 'M12 5v14M5 12h14',
  check: 'M20 6L9 17l-5-5',
  mic: 'M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3zM19 10v2a7 7 0 01-14 0v-2M12 19v4',
  clip: 'M21.4 11l-9.2 9.2a6 6 0 01-8.5-8.5l9.2-9.2a4 4 0 015.7 5.7l-9.2 9.2a2 2 0 01-2.8-2.8l8.5-8.5',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  logout: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
  download: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3',
  whatsapp: 'M3 21l1.7-5A9 9 0 1112 21a9 9 0 01-4.3-1.1z',
  box: 'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  cart: 'M3 3h2l2.4 12.4a2 2 0 002 1.6h8.8a2 2 0 002-1.6L22 7H6M10 21a1 1 0 100-2 1 1 0 000 2zM18 21a1 1 0 100-2 1 1 0 000 2z',
  receipt: 'M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2zM9 7h6M9 11h6M9 15h4',
  truck: 'M1 4h14v12H1zM15 9h4l3 3v4h-7M5.5 21a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM18.5 21a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  wallet: 'M3 7a2 2 0 012-2h14v4M3 7v11a2 2 0 002 2h16V9H5a2 2 0 01-2-2zM17 14h.01',
  flow: 'M5 3h5v5H5zM14 16h5v5h-5zM7.5 8v4a2 2 0 002 2h7v2',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
  alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z',
  phone: 'M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.4 1.8.7 2.7a2 2 0 01-.5 2.1L8 9.8a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.7.7a2 2 0 011.7 2z',
  sync: 'M21 12a9 9 0 01-15.5 6.3L3 16M3 12a9 9 0 0115.5-6.3L21 8M21 3v5h-5M3 21v-5h5',
  tag: 'M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L2 12V2h10l8.6 8.6a2 2 0 010 2.8zM7 7h.01',
  print: 'M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6z',
};

export function Icon({ name, size = 16 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name] ?? ''} />
    </svg>
  );
}

import lotus from './lotus.svg';

export const Logo = ({ size = 40 }: { size?: number }) => <img src={lotus} alt="Keshav" width={size} height={size * 0.62} style={{ display: 'block' }} />;

/** Keshav Home Solution wordmark: lotus over KESHAV, HOME SOLUTION and the trade line, as on the brand board. */
export function Brand({ big, light = true }: { big?: boolean; light?: boolean }) {
  return (
    <div className={`brand${big ? ' big' : ''}${light ? '' : ' dark'}`}>
      <Logo size={big ? 74 : 40} />
      <b>KESHAV</b>
      <em>HOME SOLUTION</em>
      <small>CONSTRUCTION SOLUTION · HARDWARE · PAINT · ELECTRICAL</small>
    </div>
  );
}

const palette = ['#A8722C', '#6B3A1C', '#B5562F', '#7A6A2E', '#2F6B5E', '#8C5A22', '#5A3820', '#9C4A3A'];
export const initialsOf = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

export function Avatar({ name, initials, lg }: { name?: string; initials?: string; lg?: boolean }) {
  const i = initials || initialsOf(name);
  const c = palette[(i.charCodeAt(0) + (i.charCodeAt(1) || 0)) % palette.length];
  return <span className={`av${lg ? ' lg' : ''}`} style={{ background: c }}>{i}</span>;
}

export function Person({ name, sub, initials }: { name: string; sub?: ReactNode; initials?: string }) {
  return (
    <div className="person">
      <Avatar name={name} initials={initials} />
      <div>
        <div>{name}</div>
        {sub && <small>{sub}</small>}
      </div>
    </div>
  );
}

const statusText: Record<string, string> = {
  not_started: 'Not started', in_progress: 'In progress', done: 'Done', cancelled: 'Cancelled', overdue: 'Overdue',
  present: 'Present', late: 'Late', field: 'Field', leave: 'Leave', absent: 'Absent', not_punched: 'Not punched',
  pending: 'Pending', approved: 'Approved', rejected: 'Rejected', on_track: 'On track', at_risk: 'At risk', behind: 'Behind',
  inside: 'Inside', travelling: 'Travelling', visit: 'Visit',
};

export function Badge({ s, children }: { s: string; children?: ReactNode }) {
  return <span className={`badge ${s}`}>{children ?? statusText[s] ?? s}</span>;
}

export function TaskStatus({ t }: { t: { display_status: string; overdue_minutes: number } }) {
  return t.display_status === 'overdue' ? <Badge s="overdue">Overdue {overdueLabel(t.overdue_minutes)}</Badge> : <Badge s={t.display_status} />;
}

export const Pri = ({ p }: { p: string }) => <span className={`pri ${p}`}>{p === 'urgent' ? '⚡ ' : ''}{p[0].toUpperCase() + p.slice(1)}</span>;

export function Drawer({ title, onClose, children, modal, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; modal?: boolean; wide?: boolean }) {
  // once something is typed, a stray tap outside (touch screens!) must not throw the work away
  const dirty = useRef(false);
  const tryClose = (byClickOutside: boolean) => {
    if (dirty.current && byClickOutside) return; // ignore taps outside a form that has been filled in
    if (dirty.current && !window.confirm('Close this? What you typed here will be lost (new tasks are kept as a draft).')) return;
    onClose();
  };
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && tryClose(true)}>
      <div className={modal ? 'modal-c' : `drawer${wide ? ' wide' : ''}`} onInput={() => { dirty.current = true; }} onChange={() => { dirty.current = true; }}>
        <h2>
          {title}
          <button className="x" onClick={() => tryClose(false)} aria-label="Close">×</button>
        </h2>
        {children}
      </div>
    </div>
  );
}

export const Loading = () => <div className="empty">Loading…</div>;
/**
 * Error banner. For "Missing fields: a, b" it also finds those fields (Field name="a"),
 * marks them red, puts the cursor in the first one and shows their labels instead of code names.
 */
export function ErrorBox({ msg }: { msg: string | null }) {
  const [nice, setNice] = useState<string | null>(msg);
  useEffect(() => {
    setNice(msg);
    const m = msg?.match(/Missing fields?:\s*(.+)$/i);
    if (!m) return;
    const names = m[1].split(/[,\s]+/).filter(Boolean);
    const found = names.map((n) => document.querySelector<HTMLElement>(`[data-field="${n}"]`)).filter(Boolean) as HTMLElement[];
    if (!found.length) return;
    found.forEach((el) => {
      el.classList.add('invalid');
      const clear = () => { el.classList.remove('invalid'); el.removeEventListener('input', clear); el.removeEventListener('change', clear); };
      el.addEventListener('input', clear); el.addEventListener('change', clear);
    });
    const labels = found.map((el) => el.querySelector(':scope > span')?.textContent?.trim()).filter(Boolean);
    if (labels.length) setNice(`Please fill: ${labels.join(', ')}`);
    const first = found[0].querySelector<HTMLElement>('input, select, textarea');
    found[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => first?.focus(), 250);
  }, [msg]);
  return nice ? <div className="error">{nice}</div> : null;
}
export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;

export function Bar({ pct }: { pct: number }) {
  return <div className="bar"><i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>;
}

const EYE = 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z';
const EYE_OFF = 'M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.8 0 3.4-.5 4.8-1.3M9.9 9.9a3 3 0 0 0 4.2 4.2';

export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-wrap">
      <input {...props} type={show ? 'text' : 'password'} />
      <button type="button" className="pw-eye" aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}
        onClick={(e) => { e.preventDefault(); setShow((v) => !v); }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={show ? EYE_OFF : EYE} /></svg>
      </button>
    </div>
  );
}

export function Field({ label, children, name }: { label: string; children: ReactNode; name?: string }) {
  return <label className="field" data-field={name}><span>{label}</span>{children}</label>;
}
