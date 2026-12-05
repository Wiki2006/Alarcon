<?php
/**
 * TOTP (RFC 6238) + Base32 para 2FA opcional.
 */
if (!function_exists('base32_encode')) {
    function base32_encode(string $data): string {
        $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
        $output = '';
        $v = 0;
        $vbits = 0;
        for ($i = 0, $l = strlen($data); $i < $l; $i++) {
            $v = ($v << 8) | ord($data[$i]);
            $vbits += 8;
            while ($vbits >= 5) {
                $vbits -= 5;
                $output .= $alphabet[($v >> $vbits) & 31];
            }
        }
        if ($vbits > 0) {
            $v <<= (5 - $vbits);
            $output .= $alphabet[$v & 31];
        }
        return $output;
    }
}

if (!function_exists('base32_decode')) {
    function base32_decode(string $b32): string {
        $b32 = strtoupper(trim($b32));
        $b32 = str_replace([' ', '-', '='], '', $b32);
        $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
        $output = '';
        $v = 0;
        $vbits = 0;
        for ($i = 0, $l = strlen($b32); $i < $l; $i++) {
            $c = strpos($alphabet, $b32[$i]);
            if ($c === false) {
                continue;
            }
            $v = ($v << 5) | $c;
            $vbits += 5;
            if ($vbits >= 8) {
                $vbits -= 8;
                $output .= chr(($v >> $vbits) & 255);
            }
        }
        return $output;
    }
}

if (!function_exists('totp_secret')) {
    function totp_secret(int $bytes = 20): string {
        return base32_encode(random_bytes($bytes));
    }
}

if (!function_exists('totp_code')) {
    function totp_code(string $secret, ?int $timestamp = null, int $period = 30, int $digits = 6): string {
        if ($timestamp === null) {
            $timestamp = time();
        }
        $key = base32_decode($secret);
        $counter = (int)floor($timestamp / $period);
        $binary = '';
        for ($i = 7; $i >= 0; $i--) {
            $binary .= chr(($counter >> ($i * 8)) & 0xff);
        }
        $hash = hash_hmac('sha1', $binary, $key, true);
        $offset = ord($hash[19]) & 0x0f;
        $code = (
            ((ord($hash[$offset]) & 0x7f) << 24) |
            ((ord($hash[$offset + 1]) & 0xff) << 16) |
            ((ord($hash[$offset + 2]) & 0xff) << 8) |
            (ord($hash[$offset + 3]) & 0xff)
        );
        $code %= (10 ** $digits);
        return str_pad((string)$code, $digits, '0', STR_PAD_LEFT);
    }
}

if (!function_exists('totp_verify')) {
    function totp_verify(string $secret, string $code, int $window = 1): bool {
        $code = trim($code);
        if (!preg_match('/^\d{6}$/', $code)) {
            return false;
        }
        for ($i = -$window; $i <= $window; $i++) {
            if (hash_equals(totp_code($secret, time() + ($i * 30)), $code)) {
                return true;
            }
        }
        return false;
    }
}
?>