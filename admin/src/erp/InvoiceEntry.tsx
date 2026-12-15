import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { useApi } from '../hooks';
import { DateInput } from '../dateinput';
import { Drawer, ErrorBox } from '../ui';
import { GstinInput, gstCheck, PartyQuick, ProductQuick, ProductSearch, Select, linesBody, qty, rs, useAction, useList, useMeta, useProducts, type Line, isOff } from './common';
import { CostStrip, inWords } from './InvoiceSheet';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const r2 = (n: number) => Math.round(n * 100) / 100;
const m2 = (v: any) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const words = (v: number) => { const r = Math.floor(Math.abs(v) + 1e-9), p = Math.round((Math.abs(v) - r) * 100); return `INR ${inWords(r)}${p ? ` and ${inWords(p)} paise` : ''} Only`; };

/** one labelled box of the invoice header grid, with an input inside */
function Box({ label, children, span }: { label: string; children: ReactNode; span?: number }) {
  return <td colSpan={span}><div className="ie-lbl">{label}</div>{children}</td>;
}

/** Our company block (top-left on a sales bill, "Buyer" on a purchase bill) — from Business profile. */
function CompanyBlock({ p }: { p: any }) {
  const legal = p?.legal_name || p?.display_name || 'Your business';
  return (
    <div className="ie-co">
      <b className="ie-coname">{String(legal).toUpperCase()}</b>
      {String(p?.address || '').split('\n').filter(Boolean).map((l: string, i: number) => <div key={i}>{l}</div>)}
      {p?.phone && <div>CONT NO : {p.phone}</div>}
      {p?.gstin && <div>GSTIN/UIN: {p.gstin}</div>}
      {p?.state && <div>State Name : {p.state}{p.state_code ? `, Code : ${p.state_code}` : ''}</div>}
      {p?.email && <div>E-Mail : {p.email}</div>}
      {(!p?.gstin || !p?.address) && <div className="ie-hint">Fill name, address, GSTIN, state in <b>Business profile &amp; card</b> — they print here.</div>}
    </div>
  );
}

type Party = { name: string; address: string; contact_person: string; mobile: string; gstin: string; state: string };
const emptyParty: Party = { name: '', address: '', contact_person: '', mobile: '', gstin: '', state: '' };
function PartyFields({ v, set, readOnlyName }: { v: Party; set: (p: Party) => void; readOnlyName?: boolean }) {
  const f = (k: keyof Party) => (e: any) => set({ ...v, [k]: k === 'gstin' ? e.target.value.toUpperCase() : e.target.value });
  return (
    <div className="ie-party">
      {!readOnlyName && <input className="ie-in ie-strong" placeholder="Name / firm" value={v.name} onChange={f('name')} />}
      <textarea className="ie-in" rows={2} placeholder="Address" value={v.address} onChange={f('address')} />
      <div className="ie-row2">
        <input className="ie-in" placeholder="Contact person" value={v.contact_person} onChange={f('contact_person')} />
        <input className="ie-in" placeholder="Contact no." value={v.mobile} onChange={f('mobile')} inputMode="tel" />
      </div>
      <div className="ie-row2">
        <GstinInput className="ie-in" placeholder="GSTIN/UIN" value={v.gstin} onChange={(g) => { const c = gstCheck(g); set({ ...v, gstin: g, state: c.valid && !v.state ? c.state! : v.state }); }} />
        <input className="ie-in" placeholder="State (e.g. Haryana)" value={v.state} onChange={f('state')} />
      </div>
    </div>
  );
}

