// ============================================================
// Sesiones sin estado (cookie firmada con HMAC-SHA256)
// ============================================================
import {
    base64UrlDecode,
    base64UrlEncode,
    cookie,
    getCookie,
    hmacSha256,
    randomHex,
    timingSafeEqual,
} from './util.js';

const COOKIE_NAME = 'ALARCONSID';
export const SESSION_MINUTES = 60;

function sessionSecret(env) {
    return env.SESSION_SECRET || 'dev-insecure-alarcon-session-secret-change-me';
}

/** Lee y valida la cookie de sesión. Devuelve null si no existe o es inválida. */
export async function readSession(request, env) {
    const raw = getCookie(request, COOKIE_NAME);
    if (!raw) return null;
    const dot = raw.lastIndexOf('.');
    if (dot <= 0) return null;
    const body = raw.slice(0, dot);
    const sig = raw.slice(dot + 1);

    const expected = base64UrlEncode(await hmacSha256(sessionSecret(env), body));
    if (!timingSafeEqual(sig, expected)) return null;

    let data;
    try {
        data = JSON.parse(new TextDecoder().decode(base64UrlDecode(body)));
    } catch {
        return null;
    }
    if (!data || typeof data !== 'object') return null;

    const now = Math.floor(Date.now() / 1000);
    if (data.ts && now - data.ts > SESSION_MINUTES * 60) return null;

    return data;
}

export async function signSession(payload, env) {
    const body = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
    const sig = base64UrlEncode(await hmacSha256(sessionSecret(env), body));
    return `${body}.${sig}`;
}

export async function serializeSessionCookie(payload, url, env) {
    return cookie(COOKIE_NAME, await signSession(payload, env), {
        maxAge: SESSION_MINUTES * 60,
        secure: url.protocol === 'https:',
    });
}

export function clearSessionCookie(url) {
    return cookie(COOKIE_NAME, '', { maxAge: 0, secure: url.protocol === 'https:' });
}

export function newSession() {
    return { c: randomHex(16), ts: Math.floor(Date.now() / 1000) };
}

export function isAuthed(session) {
    return !!(session && session.u);
}

export function csrfToken(session) {
    return session?.c || '';
}

export function csrfField(session) {
    return `<input type="hidden" name="csrf_token" value="${csrfToken(session)}">`;
}

export function csrfVerify(session, token) {
    if (!session || !session.c || token === undefined || token === null) return false;
    return timingSafeEqual(session.c, String(token));
}

export function touchSession(session) {
    if (session) session.ts = Math.floor(Date.now() / 1000);
    return session;
}
