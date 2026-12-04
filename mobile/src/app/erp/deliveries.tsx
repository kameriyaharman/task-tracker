import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useApi } from '../../lib/hooks';
import { Card, Chips, Empty, Loading, Row, Screen, T } from '../../components/ui';
import { St, rs } from '../../lib/erp';

const when = (s: string) => {
  const d = new Date(s.replace(' ', 'T')); const t = new Date(); const tm = new Date(Date.now() + 864e5);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const day = same(d, t) ? 'Today' : same(d, tm) ? 'Tomorrow' : `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
  return `${day} ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
};

export default function MyDeliveries() {
  const [status, setStatus] = useState<'open' | 'delivered' | ''>('open');
  const { data, loading, reload } = useApi<any[]>('/erp/deliveries', { status, mine: 1 });
  return (
    <Screen back title="My deliveries" refreshing={loading} onRefresh={reload}>
      <Chips items={[['open', 'To deliver'], ['delivered', 'Done'], ['', 'All']]} value={status} onChange={setStatus} />
      <View style={{ height: 10 }} />
      {!data ? <Loading /> : data.length ? data.map((d) => (
        <Card key={d.id} style={{ marginBottom: 10 }} onPress={() => router.push(`/erp/delivery/${d.id}`)}>
          <Row><T b style={{ flex: 1 }}>{d.customer_name ?? 'Customer'}</T><St s={d.status} /></Row>
          {d.scheduled_at && <T b size={15} style={{ color: ['pending', 'packed', 'dispatched'].includes(d.status) && new Date(d.scheduled_at.replace(' ', 'T')) < new Date() ? '#C62828' : '#1D4ED8', marginTop: 2 }}>📅 {when(d.scheduled_at)}</T>}
          <T muted>{d.address ?? 'No address'}</T>
          <T muted size={12}>{d.delivery_no} · bill {d.invoice_no}{d.payment_mode !== 'credit' && Number(d.paid_amount) < Number(d.invoice_total) ? ` · collect ${rs(Number(d.invoice_total) - Number(d.paid_amount))}` : ''}</T>
        </Card>
      )) : <Empty text="No deliveries" />}
    </Screen>
  );
}
