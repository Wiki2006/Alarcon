// ============================================================
// Tokens de códigos QR (compatibles con el sistema PHP)
// ============================================================
import { hmacSha256Hex, md5, timingSafeEqual } from './util.js';

export function secretKey(env) {
    return env.SECRET_KEY || 'ALARCON_SECURE_2024';
}

export async function qrTokens(env, id) {
    const full = await hmacSha256Hex(secretKey(env), String(id));
    return {
        full,
        short: full.slice(0, 24),
        legacy: md5(String(id) + secretKey(env)),
    };
}

export async function qrTokenShort(env, id) {
    return (await qrTokens(env, id)).short;
}

export async function verifyQrToken(env, id, token) {
    const t = String(token || '');
    if (!t) return false;
    const tokens = await qrTokens(env, id);
    return (
        timingSafeEqual(tokens.full, t) ||
        timingSafeEqual(tokens.short, t) ||
        timingSafeEqual(tokens.legacy, t)
    );
}
