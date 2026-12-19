<?php
namespace App\Services;

use App\Core\Db;

/** Company task settings kept in companies.erp_settings: default due window, approval for staff-created tasks, escalation chain. */
final class TaskRules
{
    public const TARGETS = ['manager' => "Person's manager", 'dept_head' => 'Department head', 'owner' => 'Boss (owner)', 'assigner' => 'Who assigned it'];

    public static function get(int $cid): array
    {
        $s = json_decode((string) Db::value('SELECT erp_settings FROM companies WHERE id = ?', [$cid]), true) ?: [];
        return [
            'default_due_hours' => (int) ($s['default_due_hours'] ?? 4),
            'task_approval' => (bool) ($s['task_approval'] ?? true),
            'escalation' => $s['task_escalation'] ?? [
                ['after_hours' => 2, 'to' => 'manager'],
                ['after_hours' => 24, 'to' => 'dept_head'],
                ['after_hours' => 48, 'to' => 'owner'],
            ],
            // first escalation N hours after the deadline, by priority (urgent: 0 = as soon as it is late)
            'priority_hours' => array_merge(self::PRIORITY_HOURS, array_map('floatval', (array) ($s['task_escalation_priority'] ?? []))),
        ];
    }

    public const PRIORITY_HOURS = ['urgent' => 0, 'high' => 2, 'medium' => 4, 'low' => 8];

    /**
     * Hours after the deadline at which each escalation level fires, for one priority.
     * Level 1 at the priority's hours; later levels keep the chain's gaps (urgent: every 1 hour).
     */
    public static function thresholds(array $rules, string $priority): array
    {
        $lv = $rules['escalation'];
        if (!$lv) return [];
        $first = (float) ($rules['priority_hours'][$priority] ?? $rules['priority_hours']['medium'] ?? 4);
        $base = (float) $lv[0]['after_hours'];
        $out = [];
        foreach ($lv as $i => $l) $out[] = $priority === 'urgent' ? $first + $i : $first + ((float) $l['after_hours'] - $base);
        return $out;
    }

    private static array $cache = [];
    public static function cached(int $cid): array { return self::$cache[$cid] ??= self::get($cid); }

    public static function save(int $cid, array $in): array
    {
        $s = json_decode((string) Db::value('SELECT erp_settings FROM companies WHERE id = ?', [$cid]), true) ?: [];
        if (isset($in['default_due_hours'])) $s['default_due_hours'] = max(1, min(72, (int) $in['default_due_hours']));
        if (isset($in['task_approval'])) $s['task_approval'] = (bool) $in['task_approval'];
        if (isset($in['escalation']) && is_array($in['escalation'])) {
            $lv = [];
            foreach (array_slice($in['escalation'], 0, 4) as $l) {
                $to = (string) ($l['to'] ?? '');
                if (!isset(self::TARGETS[$to]) && !preg_match('/^user:\d+$/', $to)) continue;
                $lv[] = ['after_hours' => max(1, (int) ($l['after_hours'] ?? 24)), 'to' => $to];
            }
            usort($lv, fn($a, $b) => $a['after_hours'] <=> $b['after_hours']);
            $s['task_escalation'] = $lv;
        }
        if (isset($in['priority_hours']) && is_array($in['priority_hours'])) {
            $ph = [];
            foreach (self::PRIORITY_HOURS as $k => $def) $ph[$k] = max(0, min(240, round((float) ($in['priority_hours'][$k] ?? $def), 2)));
            $s['task_escalation_priority'] = $ph;
        }
        Db::exec('UPDATE companies SET erp_settings = ? WHERE id = ?', [json_encode($s), $cid]);
        unset(self::$cache[$cid]);
        return self::get($cid);
    }

    /** Who is the escalation target for a task at a given level target type. */
    public static function resolve(array $t, string $to): array
    {
        $cid = (int) $t['company_id'];
        $u = Db::one('SELECT manager_id, department_id FROM users WHERE id = ?', [$t['assigned_to']]) ?: [];
        switch (true) {
            case $to === 'manager': $ids = [$u['manager_id'] ?? null]; break;
            case $to === 'dept_head':
                $ids = [Db::value('SELECT head_user_id FROM departments WHERE id = ?', [$t['department_id'] ?: ($u['department_id'] ?? 0)])];
                break;
            case $to === 'owner': $ids = array_column(Db::all("SELECT id FROM users WHERE company_id = ? AND role = 'owner' AND is_active = 1", [$cid]), 'id'); break;
            case $to === 'assigner': $ids = [$t['assigned_by']]; break;
            default: $ids = [(int) substr($to, 5)];
        }
        $ids = array_values(array_unique(array_filter(array_map('intval', $ids), fn($i) => $i && $i !== (int) $t['assigned_to'])));
        // nobody at this level (e.g. no manager set) → the boss
        if (!$ids) $ids = array_map('intval', array_column(Db::all("SELECT id FROM users WHERE company_id = ? AND role = 'owner' AND is_active = 1", [$cid]), 'id'));
        return $ids;
    }

    /** Who approves a task request made by $creator: their manager → department head → boss. Plus deputies. */
    public static function approverFor(array $creator): int
    {
        $cid = (int) $creator['company_id'];
        if (!empty($creator['manager_id'])) return (int) $creator['manager_id'];
        $head = Db::value('SELECT head_user_id FROM departments WHERE id = ?', [$creator['department_id'] ?? 0]);
        if ($head && (int) $head !== (int) $creator['id']) return (int) $head;
        return (int) Db::value("SELECT id FROM users WHERE company_id = ? AND role = 'owner' AND is_active = 1 ORDER BY id LIMIT 1", [$cid]);
    }

    /** Can $uid act as approver $approverId? (the approver, their deputy, or the boss) */
    public static function canApprove(array $user, ?int $approverId): bool
    {
        if ($user['role'] === 'owner') return true;
        if (!$approverId) return false;
        if ((int) $user['id'] === $approverId) return true;
        return (int) Db::value('SELECT deputy_id FROM users WHERE id = ?', [$approverId]) === (int) $user['id'];
    }
}
