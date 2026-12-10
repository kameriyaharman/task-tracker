import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { dmy } from '../format';

/** Indian number to words: 15316 → "Fifteen Thousand Three Hundred Sixteen" */
export function inWords(n: number): string {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (x: number) => (x < 20 ? a[x] : `${b[Math.floor(x / 10)]}${x % 10 ? ' ' + a[x % 10] : ''}`);
  const three = (x: number) => [x >= 100 ? `${a[Math.floor(x / 100)]} Hundred` : '', two(x % 100)].filter(Boolean).join(' ');
  const parts: string[] = [];
  let x = Math.floor(Math.abs(n));
  const crore = Math.floor(x / 1e7); x %= 1e7;
  const lakh = Math.floor(x / 1e5); x %= 1e5;
  const th = Math.floor(x / 1e3); x %= 1e3;
  if (crore) parts.push(`${inWords(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (th) parts.push(`${two(th)} Thousand`);
  if (x) parts.push(three(x));
  return parts.join(' ') || 'Zero';
}
const rupeesWords = (v: number) => {
  const r = Math.floor(Math.abs(v) + 1e-9), p = Math.round((Math.abs(v) - r) * 100);
  return `INR ${inWords(r)}${p ? ` and ${inWords(p)} paise` : ''} Only`;
};
const m2 = (v: any) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const q2 = (v: any) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const lines = (s?: string | null) => String(s || '').split(/\n/).map((x) => x.trim()).filter(Boolean);

/**
 * Tax invoice laid out like the Tally invoice the shop already uses
 * (company + bill details box, consignee / buyer, items with HSN & discount, GST, HSN summary,
 * amount in words, balance, bank details, Scan-to-pay QR, declaration, signatory).
 */
export function InvoiceSheet({ d, onReady }: { d: any; onReady?: () => void }) {
  const p = d.profile ?? {};
  const legal = p.legal_name || p.display_name || d.company?.name || 'Keshav Home Solution';
  const items: any[] = d.items ?? [];
  const charges: any[] = d.charges ?? [];
  const inter = !!(p.state && d.party_state && String(p.state).trim().toLowerCase() !== String(d.party_state).trim().toLowerCase());
  const rows = items.map((i) => {
    const gross = Number(i.qty) * Number(i.rate);
    const disc = Math.min(gross, (gross * Number(i.discount_pct || 0)) / 100 + Number(i.discount_amt || 0));
    const taxable = gross - disc;
    return { ...i, gross, disc, taxable, tax: (taxable * Number(i.gst_rate || 0)) / 100 };
  });
  const taxableTotal = rows.reduce((s, r) => s + r.taxable, 0);
  const taxTotal = Number(d.tax ?? rows.reduce((s, r) => s + r.tax, 0));
  const chargesTotal = charges.reduce((s, c) => s + Number(c.amount || 0), 0);
  const total = Number(d.total);
  const roundOff = Math.round((total - (taxableTotal + taxTotal + chargesTotal)) * 100) / 100;
  // HSN summary
  const hsn: Record<string, { hsn: string; rate: number; taxable: number; tax: number }> = {};
  rows.forEach((r) => { const k = `${r.hsn || '—'}|${r.gst_rate}`; hsn[k] = hsn[k] ?? { hsn: r.hsn || '—', rate: Number(r.gst_rate || 0), taxable: 0, tax: 0 }; hsn[k].taxable += r.taxable; hsn[k].tax += r.tax; });
  const hsnRows = Object.values(hsn);
  const qtyByUnit = rows.reduce((m: Record<string, number>, r) => ({ ...m, [String(r.unit || '').toUpperCase()]: (m[String(r.unit || '').toUpperCase()] ?? 0) + Number(r.qty) }), {});
  const qtyTotal = Object.entries(qtyByUnit).map(([u, n]) => `${q2(n)} ${u}`).join(', ');
  // balance (customer ledger)
  const final = !['draft', 'rejected', 'cancelled'].includes(d.status);
  const unpaid = total - Number(d.paid_amount || 0);
  const out = d.customer_outstanding != null ? Number(d.customer_outstanding) : null;
  const current = out == null ? null : final ? out : out + unpaid;
  const previous = current == null ? null : current - unpaid;
  const title = d.doc_type === 'quotation' ? 'Quotation' : final ? 'Tax Invoice' : 'Invoice';
  const [qr, setQr] = useState('');
  useEffect(() => {
    if (!p.upi_id || d.doc_type === 'quotation' || unpaid <= 0) { onReady?.(); return; }
    const url = `upi://pay?pa=${encodeURIComponent(p.upi_id)}&pn=${encodeURIComponent(legal)}&am=${unpaid.toFixed(2)}&cu=INR&tn=${encodeURIComponent(d.doc_no)}`;
    QRCode.toDataURL(url, { margin: 1, width: 220 }).then(setQr).catch(() => {}).finally(() => setTimeout(() => onReady?.(), 50));
  }, [p.upi_id, d.doc_no]); // eslint-disable-line
  const mt = d.meta ?? {};
  const party = d.party_business || d.party_name || d.customer_name || 'Cash';
  const billTo = lines(d.party_address || d.billing_address || d.customer_address);
  const shipTo = mt.ship_address ? lines(mt.ship_address) : d.needs_delivery && d.delivery_address ? lines(d.delivery_address) : billTo;
  const contact = [d.party_mobile || d.customer_mobile, d.party_whatsapp].filter((x, i, arr) => x && arr.indexOf(x) === i).join(' , ');
  const PartyBlock = ({ label, addr, ship }: { label: string; addr: string[]; ship?: boolean }) => {
    const s = ship && (mt.ship_name || mt.ship_address);
    const nm = s ? (mt.ship_name || party) : party;
    const ph = s ? (mt.ship_contact || '') : contact;
    const gst = s ? mt.ship_gstin : d.party_gstin;
    const st = s ? mt.ship_state : d.party_state;
    return (
      <div className="inv-party">
        <div className="inv-lbl">{label}</div>
        <b>{String(nm).toUpperCase()}</b>
        {addr.map((l, i) => <div key={i}>{l.toUpperCase()}</div>)}
        {!s && mt.bill_contact_person && <div>CONT PERSON : {String(mt.bill_contact_person).toUpperCase()}</div>}
        {ph && <div>CONT NO : {ph}</div>}
        {gst && <div><span className="inv-k">GSTIN/UIN</span>: {gst}</div>}
        {!s && d.party_pan && <div><span className="inv-k">PAN/IT No</span>: {d.party_pan}</div>}
        {st && <div><span className="inv-k">State Name</span>: {st}</div>}
      </div>
    );
  };
  const Cell = ({ k, v }: { k: string; v?: any }) => <td><div className="inv-lbl">{k}</div><b>{v || ' '}</b></td>;
  return (
    <div className="inv-sheet">
      <div className="inv-title">{title}</div>
      <table className="inv-grid">
        <tbody>
          <tr>
            <td rowSpan={4} className="inv-co">
              <b className="inv-coname">{legal.toUpperCase()}</b>
              {lines(p.address).map((l, i) => <div key={i}>{l.toUpperCase()}</div>)}
              {p.phone && <div>CONT NO : {p.phone}</div>}
              {p.gstin && <div>GSTIN/UIN: {p.gstin}</div>}
              {p.state && <div>State Name : {p.state}{p.state_code ? `, Code : ${p.state_code}` : ''}</div>}
              {p.email && <div>E-Mail : {p.email}</div>}
            </td>
            <Cell k="Invoice No." v={d.doc_no} /><Cell k="Dated" v={dmy(d.doc_date)} />
          </tr>
          <tr><Cell k="Delivery Note" v={mt.delivery_note} /><Cell k="Mode/Terms of Payment" v={d.payment_mode === 'credit' ? `Credit${d.due_date ? ` · due ${dmy(d.due_date)}` : ''}` : String(d.payment_mode || '').toUpperCase() + (mt.payment_terms ? ` · ${mt.payment_terms}` : '')} /></tr>
          <tr><Cell k="Reference No. & Date." v={[mt.reference_no, mt.reference_date ? dmy(mt.reference_date) : ''].filter(Boolean).join(' dt. ')} /><Cell k="Other References" v={mt.other_references || (d.salesman_name ? `Salesman: ${d.salesman_name}` : '')} /></tr>
          <tr><Cell k="Buyer's Order No." v={d.buyer_order_no} /><Cell k="Dated" v={d.buyer_order_date ? dmy(d.buyer_order_date) : ''} /></tr>
          <tr>
            <td rowSpan={4}><PartyBlock label="Consignee (Ship to)" addr={shipTo} ship /></td>
            <Cell k="Dispatch Doc No." v={d.dispatch_doc_no} /><Cell k="Delivery Note Date" v={mt.delivery_note_date ? dmy(mt.delivery_note_date) : ''} />
          </tr>
          <tr><Cell k="Dispatched through" v={d.transporter} /><Cell k="Destination" v={d.destination} /></tr>
          <tr><Cell k="e-Way Bill No." v={d.eway_bill_no} /><Cell k="Motor Vehicle No." v={d.vehicle_no} /></tr>
          <tr><td colSpan={2}><div className="inv-lbl">Terms of Delivery</div>{mt.terms_of_delivery || (d.needs_delivery ? 'Delivery to site' : '')}</td></tr>
          <tr><td><PartyBlock label="Buyer (Bill to)" addr={billTo} /></td><td colSpan={2} /></tr>
        </tbody>
      </table>
      <table className="inv-items">
        <thead>
          <tr><th style={{ width: 28 }}>Sl No.</th><th>Description of Goods</th><th>HSN/SAC</th><th>Quantity</th><th>Rate</th><th>per</th><th>Disc. %</th><th>Disc Amt</th><th>Amount</th></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id ?? i} className="inv-line">
              <td className="c">{i + 1}</td>
              <td><b>{r.product_name}</b></td>
              <td>{r.hsn || ''}</td>
              <td className="r"><b>{q2(r.qty)} {String(r.unit || '').toUpperCase()}</b></td>
              <td className="r">{m2(r.rate)}</td>
              <td>{String(r.unit || '').toUpperCase()}</td>
              <td className="r">{Number(r.discount_pct) ? `${Number(r.discount_pct)} %` : ''}</td>
              <td className="r">{Number(r.discount_amt) ? m2(r.discount_amt) : ''}</td>
              <td className="r"><b>{m2(r.taxable)}</b></td>
            </tr>
          ))}
          <tr className="inv-sub"><td /><td /><td /><td /><td /><td /><td /><td /><td className="r inv-topline">{m2(taxableTotal)}</td></tr>
          {inter ? (
            <tr className="inv-tax"><td /><td className="r"><b>IGST</b></td><td /><td /><td /><td /><td /><td /><td className="r"><b>{m2(taxTotal)}</b></td></tr>
          ) : (<>
            <tr className="inv-tax"><td /><td className="r"><b>CGST</b></td><td /><td /><td /><td /><td /><td /><td className="r"><b>{m2(taxTotal / 2)}</b></td></tr>
            <tr className="inv-tax"><td /><td className="r"><b>SGST</b></td><td /><td /><td /><td /><td /><td /><td className="r"><b>{m2(taxTotal / 2)}</b></td></tr>
          </>)}
          {charges.map((c, i) => <tr key={`c${i}`} className="inv-tax"><td /><td className="r"><b>{c.label}</b></td><td /><td /><td /><td /><td /><td /><td className="r"><b>{m2(c.amount)}</b></td></tr>)}
          {Math.abs(roundOff) >= 0.01 && <tr className="inv-tax"><td /><td><i>Less :</i> <b style={{ float: 'right' }}>ROUND OFF</b></td><td /><td /><td /><td /><td /><td /><td className="r"><b>{roundOff < 0 ? `(-)${m2(-roundOff)}` : m2(roundOff)}</b></td></tr>}
          <tr className="inv-fill"><td /><td /><td /><td /><td /><td /><td /><td /><td /></tr>
          <tr className="inv-total"><td /><td className="r">Total</td><td /><td className="r"><b>{qtyTotal}</b></td><td /><td /><td /><td /><td className="r"><b>₹ {m2(total)}</b></td></tr>
        </tbody>
      </table>
      <CostStrip gross={rows.reduce((s, r) => s + r.gross, 0)} disc={rows.reduce((s, r) => s + r.disc, 0)} taxable={taxableTotal} tax={taxTotal} inter={inter} charges={chargesTotal} roundOff={roundOff} total={total} />
      <table className="inv-grid">
        <tbody>
          <tr>
            <td><div className="inv-lbl">Amount Chargeable (in words)</div><b>{rupeesWords(total)}</b></td>
            <td style={{ width: '38%' }}>
              <div className="r inv-lbl">E. & O.E</div>
              {current != null && <>
                <div className="between2"><span>Previous Balance:</span><b>{previous ? `₹ ${m2(Math.abs(previous))} ${previous > 0 ? 'Dr' : 'Cr'}` : ''}</b></div>
                <div className="between2"><span>Current Balance:</span><b>₹ {m2(Math.abs(current))} {current >= 0 ? 'Dr' : 'Cr'}</b></div>
              </>}
            </td>
          </tr>
        </tbody>
      </table>
      <table className="inv-hsn">
        <thead>
          <tr><th rowSpan={2}>HSN/SAC</th><th rowSpan={2}>Taxable Value</th>
            {inter ? <th colSpan={2}>IGST</th> : <><th colSpan={2}>CGST</th><th colSpan={2}>SGST/UTGST</th></>}<th rowSpan={2}>Total Tax Amount</th></tr>
          <tr>{inter ? <><th>Rate</th><th>Amount</th></> : <><th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th></>}</tr>
        </thead>
        <tbody>
          {hsnRows.map((h) => (
            <tr key={`${h.hsn}${h.rate}`}>
              <td>{h.hsn}</td><td className="r">{m2(h.taxable)}</td>
              {inter ? <><td className="r">{h.rate}%</td><td className="r">{m2(h.tax)}</td></>
                : <><td className="r">{h.rate / 2}%</td><td className="r">{m2(h.tax / 2)}</td><td className="r">{h.rate / 2}%</td><td className="r">{m2(h.tax / 2)}</td></>}
              <td className="r">{m2(h.tax)}</td>
            </tr>
          ))}
          <tr className="inv-total"><td className="r">Total</td><td className="r">{m2(taxableTotal)}</td>
            {inter ? <><td /><td className="r">{m2(taxTotal)}</td></> : <><td /><td className="r">{m2(taxTotal / 2)}</td><td /><td className="r">{m2(taxTotal / 2)}</td></>}
            <td className="r">{m2(taxTotal)}</td></tr>
        </tbody>
      </table>
      <div className="inv-words">Tax Amount (in words) : <b>{rupeesWords(taxTotal)}</b></div>
      <table className="inv-grid inv-foot">
        <tbody>
          <tr>
            <td style={{ width: '55%' }}>
              <div className="inv-scan">
                {qr && <div className="c"><img src={qr} alt="UPI QR" /><div className="inv-lbl">Scan to pay</div></div>}
                <div>
                  <u>Declaration</u>
                  <div>{p.declaration || 'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.'}</div>
                  {(p.bill_footer_note || d.terms) && <div style={{ marginTop: 6, whiteSpace: 'pre-line' }}>{p.bill_footer_note || d.terms}</div>}
                </div>
              </div>
            </td>
            <td>
              {(p.bank_name || p.account_no) && <>
                <div>Company's Bank Details</div>
                {p.account_holder && <div><span className="inv-k">A/c Holder's Name</span>: <b>{p.account_holder}</b></div>}
                {p.bank_name && <div><span className="inv-k">Bank Name</span>: <b>{p.bank_name}</b></div>}
                {p.account_no && <div><span className="inv-k">A/c No.</span>: <b>{p.account_no}</b></div>}
                {p.ifsc && <div><span className="inv-k">Branch &amp; IFS Code</span>: <b>{p.ifsc}</b></div>}
                {p.upi_id && <div><span className="inv-k">UPI</span>: <b>{p.upi_id}</b></div>}
              </>}
              <div className="inv-sign">
                <b>for {legal.toUpperCase()}</b>
                <div className="inv-signline">Authorised Signatory</div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <div className="inv-juris">{p.jurisdiction ? `SUBJECT TO ${String(p.jurisdiction).toUpperCase()} JURISDICTION` : ''}<br />This is a Computer Generated Invoice</div>
    </div>
  );
}


