import { useEffect, useState } from 'react';
import { api } from '../api';
import { Topbar } from '../Layout';
import { useApi } from '../hooks';
import { ErrorBox, Field, Icon, Loading } from '../ui';
import { GstinInput, isOff, useAction, useMeta } from './common';

const FIELDS: [string, string, string?][] = [
  ['display_name', 'Business name'], ['tagline', 'Tagline', 'Construction Solution · Hardware · Paint · Electrical'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp no.'],
  ['email', 'Email'], ['website', 'Website'], ['gstin', 'GSTIN'], ['pan', 'PAN'], ['hours', 'Timings', 'Mon–Sat 9 AM – 8 PM'],
  ['map_url', 'Google Maps link', 'https://maps.app.goo.gl/…'], ['bank_name', 'Bank name'], ['account_holder', 'Account holder'], ['account_no', 'Account no.'],
  ['ifsc', 'Branch & IFS code', 'BHIWADI-1879 & BKIL0001879'], ['upi_id', 'UPI ID (customers pay here — QR on the bill)', 'keshav@okhdfc'],
  ['legal_name', 'Name on bills (legal)', 'KESHAV KUNJ ENTERPRISES'], ['invoice_prefix', 'Bill number starts with', 'KKE → KKE/26-27/0001'],
  ['state', 'State', 'Haryana'], ['state_code', 'State code', '06'], ['jurisdiction', 'Jurisdiction city', 'Rewari'],
];

/** Business profile — printed on bills, used in WhatsApp messages / UPI links and the digital visiting card. */
export default function Business() {
  const { data, reload } = useApi<any>('/erp/business-profile');
  const { meta } = useMeta();
  const [f, setF] = useState<any>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const a = useAction();
  useEffect(() => { if (data) setF(data); }, [data]);
  if (!f) return <><Topbar title="Business profile & digital card" /><Loading /></>;
  const salesOff = isOff(meta, 'sales');
  const fields = FIELDS.filter(([k]) => !(salesOff && ['invoice_prefix', 'jurisdiction'].includes(k)));
  const cardUrl = `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}/card/${f.card_token}`;
  const waText = `${f.display_name}${f.tagline ? `\n${f.tagline}` : ''}\n${f.address ?? ''}\n📞 ${f.phone ?? ''}\nView our card (location, bank / UPI, products): ${cardUrl}`;
  return (
    <>
      <Topbar title="Business profile & digital card" action={<div className="row">
        <a className="btn ghost" href={cardUrl} target="_blank" rel="noreferrer">👁 See card</a>
        <a className="btn wa" href={`https://wa.me/?text=${encodeURIComponent(waText)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" /> Send card on WhatsApp</a>
      </div>} />
      <ErrorBox msg={a.err} />
      <div className="goal-help">This information goes on every bill / quotation, in WhatsApp messages to customers, on the UPI "Pay now" button and on the <b>digital visiting card</b> (<a href={cardUrl} target="_blank" rel="noreferrer">{cardUrl}</a>) that staff can send to anyone who asks for your details.</div>
      <div className="card">
        <div className="grid g3">
          {fields.map(([k, l, ph]) => <Field key={k} label={l}>{k === 'gstin'
            ? <GstinInput value={f.gstin ?? ''} onChange={(v) => setF((x: any) => ({ ...x, gstin: v }))} onValid={(g) => setF((x: any) => ({ ...x, state: x.state || g.state, state_code: x.state_code || g.code, pan: x.pan || g.pan }))} />
            : <input value={f[k] ?? ''} placeholder={ph ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</Field>)}
        </div>
        <Field label="Address"><input value={f.address ?? ''} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <div className="grid g2">
          <Field label="We deal in (shown on card)"><input value={f.products_line ?? ''} placeholder="Cement, TMT, pipes & fittings, paints, switches, sanitary…" onChange={(e) => setF({ ...f, products_line: e.target.value })} /></Field>
          <Field label="Brands (shown on card)"><input value={f.brands_line ?? ''} placeholder="UltraTech, ACC, Asian Paints, Anchor, Ashirvad…" onChange={(e) => setF({ ...f, brands_line: e.target.value })} /></Field>
        </div>
        <ModulesBox />
        {!salesOff && <>
        <Field label="Terms & conditions (printed on bills, can be changed per bill)"><textarea className="input" rows={5} style={{ width: '100%' }} value={f.terms ?? ''} onChange={(e) => setF({ ...f, terms: e.target.value })} /></Field>
        <Field label="Declaration (printed on bills)"><textarea className="input" rows={2} style={{ width: '100%' }} value={f.declaration ?? ''} placeholder="We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct." onChange={(e) => setF({ ...f, declaration: e.target.value })} /></Field>
        <Field label="Note under the declaration (interest, warranty…)"><textarea className="input" rows={2} style={{ width: '100%' }} value={f.bill_footer_note ?? ''} placeholder={'If payment is not made on due date interest will be charged @18%\nWarranty of all products as per company policy'} onChange={(e) => setF({ ...f, bill_footer_note: e.target.value })} /></Field>
        <Field label="Billing when stock is less than the bill quantity">
          <select value={f.stock_check ?? 'allow'} onChange={(e) => setF({ ...f, stock_check: e.target.value })}>
            <option value="allow">Allow — finalise the bill, stock goes minus (tells you which items)</option>
            <option value="block">Block — bill cannot be finalised until stock is entered</option>
          </select>
        </Field>
        <Field label="Message on the bill link sent for customer approval"><input value={f.proforma_note ?? ''} onChange={(e) => setF({ ...f, proforma_note: e.target.value })} /></Field>
        </>}
        <div className="row">
          <button className="btn" disabled={a.busy} onClick={() => a.run(async () => { const { card_token, ...body } = f; await api('/erp/business-profile', { method: 'PATCH', body }); reload(); setMsg('Saved'); setTimeout(() => setMsg(null), 1500); })}>Save</button>
          {msg && <span className="ok-text">✓ {msg}</span>}
        </div>
      </div>
    </>
  );
}


/** Boss switches whole modules on / off. Old records stay; pages, app tiles and alerts are hidden when off. */
function ModulesBox() {
  const m = useApi<{ off: string[]; all: Record<string, string> }>('/erp/modules');
  const { reload } = useMeta();
  if (!m.data) return null;
  const toggle = async (k: string) => {
    const off = m.data!.off.includes(k) ? m.data!.off.filter((x) => x !== k) : [...m.data!.off, k];
    await api('/erp/modules', { body: { off } }); m.reload(); reload();
  };
  return (
    <Field label="Modules in use (boss only)">
      <div className="chips" style={{ margin: 0 }}>
        {Object.entries(m.data.all).map(([k, l]) => (
          <button type="button" key={k} className={`chip ${m.data!.off.includes(k) ? '' : 'on'}`} aria-pressed={!m.data!.off.includes(k)} onClick={() => void toggle(k)}>
            {m.data!.off.includes(k) ? '○' : '✓'} {l}
          </button>
        ))}
      </div>
      <small className="muted">Switched off (not ticked) = hidden from the admin and the app, no alerts. Old records are kept.</small>
    </Field>
  );
}
