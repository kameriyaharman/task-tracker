import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { Button, Card, DateField, ErrorText, Input, Screen, T } from '../../components/ui';
import { sqlDate } from '../../lib/format';
import { rs } from '../../lib/erp';

/** Add udhari without a bill: pick a customer (or type a new one), amount, date, pay-by. */
export default function AddDue() {
  const { customer_id, name } = useLocalSearchParams<{ customer_id?: string; name?: string }>();
  const custs = useApi<any[]>(customer_id ? null : '/erp/masters/customers');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<{ id: number; name: string } | null>(customer_id ? { id: Number(customer_id), name: String(name ?? '') } : null);
  const [newName, setNewName] = useState('');
  const [mobile, setMobile] = useState('');
  const [amount, setAmount] = useState('');
  const [dueOn, setDueOn] = useState(sqlDate(new Date()));
  const [payBy, setPayBy] = useState('');
  const [ref, setRef] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = ((custs.data as any)?.data ?? custs.data ?? []) as any[];
  const matches = q.length >= 2 ? list.filter((c) => `${c.name} ${c.business_name ?? ''} ${c.mobile ?? ''}`.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api<any>('/erp/recovery/dues', { body: { customer_id: pick?.id, customer_name: pick ? undefined : newName || q, customer_mobile: mobile, amount, due_on: dueOn, pay_by: payBy || undefined, ref_no: ref, note } });
      router.replace(`/erp/customer/${r.customer_id}`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Screen back title="Add udhari">
      <ErrorText msg={err} />
      <Card>
        {pick ? (
          <View><T muted size={12}>Customer</T><T b size={17}>{pick.name}</T>
            {!customer_id && <Button small variant="ghost" title="Change" onPress={() => setPick(null)} style={{ marginTop: 6 }} />}</View>
        ) : (
          <>
            <Input label="Customer — type name or mobile" value={q} onChangeText={setQ} />
            {matches.map((c) => <Button key={c.id} small variant="ghost" title={`${c.business_name || c.name}${c.mobile ? ` · ${c.mobile}` : ''}`} onPress={() => setPick({ id: c.id, name: c.business_name || c.name })} style={{ marginBottom: 4 }} />)}
            {q.length >= 2 && <>
              <T muted size={12} style={{ marginTop: 6 }}>Not in the list? It will be saved as a new customer:</T>
              <Input label="New customer name" value={newName || q} onChangeText={setNewName} />
              <Input label="Mobile" keyboardType="phone-pad" value={mobile} onChangeText={setMobile} />
            </>}
          </>
        )}
        <Input label="Amount due (₹)" keyboardType="numeric" value={amount} onChangeText={setAmount} />
        <DateField label="Date of sale / due" value={dueOn} onChange={setDueOn} />
        <DateField label="Customer will pay by (optional)" value={payBy} onChange={setPayBy} />
        <Input label="Bill / reference no. (optional)" value={ref} onChangeText={setRef} />
        <Input label="Note (optional)" value={note} onChangeText={setNote} />
        <Button title={`Save udhari${Number(amount) > 0 ? ` ${rs(amount)}` : ''}`} loading={busy} disabled={!(Number(amount) > 0) || (!pick && (newName || q).trim().length < 2)} onPress={save} style={{ marginTop: 6 }} />
      </Card>
    </Screen>
  );
}