/** Items grid laid out like the invoice: Sl · Description · HSN · Qty · Rate · per · Disc % · Disc Amt · Amount */
function ItemsGrid({ lines, setLines, priceKey, purchase, stockOf }: { lines: Line[]; setLines: (l: Line[]) => void; priceKey: string; purchase?: boolean; stockOf?: (id: number) => number }) {
  const products = useProducts();
  const [newProd, setNewProd] = useState<string | null>(null);
  const upd = (i: number, patch: any) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const add = (p: any) => {
    const i = lines.findIndex((l) => l.product_id === p.id);
    if (i >= 0) return upd(i, { qty: Number(lines[i].qty || 0) + 1 });
    setLines([...lines, { product_id: p.id, name: p.name, unit: p.unit, hsn: p.hsn, qty: '', rate: Number(p[priceKey] ?? 0), gst_rate: Number(p.gst_rate ?? 18), discount_pct: '', discount_amt: '' }]);
    setTimeout(() => { const el = document.querySelectorAll<HTMLInputElement>('.ie-items .ie-qty'); el[el.length - 1]?.focus(); }, 60);
  };
  return (
    <>
      <table className="ie-items">
        <thead>
          <tr><th style={{ width: 28 }}>Sl No.</th><th>Description of Goods</th><th style={{ width: 80 }}>HSN/SAC</th><th style={{ width: 92 }}>Quantity</th>
            {purchase && <th style={{ width: 96 }}>Rate (Incl. of Tax)</th>}<th style={{ width: 96 }}>Rate</th><th style={{ width: 52 }}>per</th>
            <th style={{ width: 58 }}>Disc. %</th>{!purchase && <th style={{ width: 84 }}>Disc Amt</th>}<th style={{ width: 66 }}>GST %</th><th style={{ width: 104 }}>Amount</th><th style={{ width: 22 }} /></tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const g = Number(l.qty || 0) * Number(l.rate || 0);
            const d = Math.min(g, (g * Number(l.discount_pct || 0)) / 100 + Number(l.discount_amt || 0));
            const incl = l.rate_incl ?? (l.rate === '' ? '' : r2(Number(l.rate || 0) * (1 + Number(l.gst_rate || 0) / 100)));
            const stock = stockOf?.(l.product_id);
            return (
              <tr key={i}>
                <td className="c">{i + 1}</td>
                <td><b>{l.name}</b>{stock !== undefined && Number(l.qty) > stock && <div className="ie-warn">only {qty(stock)} {l.unit} in stock</div>}</td>
                <td>{l.hsn || '—'}</td>
                <td><input className="ie-in r ie-qty" type="number" min="0" step="any" value={l.qty} placeholder="0" onChange={(e) => upd(i, { qty: e.target.value })} /></td>
                {purchase && <td><input className="ie-in r" type="number" min="0" step="any" value={incl} onChange={(e) => upd(i, { rate_incl: e.target.value, rate: e.target.value === '' ? '' : r2(Number(e.target.value) / (1 + Number(l.gst_rate || 0) / 100)) })} /></td>}
                <td><input className="ie-in r" type="number" min="0" step="any" value={l.rate} onChange={(e) => upd(i, { rate: e.target.value, rate_incl: undefined })} /></td>
                <td>{String(l.unit || '').toUpperCase()}</td>
                <td><input className="ie-in r" type="number" min="0" max="100" step="any" value={l.discount_pct ?? ''} onChange={(e) => upd(i, { discount_pct: e.target.value })} /></td>
                {!purchase && <td><input className="ie-in r" type="number" min="0" step="any" value={l.discount_amt ?? ''} onChange={(e) => upd(i, { discount_amt: e.target.value })} /></td>}
                <td><input className="ie-in r" type="number" min="0" step="any" value={l.gst_rate} onChange={(e) => upd(i, { gst_rate: e.target.value, rate_incl: undefined })} /></td>
                <td className="r"><b>{m2(g - d)}</b></td>
                <td><button type="button" className="link" title="Remove" onClick={() => setLines(lines.filter((_, j) => j !== i))}>✕</button></td>
              </tr>
            );
          })}
          <tr className="ie-addrow">
            <td className="c">{lines.length + 1}</td>
            <td colSpan={purchase ? 10 : 10}><ProductSearch products={products} onPick={add} onCreate={(s) => setNewProd(s)} /></td>
          </tr>
        </tbody>
      </table>
      {newProd !== null && <ProductQuick name={newProd} onClose={() => setNewProd(null)} onSaved={(p) => { setNewProd(null); products.push(p); add(p); }} />}
    </>
  );
}

