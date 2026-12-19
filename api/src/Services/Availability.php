<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Db;
use App\Core\HttpError;

/**
 * Who can get work on a given day: not inactive, not on approved leave, not marked absent / on leave in attendance.
 */
final class Availability
{
    /** user_id => reason for everyone who can't take a task on $date (Y-m-d) */
    public static function unavailable(int $cid, string $date): array
    {
        $out = [];
        foreach (Db::all('SELECT id FROM users WHERE company_id = ? AND is_active = 0', [$cid]) as $u) $out[(int) $u['id']] = 'Inactive';
        foreach (Db::all("SELECT user_id, from_date, to_date FROM requests WHERE company_id = ? AND type = 'leave' AND status = 'approved'
                            AND from_date <= ? AND COALESCE(to_date, from_date) >= ?", [$cid, $date, $date]) as $r) {
            $out[(int) $r['user_id']] ??= 'On leave ' . self::range($r['from_date'], $r['to_date']);
        }
        foreach (Db::all("SELECT user_id, status FROM attendance WHERE company_id = ? AND work_date = ? AND status IN ('absent','leave')", [$cid, $date]) as $a) {
            $out[(int) $a['user_id']] ??= $a['status'] === 'absent' ? 'Absent' : 'On leave';
        }
        return $out;
    }

    /** Throw a clear error when the person can't be given work for that date. $at: due date-time (or null = today) */
    public static function assert(int $cid, int $userId, ?string $at = null): void
    {
        $date = date('Y-m-d', $at ? (strtotime($at) ?: time()) : time());
        $why = self::unavailable($cid, $date)[$userId] ?? null;
        if (!$why) return;
        $name = (string) Db::value('SELECT name FROM users WHERE id = ?', [$userId]);
        if ($why === 'Inactive') throw HttpError::badRequest("$name is inactive — work cannot be given to an inactive employee. Choose someone else.");
        $what = str_starts_with($why, 'On leave') ? 'on approved leave' : lcfirst($why);
        throw HttpError::badRequest("$name is $what on " . date('d-m-Y', strtotime($date)) . ' — choose someone else, or change the date.');
    }

    private static function range(?string $from, ?string $to): string
    {
        $f = date('d-m', strtotime((string) $from));
        return $to && $to !== $from ? "($f to " . date('d-m', strtotime($to)) . ')' : "($f)";
    }
}
