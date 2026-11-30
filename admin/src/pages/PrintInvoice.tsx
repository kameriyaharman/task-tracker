import { useParams } from 'react-router-dom';
import { useApi } from '../hooks';
import { InvoiceSheet } from '../erp/InvoiceSheet';
import { ErrorBox, Loading } from '../ui';

/** /print/sales/:id — the bill as a printable A4 sheet (opens print dialog by itself). */
export default function PrintInvoice() {
  const { id } = useParams();
  const doc = useApi<any>(`/erp/sales/${id}`);
  const auto = new URLSearchParams(window.location.search).get('print') === '1';
  return (
    <div className="inv-page">
      <div className="inv-bar">
        <button className="btn ghost" onClick={() => window.close()}>Close</button>
        <button className="btn" onClick={() => window.print()}>🖨 Print / Save PDF</button>
      </div>
      <ErrorBox msg={doc.error} />
      {!doc.data ? <Loading /> : <InvoiceSheet d={doc.data} onReady={() => auto && setTimeout(() => window.print(), 300)} />}
    </div>
  );
}