function Totals({ lines, charges, setCharges, interstate, prevBal }: { lines: Line[]; charges?: { label: string; amount: any }[]; setCharges?: (c: any[]) => void; interstate: boolean; prevBal?: number | null }) {
  let taxable = 0, tax = 0, qtyTot = 0, gross = 0;
  const units = new Set<string>();
  for (const l of lines) {
    const g = Number(l.qty || 0) * Number(l.rate || 0);
    const d = Math.min(g, (g * Number(l.discount_pct || 0)) / 100 + Number(l.discount_amt || 0));
    gross += g; taxable += g - d; tax += ((g - d) * Number(l.gst_rate || 0)) / 100; qtyTot += Number(l.qty || 0); units.add(String(l.unit || '').toUpperCase());
  }
  const ch = (charges ?? []).reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const exact = taxable + tax + ch;
  const total = Math.round(exact);
  const ro = r2(total - exact);
  const row = (label: ReactNode, val: ReactNode, key?: string) => <tr key={key}><td className="r" style={{ width: '70%' }}>{label}</td><td className="r ie-amt">{val}</td></tr>;
  return (
    <>
      <table className="ie-tot"><tbody>
        {row('', <span className="ie-topline">{m2(taxable)}</span>)}
        {interstate ? row(<b>IGST</b>, <b>{m2(tax)}</b>) : <>{row(<b>CGST</b>, <b>{m2(tax / 2)}</b>)}{row(<b>SGST</b>, <b>{m2(tax / 2)}</b>)}</>}
        {(charges ?? []).map((c, i) => row(
          <span className="ie-charge"><input className="ie-in" value={c.label} placeholder="Charge (handling, transport…)" onChange={(e) => setCharges!((charges ?? []).map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <button type="button" className="link" onClick={() => setCharges!((charges ?? []).filter((_, j) => j !== i))}>✕</button></span>,
          <input className="ie-in r" type="number" value={c.amount} onChange={(e) => setCharges!((charges ?? []).map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />, `c${i}`))}
        {setCharges && row(<button type="button" className="link" onClick={() => setCharges([...(charges ?? []), { label: 'Handling charges', amount: '' }])}>＋ Add handling / packing / transport charge</button>, '')}
        {Math.abs(ro) >= 0.01 && row(<><i>Less :</i> <b>ROUND OFF</b></>, <b>{ro < 0 ? `(-)${m2(-ro)}` : m2(ro)}</b>)}
        <tr className="ie-total"><td className="r"><b>Total</b> <span className="muted" style={{ marginLeft: 16 }}>{qty(qtyTot)} {[...units].filter(Boolean).join(', ')}</span></td><td className="r ie-amt"><b>₹ {m2(total)}</b></td></tr>
      </tbody></table>
      {lines.length > 0 && <CostStrip screen gross={gross} disc={gross - taxable} taxable={taxable} tax={tax} inter={interstate} charges={ch} roundOff={ro} total={total} />}
      <div className="ie-words"><span><span className="ie-lbl">Amount Chargeable (in words)</span><br /><b>{words(total)}</b></span>
        <span className="r"><span className="ie-lbl">E. &amp; O.E</span>{prevBal != null && <><br />Previous Balance: <b>₹ {m2(Math.abs(prevBal))} {prevBal >= 0 ? 'Dr' : 'Cr'}</b></>}</span></div>
    </>
  );
}

// ───────────────────────── Sales bill ─────────────────────────
export function SaleInvoiceForm({ docType, doc, onClose, onSaved }: { docType: string; doc?: any; onClose: () => void; onSaved: (id: number) => void }) {
  const { meta } = useMeta();
  const customers = useList('customers');
  const products = useProducts();
  const profile = useApi<any>('/erp/business-profile');
  const staff = useApi<any[]>('/employees');
  const p = profile.data ?? {};
  const m0 = doc?.meta ?? {};
  const [f, setF] = useState<any>({
    customer_id: doc?.customer_id ?? '', price_type: doc?.price_type ?? 'retail', payment_mode: doc?.payment_mode ?? 'cash',
    warehouse_id: doc?.warehouse_id ?? meta?.warehouses.find((w) => w.type === 'showroom')?.id ?? '', salesman_id: doc?.salesman_id ?? '',
    doc_date: doc?.doc_date ?? today(), transporter: doc?.transporter ?? '', vehicle_no: doc?.vehicle_no ?? '', eway_bill_no: doc?.eway_bill_no ?? '',
    buyer_order_no: doc?.buyer_order_no ?? '', buyer_order_date: doc?.buyer_order_date ?? '', destination: doc?.destination ?? '', dispatch_doc_no: doc?.dispatch_doc_no ?? '',
    needs_delivery: doc ? !!+doc.needs_delivery : false, notes: doc?.notes ?? '', terms: doc?.terms ?? '', save_customer: !doc,
  });
  const [m, setM] = useState<any>({ delivery_at: '', driver_id: '', delivery_note: '', reference_no: '', reference_date: '', other_references: '', delivery_note_date: '', terms_of_delivery: '', payment_terms: '', ...m0 });
  const [buyer, setBuyer] = useState<Party>({ ...emptyParty, name: doc?.customer_name ?? doc?.party_name ?? '', mobile: doc?.customer_mobile ?? doc?.party_mobile ?? '',
    address: doc?.billing_address ?? doc?.customer_address ?? '', contact_person: m0.bill_contact_person ?? '', gstin: doc?.party_gstin ?? '', state: doc?.party_state ?? '' });
  const [sameShip, setSameShip] = useState(!m0.ship_name && !m0.ship_address);
  const [ship, setShip] = useState<Party>({ name: m0.ship_name ?? '', address: m0.ship_address ?? '', contact_person: '', mobile: m0.ship_contact ?? '', gstin: m0.ship_gstin ?? '', state: m0.ship_state ?? '' });
  const [lines, setLines] = useState<Line[]>(doc?.items?.map((i: any) => ({ product_id: i.product_id, name: i.product_name, unit: i.unit, hsn: i.hsn, qty: Number(i.qty), rate: Number(i.rate), gst_rate: Number(i.gst_rate), discount_pct: Number(i.discount_pct) || '', discount_amt: Number(i.discount_amt) || '' })) ?? []);
  const [charges, setCharges] = useState<{ label: string; amount: any }[]>(doc?.charges ?? []);
  const [newCust, setNewCust] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const cust = (customers.data ?? []).find((c) => String(c.id) === String(f.customer_id));
  const priceKey = `${f.price_type}_price`;
  const a = useAction();
  // picking a saved customer fills the Buyer box (can still be changed for this bill)
  useEffect(() => {
    if (!cust || doc) return;
    setF((s: any) => ({ ...s, price_type: cust.price_type ?? 'retail' }));
    setBuyer({ name: cust.business_name || cust.name, address: cust.billing_address || cust.address || '', contact_person: '', mobile: cust.mobile ?? '', gstin: cust.gstin ?? '', state: cust.state ?? '' });
  }, [cust?.id]); // eslint-disable-line
  // only when the price list is changed by hand — never on opening a bill for editing (that would wipe rates typed earlier)
  const firstPrice = useRef(true);
  useEffect(() => {
    if (firstPrice.current) { firstPrice.current = false; return; }
    setLines((ls) => ls.map((l) => { const pr = products.find((x) => x.id === l.product_id); return pr ? { ...l, rate: Number(pr[priceKey] ?? l.rate) } : l; }));
  }, [priceKey]); // eslint-disable-line
  const stockOf = (pid: number) => Number(products.find((x) => x.id === pid)?.stock ?? 0);
  const interstate = !!(p.state && buyer.state && p.state.trim().toLowerCase() !== buyer.state.trim().toLowerCase());
  const pickCode = (v: string) => { setCode(v); const c = (customers.data ?? []).find((x) => String(x.code) === v.trim()); if (c) setF((s: any) => ({ ...s, customer_id: c.id })); };
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const setMeta = (k: string) => (e: any) => setM({ ...m, [k]: e.target.value });
  const nextNo = useMemo(() => (doc?.doc_no ? doc.doc_no : `${docType === 'quotation' ? 'QT' : (p.invoice_prefix || 'INV').toUpperCase()}/…/ (auto)`), [doc, docType, p.invoice_prefix]);

  const save = (submit: boolean) => a.run(async () => {
    if (!lines.length) throw new Error('Add at least one item (type its name in the last row of the items table)');
    if (lines.some((l) => !(Number(l.qty) > 0))) throw new Error('Fill the quantity for every item');
    if (!f.customer_id && !buyer.name.trim()) throw new Error('Missing fields: buyer — write the buyer name (or pick a saved customer)');
    const body: any = {
      ...f, doc_type: docType, submit, items: linesBody(lines), charges: charges.filter((c) => c.label && Number(c.amount) > 0),
      customer_name: f.customer_id ? '' : buyer.name, customer_mobile: f.customer_id ? '' : buyer.mobile, customer_address: f.customer_id ? '' : buyer.address,
      billing_address: buyer.address, save_customer: !f.customer_id && f.save_customer, customer_gstin: buyer.gstin, customer_state: buyer.state,
      delivery_address: sameShip ? '' : ship.address,
      meta: { ...m, bill_contact_person: buyer.contact_person, ...(sameShip ? {} : { ship_name: ship.name, ship_address: ship.address, ship_contact: ship.mobile, ship_gstin: ship.gstin, ship_state: ship.state }) },
    };
    const r = doc ? await api<any>(`/erp/sales/${doc.id}`, { method: 'PATCH', body }) : await api<any>('/erp/sales', { body });
    if (r.notice) alert(r.notice);
    onSaved(r.id); onClose();
  });

  return (
    <Drawer title={doc ? `Edit ${doc.doc_no}` : docType === 'quotation' ? 'New quotation' : 'New bill'} wide onClose={onClose}>
      <ErrorBox msg={a.err} />
      <div className="ie-sheet">
        <div className="ie-title">{docType === 'quotation' ? 'Quotation' : 'Tax Invoice'}</div>
        <table className="ie-grid">
          <tbody>
            <tr><td rowSpan={4} className="ie-left"><CompanyBlock p={p} /></td>
              <Box label="Invoice No."><b>{nextNo}</b></Box>
              <Box label="Dated"><DateInput value={f.doc_date} max={today()} onChange={(e) => setF({ ...f, doc_date: e.target.value })} /></Box></tr>
            <tr><Box label="Delivery Note"><input className="ie-in" value={m.delivery_note} onChange={setMeta('delivery_note')} /></Box>
              <Box label="Mode/Terms of Payment">
                <div className="ie-row2"><select className="ie-in" value={f.payment_mode} onChange={set('payment_mode')}>
                  <option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank">Bank transfer</option><option value="credit">Credit (udhari)</option></select>
                  <input className="ie-in" placeholder="e.g. 30 days" value={m.payment_terms} onChange={setMeta('payment_terms')} /></div>
              </Box></tr>
            <tr><Box label="Reference No. & Date."><div className="ie-row2"><input className="ie-in" value={m.reference_no} onChange={setMeta('reference_no')} /><DateInput value={m.reference_date} onChange={(e) => setM({ ...m, reference_date: e.target.value })} /></div></Box>
              <Box label="Other References"><input className="ie-in" value={m.other_references} onChange={setMeta('other_references')} /></Box></tr>
            <tr><Box label="Buyer's Order No."><input className="ie-in" value={f.buyer_order_no} onChange={set('buyer_order_no')} /></Box>
              <Box label="Dated"><DateInput value={f.buyer_order_date} onChange={(e) => setF({ ...f, buyer_order_date: e.target.value })} /></Box></tr>
            <tr><td rowSpan={4} className="ie-left">
                <div className="ie-lbl between"><span>Consignee (Ship to)</span><label className="ie-same"><input type="checkbox" checked={sameShip} onChange={(e) => setSameShip(e.target.checked)} /> same as Buyer</label></div>
                {sameShip ? <div className="muted" style={{ fontSize: 12 }}>Goods go to the Buyer's address below.</div> : <PartyFields v={ship} set={setShip} />}
              </td>
              <Box label="Dispatch Doc No. (LR / bilty)"><input className="ie-in" value={f.dispatch_doc_no} onChange={set('dispatch_doc_no')} /></Box>
              <Box label="Delivery Note Date"><DateInput value={m.delivery_note_date} onChange={(e) => setM({ ...m, delivery_note_date: e.target.value })} /></Box></tr>
            <tr><Box label="Dispatched through"><input className="ie-in" value={f.transporter} onChange={set('transporter')} placeholder="Transporter / own tempo" /></Box>
              <Box label="Destination"><input className="ie-in" value={f.destination} onChange={set('destination')} /></Box></tr>
            <tr><Box label="e-Way Bill No."><input className="ie-in" value={f.eway_bill_no} onChange={set('eway_bill_no')} /></Box>
              <Box label="Motor Vehicle No."><input className="ie-in" value={f.vehicle_no} onChange={(e) => setF({ ...f, vehicle_no: e.target.value.toUpperCase() })} /></Box></tr>
            <tr><Box label="Terms of Delivery" span={2}><input className="ie-in" value={m.terms_of_delivery} onChange={setMeta('terms_of_delivery')} /></Box></tr>
            <tr><td className="ie-left">
                <div className="ie-lbl">Buyer (Bill to)</div>
                <div className="ie-row2" style={{ gridTemplateColumns: '64px 1fr' }}>
                  <input className="ie-in" placeholder="Code" value={code} onChange={(e) => pickCode(e.target.value)} title="Customer code" />
                  <Select value={f.customer_id} onChange={(v) => { setF({ ...f, customer_id: v }); if (!v) setBuyer(emptyParty); }}
                    options={(customers.data ?? []).map((c) => ({ id: c.id, name: `${c.code ? `#${c.code} ` : ''}${c.business_name || c.name}`, sub: c.mobile, mobile: c.mobile, gstin: c.gstin }))}
                    placeholder="Saved customer — or type a new name below" onCreate={(s) => setNewCust(s)} createWhat="new customer" />
                </div>
                <PartyFields v={buyer} set={setBuyer} readOnlyName={!!f.customer_id} />
                {f.customer_id && <div className="ie-name"><b>{buyer.name}</b>{cust && Number(cust.outstanding) > 0 && <span className="ie-warn"> · due now {rs(cust.outstanding)}</span>}</div>}
                {!f.customer_id && <label className="ie-same"><input type="checkbox" checked={f.save_customer} onChange={(e) => setF({ ...f, save_customer: e.target.checked })} /> save as customer for next time</label>}
              </td>
              <td colSpan={2}>
                <div className="ie-row3">
                  <label><span className="ie-lbl">Price list</span><select className="ie-in" value={f.price_type} onChange={set('price_type')}><option value="retail">Retail</option><option value="wholesale">Wholesale</option><option value="contractor">Contractor</option></select></label>
                  <label><span className="ie-lbl">From godown</span><select className="ie-in" value={f.warehouse_id} onChange={set('warehouse_id')}>{(meta?.warehouses ?? []).map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
                  <label><span className="ie-lbl">Salesman</span><select className="ie-in" value={f.salesman_id} onChange={set('salesman_id')}><option value="">Me</option>{(staff.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
                </div>
                <label className="ie-same" style={{ marginTop: 8 }}><input type="checkbox" checked={f.needs_delivery} onChange={(e) => setF({ ...f, needs_delivery: e.target.checked })} /> 🚚 Home / site delivery</label>
                {f.needs_delivery && (
                  <div className="ie-deliv" data-field="delivery_at">
                    <div className="ie-row3">
                      <label><span className="ie-lbl">Deliver on (date &amp; time) *</span><DateInput withTime value={m.delivery_at ?? ''} onChange={(e) => setM({ ...m, delivery_at: e.target.value })} /></label>
                      <label><span className="ie-lbl">Driver</span><select className="ie-in" value={m.driver_id ?? ''} onChange={(e) => setM({ ...m, driver_id: e.target.value })}>
                        <option value="">Choose later</option>{(staff.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}{u.designation ? ` · ${u.designation}` : ''}</option>)}</select></label>
                      <label><span className="ie-lbl">Vehicle no.</span><input className="ie-in" value={f.vehicle_no} onChange={(e) => setF({ ...f, vehicle_no: e.target.value.toUpperCase() })} /></label>
                    </div>
                    <div className="ie-hint" style={{ color: '#5b4a36' }}>When the bill is finalised the driver gets it on the app with this time → reminder 1 hour before → driver marks Delivered (OTP / photo) → accounts get a message. Late by 1 hour → office is alerted.</div>
                  </div>
                )}
                <input className="ie-in" style={{ marginTop: 6 }} placeholder="Notes (not printed)" value={f.notes} onChange={set('notes')} />
              </td></tr>
          </tbody>
        </table>
        <ItemsGrid lines={lines} setLines={setLines} priceKey={priceKey} stockOf={docType === 'invoice' ? stockOf : undefined} />
        <Totals lines={lines} charges={charges} setCharges={setCharges} interstate={interstate} prevBal={cust ? Number(cust.outstanding || 0) : null} />
        <details className="ie-terms"><summary>Declaration / terms printed on this {docType === 'quotation' ? 'quotation' : 'bill'}</summary>
          <textarea className="ie-in" rows={3} value={f.terms || p.bill_footer_note || p.terms || ''} onChange={set('terms')} /></details>
      </div>
      {newCust !== null && <PartyQuick entity="customers" name={newCust} onClose={() => setNewCust(null)} onSaved={(r) => { setNewCust(null); customers.reload(); setF((x: any) => ({ ...x, customer_id: String(r.id) })); }} />}
      {a.err && <div className="big-error" role="alert" style={{ marginTop: 10 }}>⚠ {a.err}</div>}
      <div className="row" style={{ marginTop: 12, flexWrap: 'wrap', gap: 8 }}>
        <button className="btn ghost" disabled={a.busy} onClick={() => save(false)}>💾 Save as draft (can edit)</button>
        <button className="btn" disabled={a.busy} onClick={() => save(true)}>{docType === 'quotation' ? '✔ Finalise quotation' : '✔ Finalise bill'}</button>
      </div>
      <p className="muted">Draft = still editable (prints as "Invoice"). Final = locked "Tax Invoice"; stock and accounts are updated. Discount above the allowed limit or udhari above the credit limit goes for approval.</p>
    </Drawer>
  );
}

// ───────────────────────── Purchase bill (vendor's invoice) ─────────────────────────
export type PurchaseHead = { vendor_id: any; bill_no: string; bill_date: string; eway_bill_no: string; vehicle_no: string; transporter: string; irn: string; meta: any };
export const emptyPurchaseHead = (vendor_id: any = ''): PurchaseHead => ({ vendor_id, bill_no: '', bill_date: today(), eway_bill_no: '', vehicle_no: '', transporter: '', irn: '', meta: {} });

/** Top half of a purchase bill laid out like the supplier's Tally invoice (supplier block + all header boxes + our company as buyer). */
export function PurchaseHeader({ h, setH, lockVendor, vendorName }: { h: PurchaseHead; setH: (h: PurchaseHead) => void; lockVendor?: boolean; vendorName?: string }) {
  const vendors = useList('vendors');
  const profile = useApi<any>('/erp/business-profile');
  const [adding, setAdding] = useState<string | null>(null);
  const v = (vendors.data ?? []).find((x) => String(x.id) === String(h.vendor_id));
  const m = h.meta ?? {};
  const setM = (k: string) => (e: any) => setH({ ...h, meta: { ...m, [k]: e.target.value } });
  const set = (k: keyof PurchaseHead) => (e: any) => setH({ ...h, [k]: k === 'vehicle_no' ? e.target.value.toUpperCase() : e.target.value });
  return (
    <>
      <table className="ie-grid">
        <tbody>
          <tr><td colSpan={3}><div className="ie-irn">
            <span><span className="ie-lbl">IRN</span><input className="ie-in" value={h.irn} onChange={set('irn')} placeholder="e-Invoice IRN (if printed on the bill)" /></span>
            <span><span className="ie-lbl">Ack No.</span><input className="ie-in" value={m.ack_no ?? ''} onChange={setM('ack_no')} /></span>
            <span><span className="ie-lbl">Ack Date</span><DateInput value={m.ack_date ?? ''} onChange={(e) => setH({ ...h, meta: { ...m, ack_date: e.target.value } })} /></span>
          </div></td></tr>
          <tr><td rowSpan={4} className="ie-left">
              <div className="ie-lbl">Supplier (who sent the bill)</div>
              {lockVendor ? <b className="ie-coname">{vendorName}</b> : <>
                <Select value={h.vendor_id} onChange={(id) => setH({ ...h, vendor_id: id })} options={(vendors.data ?? []).map((x) => ({ id: x.id, name: x.business_name || x.name, sub: x.gstin, mobile: x.mobile, gstin: x.gstin }))}
                  placeholder="Choose supplier — or type to add new" onCreate={(s) => setAdding(s)} createWhat="new vendor" />
              </>}
              {v && <div className="ie-co" style={{ marginTop: 4 }}>
                {String(v.billing_address || v.address || '').split('\n').filter(Boolean).map((l: string, i: number) => <div key={i}>{l}</div>)}
                {v.mobile && <div>Mob : {v.mobile}</div>}{v.gstin && <div>GSTIN/UIN: {v.gstin}</div>}{v.state && <div>State Name : {v.state}</div>}
              </div>}
            </td>
            <Box label="Invoice No. (supplier's)"><input className="ie-in" value={h.bill_no} onChange={set('bill_no')} /></Box>
            <Box label="Dated"><DateInput value={h.bill_date} max={today()} onChange={(e) => setH({ ...h, bill_date: e.target.value })} /></Box></tr>
          <tr><Box label="e-Way Bill No."><input className="ie-in" value={h.eway_bill_no} onChange={set('eway_bill_no')} /></Box>
            <Box label="Mode/Terms of Payment"><input className="ie-in" value={m.payment_terms ?? ''} onChange={setM('payment_terms')} /></Box></tr>
          <tr><Box label="Delivery Note"><input className="ie-in" value={m.delivery_note ?? ''} onChange={setM('delivery_note')} /></Box>
            <Box label="Reference No. & Date."><input className="ie-in" value={m.reference_no ?? ''} onChange={setM('reference_no')} /></Box></tr>
          <tr><Box label={isOff(useMeta().meta, 'purchase_orders') ? "Buyer's Order No." : "Buyer's Order No. (our PO)"}><input className="ie-in" value={m.buyer_order_no ?? ''} onChange={setM('buyer_order_no')} /></Box>
            <Box label="Other References"><input className="ie-in" value={m.other_references ?? ''} onChange={setM('other_references')} /></Box></tr>
          <tr><td rowSpan={4} className="ie-left"><div className="ie-lbl">Consignee / Buyer (us)</div><CompanyBlock p={profile.data ?? {}} /></td>
            <Box label="Dispatch Doc No."><input className="ie-in" value={m.dispatch_doc_no ?? ''} onChange={setM('dispatch_doc_no')} /></Box>
            <Box label="Delivery Note Date"><DateInput value={m.delivery_note_date ?? ''} onChange={(e) => setH({ ...h, meta: { ...m, delivery_note_date: e.target.value } })} /></Box></tr>
          <tr><Box label="Dispatched through"><input className="ie-in" value={h.transporter} onChange={set('transporter')} /></Box>
            <Box label="Destination"><input className="ie-in" value={m.destination ?? ''} onChange={setM('destination')} /></Box></tr>
          <tr><Box label="Bill of Lading/LR-RR No."><input className="ie-in" value={m.lr_no ?? ''} onChange={setM('lr_no')} /></Box>
            <Box label="Motor Vehicle No."><input className="ie-in" value={h.vehicle_no} onChange={set('vehicle_no')} /></Box></tr>
          <tr><Box label="Terms of Delivery" span={2}><input className="ie-in" value={m.terms_of_delivery ?? ''} onChange={setM('terms_of_delivery')} /></Box></tr>
        </tbody>
      </table>
      {adding !== null && <PartyQuick entity="vendors" name={adding} onClose={() => setAdding(null)} onSaved={(r) => { setAdding(null); vendors.reload(); setH({ ...h, vendor_id: String(r.id) }); }} />}
    </>
  );
}

/** Items + totals of a purchase bill without PO (rate incl. tax column, discount %). */
export function PurchaseItems({ lines, setLines, interstate }: { lines: Line[]; setLines: (l: Line[]) => void; interstate?: boolean }) {
  return (
    <>
      <ItemsGrid lines={lines} setLines={setLines} priceKey="purchase_price" purchase />
      <Totals lines={lines} interstate={!!interstate} />
    </>
  );
}