/** Bill cost breakdown in one line: Gross − Discount = Taxable + CGST + SGST (or IGST) + Charges ± Round off = Total */
export function CostStrip({ gross, disc, taxable, tax, inter, charges, roundOff, total, screen }: { gross: number; disc: number; taxable: number; tax: number; inter: boolean; charges: number; roundOff: number; total: number; screen?: boolean }) {
  const f = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cols: [string, string, number][] = [['', 'Gross amount', gross]];
  if (disc > 0.004) cols.push(['−', 'Discount', disc]);
  if (disc > 0.004) cols.push(['=', 'Taxable value', taxable]);
  if (inter) cols.push(['+', 'IGST', tax]); else { cols.push(['+', 'CGST', tax / 2]); cols.push(['+', 'SGST', tax / 2]); }
  if (charges > 0.004) cols.push(['+', 'Other charges', charges]);
  if (Math.abs(roundOff) >= 0.01) cols.push([roundOff < 0 ? '−' : '+', 'Round off', Math.abs(roundOff)]);
  cols.push(['=', 'Total', total]);
  return (
    <table className={screen ? 'cost-strip screen' : 'cost-strip'}>
      <tbody>
        <tr>{cols.map(([op, l], i) => <th key={i}>{op && <span className="cs-op">{op}</span>}{l}</th>)}</tr>
        <tr>{cols.map(([, l, v], i) => <td key={i} className={l === 'Total' ? 'cs-total' : ''}>₹ {f(v)}</td>)}</tr>
      </tbody>
    </table>
  );
}
