import { dmy } from '../format';
import { DateInput } from '../dateinput';
import { Select } from '../erp/common';
import { useState } from 'react';
import { api } from '../api';
import { Topbar } from '../Layout';
import { useApi } from '../hooks';
import { useAuth } from '../auth';
import { inr } from '../format';
import { Badge, Bar, Drawer, Empty, ErrorBox, Field, Icon, Loading } from '../ui';

export const PURPOSES: [string, string, string][] = [
  ['improve', '🛠 Improve', 'Make an existing thing better — cleaner shop, fewer complaints, faster delivery'],
  ['sales', '💰 Sales', 'Reach a sales number — ₹ sales, dealers, new customers'],
  ['efficiency', '⚡ Efficiency', 'Get more done by a person or department — e.g. sweeper: every floor daily'],
];
const SCOPES: [string, string][] = [['', 'All'], ['mine', '⭐ Mine'], ['company', 'Company'], ['department', 'Department'], ['user', '👤 Individual']];
const fmt = (v: number, unit?: string) => (unit === '₹' ? inr(v) : `${Math.round(v)}${unit && unit !== '%' ? ` ${unit}` : ''}`);

export default function Goals() {
  const { data, error, reload } = useApi<any[]>('/goals');
  const [edit, setEdit] = useState<any | null>(null);
  const [sc, setSc] = useState('');
  const { me } = useAuth();
  const [pu, setPu] = useState('');
  const shown = (data ?? []).filter((g) => (!sc || (sc === 'mine' ? Number(g.owner_id) === Number(me?.id) : g.scope === sc)) && (!pu || g.purpose === pu));

  return (
    <>
      <Topbar title="Goals" action={<button className="btn" onClick={() => setEdit({})}><Icon name="plus" /> New goal</button>} />
      <ErrorBox msg={error} />
      <div className="goal-help">
        <b>How goals work:</b> <b>Target</b> is the number you want to reach — e.g. 40 deals, ₹12,00,000 sales, 500 bags. 100% means the target is reached.
        Progress is filled in two ways: <b>① "Update progress"</b> — the owner adds what was achieved (e.g. +3 deals today), or <b>② "Count from tasks"</b> — progress = linked tasks done ÷ total
        (link a task to the goal from the New task form). With start & end dates set, the status (on track / at risk / behind) is worked out automatically.
        <div style={{ marginTop: 6 }}>Use goals for: {PURPOSES.map(([, l, d]) => <span key={l} title={d}><b>{l}</b> </span>)} — for the whole <b>company</b>, a <b>department</b> or <b>one person</b> (any staff, even the sweeper).</div>
      </div>
      <div className="chips">
        {SCOPES.map(([k, l]) => <button type="button" key={k} aria-pressed={sc === k} className={`chip ${sc === k ? 'on' : ''}`} onClick={() => setSc(k)}>{l}</button>)}
        <span style={{ width: 12 }} />
        {[['', 'Any purpose'] as [string, string], ...PURPOSES.map(([k, l]) => [k, l] as [string, string])].map(([k, l]) => <span key={'p' + k} className={`chip ${pu === k ? 'on' : ''}`} onClick={() => setPu(k)}>{l}</span>)}
      </div>
      {!data ? <Loading /> : shown.length ? (
        <div className="grid g2">
          {shown.map((g) => (
            <div className="card" key={g.id} style={{ cursor: 'pointer' }} onClick={() => setEdit(g)}>
              <div className="between"><b style={{ fontSize: 16 }}>{g.title}</b><Badge s={g.status} /></div>
              <div className="muted" style={{ margin: '2px 0 12px' }}>{g.purpose ? `${PURPOSES.find((x) => x[0] === g.purpose)?.[1]} · ` : ''}{g.scope_label}{g.owner_name && g.scope !== 'user' ? ` · ${g.owner_name}` : ''}{g.period_label ? ` · ${g.period_label}` : ''}{g.measure === 'tasks' ? ' · counted from tasks' : ''}</div>
              <div className="between" style={{ marginBottom: 6 }}>
                <span>{g.measure === 'tasks' ? `${g.tasks_done} of ${g.tasks_total} tasks done` : `${fmt(+g.current_value, g.unit)} of ${fmt(+g.target_value, g.unit)}`}{g.expected_pct !== null ? <span className="muted"> · should be {g.expected_pct}% by today</span> : null}</span>
                <b>{g.progress_pct}%</b>
              </div>
              <Bar pct={g.progress_pct} />
              {g.updates?.length > 0 && <div className="muted" style={{ fontSize: 11.5, marginTop: 8 }}>Last update: {g.updates[0].user_name.split(' ')[0]} {+g.updates[0].added >= 0 ? '+' : ''}{fmt(+g.updates[0].added, g.unit)}{g.updates[0].note ? ` — ${g.updates[0].note}` : ''}</div>}
              {(g.children.length > 0 || g.tasks.length > 0) && (
                <div style={{ marginTop: 12 }} className="tools">
                  {g.children.map((c: any) => <span key={c.id} className="badge">{c.title} · {c.progress_pct}%</span>)}
                  {g.tasks.map((t: any) => <span key={t.id} className="badge">{+t.is_recurring ? '↻ ' : ''}{t.title}</span>)}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : <Empty>{data.length ? 'No goals in this filter' : 'No goals yet — add company, department or individual goals and link tasks to them.'}</Empty>}
      {edit && <GoalForm goal={edit} parents={data ?? []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </>
  );
}

function GoalForm({ goal, parents, onClose, onSaved }: { goal: any; parents: any[]; onClose: () => void; onSaved: () => void }) {
  const depts = useApi<any[]>('/departments');
  const people = useApi<any[]>('/employees');
  const { me } = useAuth();
  const [add, setAdd] = useState('');
  const [pnote, setPnote] = useState('');
  const [f, setF] = useState({
    title: goal.title ?? '', purpose: goal.purpose ?? '', scope: goal.scope ?? 'company', department_id: goal.department_id ?? '', parent_id: goal.parent_id ?? '',
    period_label: goal.period_label ?? '', measure: goal.measure ?? 'manual', owner_id: goal.owner_id ?? '', start_date: goal.start_date ?? '', end_date: goal.end_date ?? '', target_value: goal.target_value ?? 100, current_value: goal.current_value ?? 0, unit: goal.unit ?? '', status: goal.status ?? 'on_track',
  });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: string, v: unknown) => setF((s) => ({ ...s, [k]: v }));
  const save = async () => {
    const missing = [!String(f.title).trim() && 'title', f.scope === 'user' && !f.owner_id && 'owner_id', f.measure === 'manual' && !(+f.target_value > 0) && 'target_value'].filter(Boolean);
    if (missing.length) { setErr(null); setTimeout(() => setErr(`Missing fields: ${missing.join(', ')}`)); return; }
    try {
      const body = { ...f, purpose: f.purpose || null, department_id: f.department_id || null, parent_id: f.parent_id || null, owner_id: f.owner_id || null, start_date: f.start_date || null, end_date: f.end_date || null };
      if (goal.id) await api(`/goals/${goal.id}`, { method: 'PATCH', body }); else await api('/goals', { body });
      onSaved();
    } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Drawer title={goal.id ? 'Edit goal' : 'New goal'} onClose={onClose}>
      <ErrorBox msg={err} />
      <Field label="Goal" name="title"><input value={f.title} onChange={(e) => set('title', e.target.value)} placeholder={f.scope === 'user' ? 'Clean all 4 floors every day' : 'Close 40 deals'} /></Field>
      <div className="grid g2">
        <Field label="Goal for">
          <div className="chips" style={{ margin: 0 }}>
            {([['company', 'Whole company'], ['department', 'A department'], ['user', '👤 One person']] as const).map(([k, l]) =>
              <span key={k} className={`chip ${f.scope === k ? 'on' : ''}`} onClick={() => set('scope', k)}>{l}</span>)}
          </div>
        </Field>
        {f.scope === 'user' ? (
          <Field label="Person *" name="owner_id"><Select value={f.owner_id} onChange={(v) => set('owner_id', v)} placeholder="Choose staff"
            options={(people.data ?? []).map((p) => ({ id: p.id, name: `${p.name}${p.id === me?.id ? ' (me)' : ''}`, sub: [p.role === 'owner' ? 'Admin' : p.role === 'manager' ? 'Manager' : '', p.designation, p.department_name].filter(Boolean).join(' · ') }))} /></Field>
        ) : (
          <Field label="Department"><select value={f.department_id} onChange={(e) => set('department_id', e.target.value)}><option value="">{f.scope === 'company' ? 'All' : 'Choose'}</option>{depts.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        )}
        <Field label="Purpose">
          <div className="chips" style={{ margin: 0 }}>
            {PURPOSES.map(([k, l, d]) => <span key={k} title={d} className={`chip ${f.purpose === k ? 'on' : ''}`} onClick={() => set('purpose', f.purpose === k ? '' : k)}>{l}</span>)}
          </div>
          {f.purpose && <small className="muted">{PURPOSES.find((x) => x[0] === f.purpose)?.[2]}</small>}
        </Field>
        <Field label="How progress is counted"><select value={f.measure} onChange={(e) => set('measure', e.target.value)}><option value="manual">By hand (update)</option><option value="tasks">From linked tasks</option></select></Field>
        {f.scope !== 'user' && <Field label={f.measure === 'tasks' ? 'Owner (responsible for this goal)' : 'Owner (who updates progress)'}>
          <Select value={f.owner_id} onChange={(v) => set('owner_id', v)} options={people.data ?? []} />
          <small className="muted">{f.measure === 'tasks'
            ? 'Progress fills by itself as linked tasks are completed, so nobody has to type it. The owner is simply the person answerable for this goal (their name shows on the goal).'
            : 'The owner adds what was achieved (e.g. +3 dealerships) with "Update progress".'}</small>
        </Field>}
        {f.measure === 'manual' && <Field label="Target (number to reach)" name="target_value"><input type="number" value={f.target_value} onChange={(e) => set('target_value', e.target.value)} /></Field>}
        {f.measure === 'manual' && <Field label="Achieved so far"><input type="number" value={f.current_value} onChange={(e) => set('current_value', e.target.value)} /></Field>}
        <Field label="Start date"><DateInput value={f.start_date} onChange={(e) => set('start_date', e.target.value)} /></Field>
        <Field label="End date"><DateInput value={f.end_date} onChange={(e) => set('end_date', e.target.value)} /></Field>
        <Field label="Unit (₹, deals, %…)"><input value={f.unit} onChange={(e) => set('unit', e.target.value)} /></Field>
        <Field label="Period"><input value={f.period_label} onChange={(e) => set('period_label', e.target.value)} placeholder="Q4 (Oct–Dec)" /></Field>
        <Field label="Part of"><select value={f.parent_id} onChange={(e) => set('parent_id', e.target.value)}><option value="">—</option>{parents.filter((p) => p.id !== goal.id).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></Field>
      </div>
      <p className="muted" style={{ marginTop: -4 }}>Status is automatic: <b>Done</b> at 100%. With a start and end date, progress is compared with where it should be by today: <b>On track</b> (on time), <b>At risk</b> (a little behind), <b>Behind</b> (well behind).</p>
      {goal.id && f.measure === 'manual' && (
        <div className="card" style={{ padding: 12, marginBottom: 12 }}>
          <h3>Update progress</h3>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <input className="input" type="number" style={{ width: 110 }} value={add} onChange={(e) => setAdd(e.target.value)} placeholder={`+ ${f.unit || 'amount'}`} />
            <input className="input" style={{ flex: 1, minWidth: 140 }} value={pnote} onChange={(e) => setPnote(e.target.value)} placeholder="Note (3 deals closed today)" />
            <button className="btn sm" disabled={!add} onClick={() => api('/goals/' + goal.id + '/progress', { body: { add: +add, note: pnote } }).then(onSaved).catch((e) => setErr(e.message))}>Add</button>
          </div>
          {goal.updates?.map((u: any, i: number) => <div key={i} className="muted" style={{ fontSize: 12, marginTop: 6 }}>{dmy(u.created_at)} · {u.user_name} · {+u.added >= 0 ? '+' : ''}{u.added} → {u.new_value}{u.note ? ` · ${u.note}` : ''}</div>)}
        </div>
      )}
      <div className="row">
        <button className="btn" disabled={!f.title} onClick={save}>Save</button>
        {goal.id && <button className="btn danger" onClick={() => confirm('Delete goal?') && api(`/goals/${goal.id}`, { method: 'DELETE' }).then(onSaved)}>Delete</button>}
      </div>
    </Drawer>
  );
}
