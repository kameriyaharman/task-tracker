<?php
declare(strict_types=1);

namespace App\Services\Erp;

use App\Core\Db;

/**
 * Whole modules the boss can switch off (Business profile → Modules in use). Data is kept;
 * everything that only makes sense with a module (reports, rules, workflow triggers, permissions,
 * templates, settings, fields) is hidden while it is off.
 */
final class Modules
{
    public const SWITCHABLE = ['sales' => 'Sales & bills', 'delivery' => 'Deliveries', 'purchase_orders' => 'Purchase orders', 'inventory' => 'Stock'];

    /** what each module brings with it */
    private const DEPENDENTS = [
        'sales' => [
            'perms' => ['sales', 'sales_final'],
            'rules' => ['sales_discount', 'credit_limit'],
            'events' => ['invoice.final', 'invoice.credit'],
            'reports' => ['sales', 'sales_by_product', 'sales_by_customer', 'gst'],
            'docs' => ['sales_invoice'],
        ],
        'delivery' => ['perms' => ['delivery'], 'events' => ['delivery.created'], 'reports' => ['delivery'], 'templates' => '/deliver/i'],
        'purchase_orders' => ['rules' => ['purchase_order'], 'events' => ['purchase_order.created', 'purchase_order.approved'], 'docs' => ['purchase_order']],
        'inventory' => ['rules' => ['stock_adjustment'], 'reports' => ['stock', 'product_movement'], 'docs' => ['stock_adjustment'], 'templates' => '/stock (count|register|check)|stock count/i'],
    ];

    private static array $cache = [];

    public static function off(int $cid): array
    {
        if (!isset(self::$cache[$cid])) {
            $s = json_decode((string) Db::value('SELECT erp_settings FROM companies WHERE id = ?', [$cid]), true) ?: [];
            self::$cache[$cid] = array_values(array_intersect((array) ($s['modules_off'] ?? []), array_keys(self::SWITCHABLE)));
        }
        return self::$cache[$cid];
    }

    public static function forget(int $cid): void { unset(self::$cache[$cid]); }

    public static function isOff(int $cid, string $module): bool { return in_array($module, self::off($cid), true); }

    /** keys of one kind (perms / rules / events / reports / docs) hidden right now */
    public static function hidden(int $cid, string $kind): array
    {
        $out = [];
        foreach (self::off($cid) as $m) $out = array_merge($out, (array) (self::DEPENDENTS[$m][$kind] ?? []));
        return array_values(array_unique($out));
    }

    /** drop hidden keys from a key => label list */
    public static function filter(int $cid, string $kind, array $list): array
    {
        return array_diff_key($list, array_flip(self::hidden($cid, $kind)));
    }

    /** a task template belongs to a switched-off module (delivery / stock jobs) */
    public static function hidesTemplate(int $cid, array $t): bool
    {
        $text = ($t['title'] ?? '') . ' ' . ($t['description'] ?? '');
        foreach (self::off($cid) as $m) {
            $re = self::DEPENDENTS[$m]['templates'] ?? null;
            if ($re && preg_match($re, $text)) return true;
        }
        return false;
    }
}
