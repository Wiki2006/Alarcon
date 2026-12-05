// ============================================================
// Utilidades generales — ALARCÓN SEGURIDAD Worker
// ============================================================

const encoder = new TextEncoder();

export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function escapeAttr(value) {
    return escapeHtml(value);
}

export function json(data, status = 200, extraHeaders = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            ...extraHeaders,
        },
    });
}

export function text(body, status = 200, extraHeaders = {}) {
    return new Response(String(body), {
        status,
        headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            ...extraHeaders,
        },
    });
}

export function html(body, status = 200, extraHeaders = {}) {
    return new Response(String(body), {
        status,
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            ...extraHeaders,
        },
    });
}

export function redirect(location, status = 302) {
    return new Response(null, { status, headers: { Location: location } });
}

export function randomHex(bytes = 16) {
    const buf = new Uint8Array(bytes);
    crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getCookie(request, name) {
    const header = request.headers.get('Cookie') || '';
    for (const part of header.split(';')) {
        const idx = part.indexOf('=');
        if (idx === -1) continue;
        if (part.slice(0, idx).trim() === name) {
            return decodeURIComponent(part.slice(idx + 1).trim());
        }
    }
    return null;
}

export function cookie(name, value, { maxAge = 3600, secure = false, path = '/' } = {}) {
    let out = `${name}=${encodeURIComponent(value)}; Path=${path}; HttpOnly; SameSite=Strict`;
    if (maxAge === 0) {
        out += '; Max-Age=0';
    } else if (maxAge > 0) {
        out += `; Max-Age=${maxAge}`;
    }
    if (secure) out += '; Secure';
    return out;
}

export function base64UrlEncode(bytes) {
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

const hmacKeyCache = new Map();

async function hmacKey(secret) {
    let key = hmacKeyCache.get(secret);
    if (!key) {
        key = await crypto.subtle.importKey(
            'raw',
            encoder.encode(secret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign', 'verify']
        );
        hmacKeyCache.set(secret, key);
    }
    return key;
}

export async function hmacSha256(secret, message) {
    const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(String(message)));
    return new Uint8Array(sig);
}

export async function hmacSha256Hex(secret, message) {
    const bytes = await hmacSha256(secret, message);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqual(a, b) {
    a = String(a ?? '');
    b = String(b ?? '');
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

// ---- MD5 (solo para validar QRs antiguos generados con md5(id . SECRET_KEY)) ----
export function md5(input) {
    const bytes = typeof input === 'string' ? encoder.encode(input) : new Uint8Array(input);
    const len = bytes.length;
    const withPadding = new Uint8Array((((len + 8) >> 6) + 1) << 6);
    withPadding.set(bytes);
    withPadding[len] = 0x80;
    const bitLen = len * 8;
    const view = new DataView(withPadding.buffer);
    view.setUint32(withPadding.length - 8, bitLen >>> 0, true);
    view.setUint32(withPadding.length - 4, Math.floor(bitLen / 0x100000000), true);

    const S = [
        7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
        5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
        4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
        6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    const K = new Uint32Array(64);
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;

    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const M = new Uint32Array(16);
    for (let off = 0; off < withPadding.length; off += 64) {
        for (let i = 0; i < 16; i++) M[i] = view.getUint32(off + i * 4, true);
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
            let F, g;
            if (i < 16) { F = (B & C) | (~B & D); g = i; }
            else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
            else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
            else { F = C ^ (B | ~D); g = (7 * i) % 16; }
            const tmp = D;
            D = C;
            C = B;
            const sum = (A + F + K[i] + M[g]) >>> 0;
            B = (B + ((sum << S[i]) | (sum >>> (32 - S[i])))) >>> 0;
            A = tmp;
        }
        a0 = (a0 + A) >>> 0;
        b0 = (b0 + B) >>> 0;
        c0 = (c0 + C) >>> 0;
        d0 = (d0 + D) >>> 0;
    }
    const out = new Uint8Array(16);
    const outView = new DataView(out.buffer);
    outView.setUint32(0, a0, true);
    outView.setUint32(4, b0, true);
    outView.setUint32(8, c0, true);
    outView.setUint32(12, d0, true);
    return Array.from(out, (b) => b.toString(16).padStart(2, '0')).join('');
}

// ---- Zona horaria / fechas -----------------------------------
export function appTimezone(env) {
    return env.APP_TIMEZONE || 'America/Caracas';
}

const dtfCache = new Map();
function zonedFormatter(tz) {
    let fmt = dtfCache.get(tz);
    if (!fmt) {
        fmt = new Intl.DateTimeFormat('sv-SE', {
            timeZone: tz,
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: false,
        });
        dtfCache.set(tz, fmt);
    }
    return fmt;
}

/** Fecha/hora local del sistema en formato 'YYYY-MM-DD HH:MM:SS'. */
export function localNow(env, date = new Date()) {
    return zonedFormatter(appTimezone(env)).format(date);
}

/** Fecha/hora local menos N segundos. */
export function localNowMinus(env, seconds) {
    return localNow(env, new Date(Date.now() - seconds * 1000));
}

/** Convierte epoch (segundos) a fecha local 'YYYY-MM-DD HH:MM:SS'. */
export function epochToLocal(env, epochSeconds) {
    return localNow(env, new Date(Number(epochSeconds) * 1000));
}

/** Hora local (0-23) de una fecha/hora local almacenada. */
export function localHour(sqlDate) {
    const m = /(?:^|\s)(\d{2}):\d{2}:\d{2}/.exec(String(sqlDate || ''));
    return m ? parseInt(m[1], 10) : 0;
}

/** Turno operativo según la hora local. */
export function turnoForHour(hour) {
    if (hour >= 6 && hour < 14) return 'Mañana';
    if (hour >= 14 && hour < 22) return 'Tarde';
    return 'Nocturno';
}

export function turnoIcon(turno) {
    if (turno === 'Tarde') return '🌤️';
    if (turno === 'Nocturno') return '🌙';
    return '☀️';
}

export function currentTurno(env) {
    return turnoForHour(parseInt(localNow(env).slice(11, 13), 10) || 0);
}

// ---- Red / petición ------------------------------------------
export function clientIp(request) {
    return request.headers.get('CF-Connecting-IP')
        || (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim()
        || '0.0.0.0';
}

export function userAgent(request) {
    return request.headers.get('User-Agent') || '';
}

// ---- CSV ------------------------------------------------------
export function csvCell(value, delimiter = ';') {
    const s = String(value ?? '');
    if (s.includes('"') || s.includes('\n') || s.includes('\r') || s.includes(delimiter)) {
        return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
}

export function csvRow(values, delimiter = ';') {
    return values.map((v) => csvCell(v, delimiter)).join(delimiter) + '\r\n';
}

export function toInt(value, fallback = 0) {
    const n = parseInt(String(value ?? ''), 10);
    return Number.isFinite(n) ? n : fallback;
}

export function truncate(value, max) {
    const s = String(value ?? '');
    return s.length > max ? s.slice(0, max) : s;
}

export function errMsg(err) {
    if (!err) return 'Error desconocido';
    return String(err.message || err);
}
