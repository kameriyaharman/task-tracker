<?php
namespace App\Controllers\Erp;

use App\Core\{Db, HttpError};
use App\Services\Erp\{Docs, Ledger};
use App\Services\Notifier;

/** Udhari recovery: follow-ups, payment promises (auto task), disputes, escalation. */
final class RecoveryController extends Base
{
    /** GET /erp/recovery?customer_id= — follow-up history */
    public function index(): array
    {
        $this->need('recovery');
        $where = ['f.company_id = ?']; $p = [$this->cid];
        if ($c = $this->q('customer_id')) { $where[] = 'f.customer_id = ?'; $p[] = (int) $c; }
        if ($this->q('mine')) { $where[] = 'f.assigned_to = ?'; $p[] = $this->uid(); }
        if ($this->q('promises')) { $where[] = "f.outcome = 'promise' AND f.promise_date >= CURDATE() - INTERVAL 7 DAY"; }
        return Db::all('SELECT f.*, c.name AS customer_name, c.mobile, u.name AS by_name, a.name AS assigned_name FROM recovery_followups f
                          JOIN customers c ON c.id = f.customer_id LEFT JOIN users u ON u.id = f.created_by LEFT JOIN users a ON a.id = f.assigned_to
                         WHERE ' . implode(' AND ', $where) . ' ORDER BY f.id DESC LIMIT 500', $p);
    }

    /** GET /erp/recovery/my — customers assigned to me with dues (for the app) */
    public function mine(): array
    {
        $this->need('recovery');
        $where = $this->user['role'] === 'employee' ? 'AND (c.recovery_user_id = ? OR c.recovery_user_id IS NULL)' : '';
        $p = $this->user['role'] === 'employee' ? [$this->cid, $this->uid()] : [$this->cid];
        $out = [];
        foreach (Db::all("SELECT c.* FROM customers c WHERE c.company_id = ? AND c.is_active = 1 $where", $p) as $c) {
            $bal = Ledger::customerOutstanding($this->cid, (int) $c['id']);
            if ($bal < 0.5) continue;
            $c['outstanding'] = $bal;
            $c['oldest_due'] = Db::value("SELECT MIN(d) FROM (SELECT MIN(due_date) AS d FROM sales_docs WHERE customer_id = ? AND doc_type = 'invoice' AND status = 'final' AND paid_amount < total
                                           UNION ALL SELECT MIN(COALESCE(pay_by, due_on)) FROM customer_dues WHERE customer_id = ? AND status = 'active') x", [$c['id'], $c['id']]);
            $c['last_followup'] = Db::one('SELECT outcome, promise_date, promise_amount, note, created_at FROM recovery_followups WHERE customer_id = ? ORDER BY id DESC LIMIT 1', [$c['id']]);
            $out[] = $c;
        }
        usort($out, fn($a, $b) => strcmp((string) $a['oldest_due'], (string) $b['oldest_due']) ?: $b['outstanding'] <=> $a['outstanding']);
        return $out;
    }

    /** GET /erp/recovery/dues?customer_id= — udhari added by hand */
    public function dues(): array
    {
        $this->need('recovery');
        $where = ["d.company_id = ?", "d.status = 'active'"]; $p = [$this->cid];
        if ($c = $this->q('customer_id')) { $where[] = 'd.customer_id = ?'; $p[] = (int) $c; }
        return Db::all('SELECT d.*, c.name AS customer_name, c.mobile, u.name AS by_name FROM customer_dues d JOIN customers c ON c.id = d.customer_id
                          LEFT JOIN users u ON u.id = d.created_by WHERE ' . implode(' AND ', $where) . ' ORDER BY d.due_on DESC, d.id DESC LIMIT 500', $p);
    }

    /**
     * POST /erp/recovery/dues {customer_id | customer_name + customer_mobile, amount, due_on?, pay_by?, ref_no?, note?}
     * Add udhari without a bill (billing is done outside the app). New customers are created on the spot.
     */
    public function addDue(): array
    {
        $this->need('recovery', true);
        $amount = round((float) $this->req->input('amount'), 2);
        if ($amount <= 0) throw HttpError::badRequest('Missing fields: amount — how much is due?');
        $cid = $this->req->int('customer_id');
        if ($cid) {
            if (!Db::value('SELECT 1 FROM customers WHERE id = ? AND company_id = ?', [$cid, $this->cid])) throw HttpError::badRequest('Unknown customer');
        } else {
            $name = trim((string) $this->req->input('customer_name'));
            $mobile = preg_replace('/\D/', '', (string) $this->req->input('customer_mobile'));
            if ($name === '') throw HttpError::badRequest('Missing fields: customer_id — choose the customer or type a new name');
            $cid = $mobile ? (int) Db::value('SELECT id FROM customers WHERE company_id = ? AND mobile = ?', [$this->cid, $mobile]) : 0;
            if (!$cid) $cid = Db::insert('customers', ['company_id' => $this->cid, 'name' => mb_substr($name, 0, 150), 'mobile' => $mobile ?: null, 'type' => 'retail']);
        }
        $dueOn = $this->req->input('due_on') ?: date('Y-m-d');
        if (strtotime($dueOn) > time() + 86400) throw HttpError::badRequest('Missing fields: due_on — date cannot be in the future');
        $payBy = $this->req->input('pay_by') ?: null;
        $id = Db::insert('customer_dues', ['company_id' => $this->cid, 'customer_id' => $cid, 'amount' => $amount, 'due_on' => date('Y-m-d', strtotime($dueOn)),
            'pay_by' => $payBy ? date('Y-m-d', strtotime($payBy)) : null, 'ref_no' => mb_substr(trim((string) $this->req->input('ref_no')), 0, 60) ?: null,
            'note' => mb_substr(trim((string) $this->req->input('note')), 0, 400) ?: null, 'created_by' => $this->uid()]);
        if ($assign = $this->req->int('recovery_user_id')) Db::exec('UPDATE customers SET recovery_user_id = ? WHERE id = ? AND company_id = ?', [$assign, $cid, $this->cid]);
        \App\Services\Erp\Audit::log($this->cid, $this->uid(), 'customer_due', $id, 'created', ['amount' => $amount, 'customer_id' => $cid]);
        $row = Db::one('SELECT d.*, c.name AS customer_name FROM customer_dues d JOIN customers c ON c.id = d.customer_id WHERE d.id = ?', [$id]);
        $row['outstanding'] = Ledger::customerOutstanding($this->cid, $cid);
        return $row;
    }

    /** DELETE /erp/recovery/dues/{id} — cancel a wrong entry (boss / manager / accounts) */
    public function cancelDue(): array
    {
        $this->need('recovery', true);
        if ($this->user['role'] === 'employee' && !\App\Services\Erp\Perm::can($this->user, 'accounts', true)) throw HttpError::forbidden('Only the boss, a manager or accounts can cancel an udhari entry');
        $d = Db::one("SELECT * FROM customer_dues WHERE id = ? AND company_id = ? AND status = 'active'", [$this->param('id'), $this->cid]);
        if (!$d) throw HttpError::notFound();
        Db::exec("UPDATE customer_dues SET status = 'cancelled', cancelled_by = ? WHERE id = ?", [$this->uid(), $d['id']]);
        \App\Services\Erp\Audit::log($this->cid, $this->uid(), 'customer_due', (int) $d['id'], 'cancelled', ['amount' => $d['amount']]);
        return ['ok' => true];
    }

    /** POST /erp/recovery {customer_id, outcome, promise_date?, promise_amount?, note, assigned_to?} */
    public function store(): array
    {
        $this->need('recovery', true);
        $in = $this->req->require(['customer_id', 'outcome']);
        $c = Db::one('SELECT * FROM customers WHERE id = ? AND company_id = ?', [(int) $in['customer_id'], $this->cid]);
        if (!$c) throw HttpError::badRequest('Unknown customer');
        $outcome = in_array($in['outcome'], ['called', 'promise', 'dispute', 'no_response', 'note'], true) ? $in['outcome'] : 'note';
        if ($outcome === 'promise' && !$this->req->input('promise_date')) throw HttpError::badRequest('Promise date is required');
        $assign = $this->req->int('assigned_to') ?: ((int) $c['recovery_user_id'] ?: $this->uid());
        $id = Db::insert('recovery_followups', ['company_id' => $this->cid, 'customer_id' => $c['id'], 'assigned_to' => $assign, 'outcome' => $outcome,
            'promise_date' => $outcome === 'promise' ? $this->req->input('promise_date') : null,
            'promise_amount' => $outcome === 'promise' ? (float) $this->req->input('promise_amount', 0) : null,
            'note' => $this->req->input('note'), 'created_by' => $this->uid()]);
        if ($outcome === 'promise') Docs::promiseTask($this->cid, $id, $this->uid());
        // Dispute / no response → managers are told (escalation to manager → boss review)
        if (in_array($outcome, ['dispute', 'no_response'], true)) {
            foreach (Db::all("SELECT id FROM users WHERE company_id = ? AND role IN ('manager','owner') AND is_active = 1 AND id <> ?", [$this->cid, $this->uid()]) as $u) {
                Notifier::notify($this->cid, (int) $u['id'], 'recovery_' . $outcome, ($outcome === 'dispute' ? 'Payment dispute: ' : 'No response: ') . $c['name'],
                    '₹' . number_format(Ledger::customerOutstanding($this->cid, (int) $c['id'])) . ' due · ' . $this->req->input('note'), 'customer', (int) $c['id']);
            }
        }
        return Db::one('SELECT * FROM recovery_followups WHERE id = ?', [$id]);
    }
}
