<?php
declare(strict_types=1);

namespace App\Services\Erp;

use App\Core\HttpError;

/** GSTIN check: format, state code and the 15th check digit (GSTN mod-36 algorithm). */
final class Gst
{
    public const STATES = [
        '01' => 'Jammu and Kashmir', '02' => 'Himachal Pradesh', '03' => 'Punjab', '04' => 'Chandigarh', '05' => 'Uttarakhand', '06' => 'Haryana',
        '07' => 'Delhi', '08' => 'Rajasthan', '09' => 'Uttar Pradesh', '10' => 'Bihar', '11' => 'Sikkim', '12' => 'Arunachal Pradesh', '13' => 'Nagaland',
        '14' => 'Manipur', '15' => 'Mizoram', '16' => 'Tripura', '17' => 'Meghalaya', '18' => 'Assam', '19' => 'West Bengal', '20' => 'Jharkhand',
        '21' => 'Odisha', '22' => 'Chhattisgarh', '23' => 'Madhya Pradesh', '24' => 'Gujarat', '26' => 'Dadra and Nagar Haveli and Daman and Diu',
        '27' => 'Maharashtra', '29' => 'Karnataka', '30' => 'Goa', '31' => 'Lakshadweep', '32' => 'Kerala', '33' => 'Tamil Nadu', '34' => 'Puducherry',
        '35' => 'Andaman and Nicobar Islands', '36' => 'Telangana', '37' => 'Andhra Pradesh', '38' => 'Ladakh', '97' => 'Other Territory',
    ];

    /** @return array{valid: bool, error: ?string, state: ?string, state_code: ?string, pan: ?string} */
    public static function check(string $g): array
    {
        $g = strtoupper(preg_replace('/\s+/', '', $g));
        $res = ['valid' => false, 'error' => null, 'state' => null, 'state_code' => null, 'pan' => null, 'gstin' => $g];
        if (strlen($g) !== 15) return ['error' => 'GSTIN must be 15 characters (now ' . strlen($g) . ')'] + $res;
        if (!preg_match('/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/', $g)) return ['error' => 'GSTIN format is wrong — it should look like 06ABCDE1234F1Z5'] + $res;
        $code = substr($g, 0, 2);
        if (!isset(self::STATES[$code])) return ['error' => "GSTIN state code $code does not exist"] + $res;
        $chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        $sum = 0;
        for ($i = 0; $i < 14; $i++) {
            $v = strpos($chars, $g[$i]) * ($i % 2 === 0 ? 1 : 2);
            $sum += intdiv($v, 36) + $v % 36;
        }
        $check = $chars[(36 - $sum % 36) % 36];
        if ($g[14] !== $check) return ['error' => 'GSTIN is not valid — last character (check digit) does not match. Check for a typing mistake.'] + $res;
        return ['valid' => true, 'state' => self::STATES[$code], 'state_code' => $code, 'pan' => substr($g, 2, 10)] + $res;
    }

    /** Throws a clear error for a wrong GSTIN; empty is allowed (unregistered party). */
    public static function assert(?string $g, string $field = 'gstin'): ?array
    {
        if ($g === null || trim($g) === '') return null;
        $r = self::check($g);
        if (!$r['valid']) throw HttpError::badRequest("Missing fields: $field — " . $r['error']);
        return $r;
    }
}
