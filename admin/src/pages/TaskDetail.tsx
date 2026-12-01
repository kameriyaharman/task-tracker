import { useState } from 'react';
import { api, downloadUrl } from '../api';
import { useApi } from '../hooks';
import { dueLabel, timeOf, dateOf } from '../format';
import { Drawer, ErrorBox, Icon, Loading, Pri, TaskStatus } from '../ui';
import TaskForm from './TaskForm';
import { DecisionModal, Select } from '../erp/common';
import { DateInput } from '../dateinput';

/** Give a stuck / late task to someone else; choose whether it counts against the first person's score. */
function ReassignBox({ t, onDone, onCancel }: { t: any; onDone: (x: any) => void; onCancel: () => void }) {
  const people = useApi<any[]>('/employees');
  const late = t.is_overdue;
  const def = () => { const d = new Date(Date.now() + 4 * 3600e3); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [pen, setPen] = useState<boolean | null>(null);
  const [due, setDue] = useState(late ? def() : '');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = (people.data ?? []).filter((p) => p.id !== t.assigned_to);
  const dept = t.department_id ? list.filter((p) => String(p.department_id) === String(t.department_id)) : [];
  const save = async () => {
    if (!to) return setErr('Choose who should do it now');
    if (pen === null) return setErr(`Choose: should ${t.assignee_name.split(' ')[0]}'s score go down or not?`);
    setBusy(true); setErr(null);
    try { onDone(await api(`/tasks/${t.id}/reassign`, { body: { to_user: +to, reason, penalize: pen, due_at: due || undefined } })); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="card reassign-box">
      <h3 style={{ marginTop: 0 }}>🔁 Give this task to someone else</h3>
      <ErrorBox msg={err} />
      <label className="lbl">Now with: <b>{t.assignee_name}</b> → give to</label>
      <Select value={to} onChange={setTo} placeholder="Choose person"
        options={[...dept, ...list.filter((p) => !dept.includes(p))].map((p) => ({ id: p.id, name: p.name, sub: p.department_name ?? '' }))} />
      <label className="lbl" style={{ marginTop: 10 }}>Why was it not done by {t.assignee_name.split(' ')[0]}?</label>
      <div className="pen-choice">
        <label className={pen === true ? 'on bad' : ''}><input type="radio" checked={pen === true} onChange={() => setPen(true)} />
          <span><b>Their fault</b> — careless / did not do it<small>Score goes down (−5 this month)</small></span></label>
        <label className={pen === false ? 'on' : ''}><input type="radio" checked={pen === false} onChange={() => setPen(false)} />
          <span><b>Not their fault</b> — we sent them on other work<small>No score cut</small></span></label>
      </div>
      <input className="input" style={{ marginTop: 8 }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Note (optional) — e.g. sent to site all day" />
      <label className="lbl" style={{ marginTop: 10 }}>New deadline {late ? '(old one has passed)' : '(leave blank to keep the same)'}</label>
      <DateInput withTime value={due} onChange={(e) => setDue(e.target.value)} />
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Reassign'}</button>
        <button className="btn ghost sm" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** "in 2 h" / "at 05:30 PM" for the next escalation */
export const escWhen = (at: string) => {
  const m = Math.round((new Date(at.replace(' ', 'T')).getTime() - Date.now()) / 60000);
  if (m <= 0) return 'any minute now';
  return m < 60 ? `in ${m} min` : m < 48 * 60 ? `in ${Math.round(m / 60)} h` : `on ${dueLabel(at)}`;
};

/** WhatsApp share link — opens WhatsApp with the task text for the assignee. */
export const waLink = (t: any) => {
  const num = String(t.assignee_mobile ?? '').replace(/\D/g, '');
  const to = num.length === 10 ? `91${num}` : num;
  const due = t.due_at ? `\nDue: ${dueLabel(t.due_at)} ${timeOf(t.due_at)}` : '';
  const steps = (t.checklist ?? []).length ? '\n' + t.checklist.map((c: any, i: number) => `${i + 1}. ${c.label}${c.assignee_name ? ` (${c.assignee_name.split(' ')[0]})` : ''}`).join('\n') : '';
  const text = `📋 *${t.title}*${t.description ? `\n${t.description}` : ''}${due}\nPriority: ${t.priority}${steps}${t.proof_type ? `\nProof needed: ${t.proof_type.replace(/,/g, ', ')}` : ''}`;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
};

/** Complete-with-proof panel (photo / file / link / location) for the web admin. */
function CompleteBox({ t, onDone, onCancel }: { t: any; onDone: (x: any) => void; onCancel: () => void }) {
  const need: string[] = (t.proof_type ?? '').split(',').filter(Boolean);
  const [photos, setPhotos] = useState<File[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [link, setLink] = useState('');
  const [remarks, setRemarks] = useState('');
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locMsg, setLocMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const getLoc = () => {
    setLocMsg('Getting location…');
    navigator.geolocation.getCurrentPosition(
      (p) => { setLoc({ lat: p.coords.latitude, lng: p.coords.longitude }); setLocMsg(null); },
      () => setLocMsg('Location blocked — allow location for this site in the browser'),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const missing = [
    need.includes('photo') && !photos.length && 'photo',
    need.includes('file') && !files.length && 'file',
    need.includes('link') && !link.trim() && 'link',
    need.includes('location') && !loc && 'location',
  ].filter(Boolean) as string[];

  const submit = async () => {
    if (missing.length) return setErr(`Add ${missing.join(', ')} to complete this task`);
    setBusy(true); setErr(null);
    try {
      const fd = new FormData();
      photos.forEach((x) => fd.append('photo[]', x));
      files.forEach((x) => fd.append('file[]', x));
      if (link.trim()) fd.append('link', link.trim());
      if (remarks) fd.append('remarks', remarks);
      if (loc) { fd.append('lat', String(loc.lat)); fd.append('lng', String(loc.lng)); }
      onDone(await api(`/tasks/${t.id}/complete`, { body: fd }));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const req = (k: string) => (need.includes(k) ? ' *' : ' (optional)');
  return (
    <div className="card complete-box">
      <h3>Complete task</h3>
      <ErrorBox msg={err} />
      <div className={`field${err && missing.includes('photo') ? ' invalid' : ''}`}><span>Photo{req('photo')}</span>
        <div className="attach-list">
          {photos.map((x, i) => <div key={i} className="attach-chip"><img src={URL.createObjectURL(x)} alt="" /><button type="button" className="link" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>✕</button></div>)}
          <label className="btn ghost sm" style={{ cursor: 'pointer' }}>📷 {photos.length ? 'Add more' : 'Take / choose photo'}
            <input type="file" accept="image/*" multiple hidden onChange={(e) => { setPhotos([...photos, ...Array.from(e.target.files ?? [])]); e.target.value = ''; }} /></label>
        </div>
      </div>
      {(need.includes('file') || files.length > 0) && (
        <div className={`field${err && missing.includes('file') ? ' invalid' : ''}`}><span>File{req('file')}</span>
          <div className="attach-list">
            {files.map((x, i) => <div key={i} className="attach-chip"><Icon name="clip" size={13} /><span>{x.name}</span><button type="button" className="link" onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button></div>)}
            <label className="btn ghost sm" style={{ cursor: 'pointer' }}>📄 Choose file
              <input type="file" multiple hidden accept=".pdf,.xlsx,.xls,.csv,.docx,image/*" onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])]); e.target.value = ''; }} /></label>
          </div>
        </div>
      )}
      {(need.includes('link') || link) && (
        <div className={`field${err && missing.includes('link') ? ' invalid' : ''}`}><span>Link{req('link')}</span>
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://instagram.com/p/…" /></div>
      )}
      {need.includes('location') && (
        <div className={`field${err && missing.includes('location') ? ' invalid' : ''}`}><span>Location *</span>
          {loc ? <span className="ok-text">📍 Captured ({loc.lat.toFixed(4)}, {loc.lng.toFixed(4)})</span> : <button type="button" className="btn ghost sm" onClick={getLoc}>📍 Capture my location</button>}
          {locMsg && <small className="muted" style={{ display: 'block', marginTop: 4 }}>{locMsg}</small>}
        </div>
      )}
      <div className="field"><span>Remarks</span><textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="What was done" /></div>
      <div className="row">
        <button className="btn ok" disabled={busy} onClick={submit}><Icon name="check" size={13} /> {busy ? 'Saving…' : 'Submit & complete'}</button>
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

export default function TaskDetail({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { data: t, error, setData } = useApi<any>(`/tasks/${id}`);
  const [comment, setComment] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [step, setStep] = useState('');
  const [note] = useState('');
  const [decide, setDecide] = useState<boolean | null>(null);
  const [reassigning, setReassigning] = useState(false);

  const act = async (path: string, body?: Record<string, unknown>, method = 'POST') => {
    setErr(null);
    try {
      setData(await api(path, { method, body: body ?? {} }));
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (editing && t) return <TaskForm task={t} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); onChanged(); onClose(); }} />;
  const open = t && t.status !== 'done' && t.status !== 'cancelled' && t.approval_status === 'none';
  const stepsLeft = t ? t.checklist.filter((c: any) => !+c.is_done).length : 0;

  return (
    <Drawer title="Task" onClose={onClose}>
      <ErrorBox msg={error || err} />
      {!t ? <Loading /> : (
        <div className="stack">
          {t.priority === 'urgent' && t.status !== 'done' && <div className="urgent-banner">🚨 URGENT — TAKE ACTION NOW!</div>}
          <div className="row"><Pri p={t.priority} /> · <TaskStatus t={t} />{t.source !== 'manual' && <span className="badge">{t.source}</span>}
            {+t.is_emergency ? <span className="badge overdue">🚨 Emergency</span> : null}
            {+t.escalation_level > 0 && open ? <span className="badge overdue">Escalated · level {t.escalation_level}</span> : null}</div>
          {t.approval_status === 'pending' && (
            <div className="card approval-box">
              <b>Waiting for approval</b> <span className="muted">— requested by {t.assigner_name}, approver {t.approver_name}</span>
              {t.can_approve && (
                <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                  <button className="btn ok sm" onClick={() => act(`/tasks/${t.id}/approve`, { note })}>Approve</button>
                  <button className="btn ghost sm" onClick={() => setDecide(true)}>Approve with note / 🎤</button>
                  <button className="btn danger sm" onClick={() => setDecide(false)}>Reject…</button>
                </div>
              )}
            </div>
          )}
          {t.approval_status === 'rejected' && <div className="card approval-box rej"><b>Request rejected</b> by {t.approved_by_name}{t.approval_note ? ` — ${t.approval_note}` : ''}</div>}
          {t.approved_by_name && t.approval_status === 'none' && <div className="muted">✓ Request approved by {t.approved_by_name}</div>}
          {t.watchers?.length > 0 && <div className="muted">Also watching: {t.watchers.map((w: any) => `${w.name.split(' ')[0]} (${w.reason})`).join(', ')}</div>}
          <h2 style={{ fontSize: 19, margin: 0 }}>{t.title}</h2>
          <div className="muted">{t.assignee_name} · by {t.assigner_name} · due {dueLabel(t.due_at)}</div>
          {open && (t.escalated_to || t.next_escalation_at) && <div className="esc-line">{t.escalated_to ? <>⬆ Escalated to <b>{t.escalated_to}</b>. </> : null}{t.next_escalation_at ? <>Next escalation {escWhen(t.next_escalation_at)}.</> : null}</div>}
          {t.description && <p style={{ margin: 0 }}>{t.description}</p>}
          {t.proof_type && <div className="muted">Proof needed: <b>{t.proof_type.split(',').join(' + ')}</b></div>}

          {(t.checklist.length > 0 || (open && t.can_manage)) && (
            <div className="card" style={{ padding: 12 }}>
              <h3>Checklist {t.checklist.length > 0 && `(${t.checklist.filter((c: any) => +c.is_done).length}/${t.checklist.length})`}</h3>
              {t.checklist.map((c: any, i: number) => (
                <label key={c.id} className={`check${c.locked ? ' locked' : ''}`} title={c.locked ? 'Finish the earlier steps first' : !c.can_tick ? `${c.assignee_name ?? t.assignee_name} has to tick this` : ''}>
                  <input type="checkbox" checked={!!+c.is_done} disabled={!c.can_tick} onChange={(e) => act(`/tasks/${t.id}/checklist/${c.id}`, { is_done: e.target.checked }, 'PATCH')} />
                  <span style={{ textDecoration: +c.is_done ? 'line-through' : 'none' }}>{i + 1}. {c.label}</span>
                  <small className="muted" style={{ marginLeft: 'auto' }}>
                    {+c.is_done ? `✓ ${c.done_by_name?.split(' ')[0] ?? ''} ${c.done_at ? timeOf(c.done_at) : ''}` : c.locked ? '🔒 ' : ''}
                    {!+c.is_done && (c.assignee_name ?? t.assignee_name)?.split(' ')[0]}
                  </small>
                </label>
              ))}
              {open && t.can_manage && (
                <div className="row" style={{ marginTop: 6 }}>
                  <input className="input" value={step} onChange={(e) => setStep(e.target.value)} placeholder="Add a step…"
                    onKeyDown={(e) => e.key === 'Enter' && step.trim() && act(`/tasks/${t.id}/checklist`, { label: step.trim() }).then(() => setStep(''))} />
                  <button className="btn ghost sm" disabled={!step.trim()} onClick={() => act(`/tasks/${t.id}/checklist`, { label: step.trim() }).then(() => setStep(''))}>Add</button>
                </div>
              )}
            </div>
          )}

          {t.attachments.length > 0 && (
            <div>
              <div className="muted" style={{ marginBottom: 6 }}>Attachments & proof</div>
              <div className="attach-list">
                {t.attachments.map((a: any) => a.kind === 'voice' ? (
                  <div key={a.id} className="attach-chip voice"><span>🎤</span><audio controls preload="none" src={downloadUrl(`/files/${a.id}`)} /></div>
                ) : (
                  <a key={a.id} className="attach-chip" href={a.kind === 'link' ? a.file_name : downloadUrl(`/files/${a.id}`)} target="_blank" rel="noreferrer">
                    {a.kind === 'image' ? <img src={downloadUrl(`/files/${a.id}`)} alt="" /> : <span>{a.kind === 'link' ? '🔗' : '📄'}</span>}
                    <span>{a.kind === 'image' ? 'Photo' : a.file_name.length > 24 ? a.file_name.slice(0, 22) + '…' : a.file_name}{a.entity_type === 'task_proof' ? ' (proof)' : ''}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {t.status === 'done' && (
            <div className="card" style={{ padding: 12, background: '#f4fbf6' }}>
              <b>Completed</b> <span className="muted">{dateOf(t.completed_at)} {timeOf(t.completed_at)}{t.completion_place ? ` · 📍 ${t.completion_place}` : ''}</span>
              {t.completion_remarks && <p style={{ margin: '6px 0 0' }}>{t.completion_remarks}</p>}
              {t.can_manage && (
                <div className="row" style={{ marginTop: 8 }}>
                  <span className="muted">Rate:</span>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <span key={n} style={{ cursor: 'pointer', fontSize: 18, color: n <= (t.manager_rating ?? 0) ? '#f59e0b' : '#ddd' }}
                      onClick={() => act(`/tasks/${t.id}`, { manager_rating: n }, 'PATCH')}>★</span>
                  ))}
                </div>
              )}
            </div>
          )}

          {decide !== null && <DecisionModal title={decide ? 'Approve task request' : 'Reject task request'} approve={decide} url={`/tasks/${t.id}/${decide ? 'approve' : 'reject'}`}
            onClose={() => setDecide(null)} onDone={() => { api<any>(`/tasks/${t.id}`).then(setData); onChanged(); }} />}
          {reassigning && t.can_reassign && <ReassignBox t={t} onCancel={() => setReassigning(false)} onDone={(x) => { setData(x); setReassigning(false); onChanged(); }} />}
          {completing && open && <CompleteBox t={t} onCancel={() => setCompleting(false)} onDone={(x) => { setData(x); setCompleting(false); onChanged(); }} />}

          {!completing && (
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {open && t.status !== 'in_progress' && <button className="btn ghost sm" onClick={() => act(`/tasks/${t.id}/status`, { status: 'in_progress' })}>Start</button>}
              {open && (
                <button className="btn ok sm" onClick={() => (stepsLeft && !t.can_manage ? setErr(`Finish the checklist first (${stepsLeft} left)`) : t.proof_type ? setCompleting(true) : act(`/tasks/${t.id}/complete`))}>
                  <Icon name="check" size={13} /> {t.proof_type ? 'Complete with proof' : 'Mark complete'}
                </button>
              )}
              {open && !t.proof_type && <button className="btn ghost sm" onClick={() => setCompleting(true)}>Complete + photo</button>}
              {t.status === 'done' && t.can_manage && <button className="btn ghost sm" onClick={() => act(`/tasks/${t.id}/reopen`)}>Reopen</button>}
              <a className="btn ghost sm wa" href={waLink(t)} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={13} /> WhatsApp</a>
              {t.can_reassign && !reassigning && <button className={`btn sm ${t.is_overdue ? 'warn' : 'ghost'}`} onClick={() => setReassigning(true)}>🔁 Reassign</button>}
              {t.can_manage && <button className="btn ghost sm" onClick={() => setEditing(true)}>Edit</button>}
              {t.can_manage && open && <button className="btn danger sm" onClick={() => confirm('Delete this task?') && api(`/tasks/${t.id}`, { method: 'DELETE' }).then(() => { onChanged(); onClose(); })}>Delete</button>}
            </div>
          )}

          <div>
            <div className="muted" style={{ marginBottom: 6 }}>💬 Chat on this task <span style={{ fontSize: 11 }}>— ask, guide, decide; everyone on the task gets it</span></div>
            <div className="chat">
              {t.comments.map((c: any) => (
                <div key={c.id} className={`bubble ${c.user_id === t.assigned_to ? 'left' : 'right'}`}>
                  <small>{c.user_name.split(' ')[0]} · {timeOf(c.created_at)}</small>{c.body}
                </div>
              ))}
              {!t.comments.length && <div className="muted" style={{ fontSize: 12 }}>No messages yet</div>}
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <input className="input" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a message…"
                onKeyDown={(e) => e.key === 'Enter' && comment && act(`/tasks/${t.id}/comments`, { body: comment }).then(() => setComment(''))} />
              <button className="btn sm" disabled={!comment} onClick={() => act(`/tasks/${t.id}/comments`, { body: comment }).then(() => setComment(''))}>Send</button>
            </div>
          </div>

          <details>
            <summary className="muted" style={{ cursor: 'pointer' }}>Activity</summary>
            {t.activity.map((a: any, i: number) => <div key={i} className="muted" style={{ padding: '4px 0' }}>{dateOf(a.created_at)} {timeOf(a.created_at)} · {a.user_name ?? 'System'} · {a.action.replace('status:', '→ ').replace('_', ' ')}</div>)}
          </details>
        </div>
      )}
    </Drawer>
  );
}
