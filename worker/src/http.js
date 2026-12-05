// ============================================================
// Utilidades HTTP compartidas (cabeceras y guardas de acceso)
// ============================================================
import { redirect } from './util.js';

export function securityHeaders(headers, url) {
    headers.set('X-Frame-Options', 'DENY');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; " +
            "font-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self'; " +
            "media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none';"
    );
    if (url.protocol === 'https:') {
        headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
}

/** Devuelve una redirección si no hay sesión, o null si puede continuar. */
export function requireAuth(state) {
    if (!state.session?.u) return redirect('/index.php');
    return null;
}

/** Exige rol admin. Redirige al panel si no lo es. */
export function requireAdmin(state) {
    if (!state.session?.u) return redirect('/index.php');
    if (state.session.r !== 'admin') return redirect('/app/control.php');
    return null;
}

export function isStack(state) {
    return state.session?.r === 'stack';
}

export function nowEpoch() {
    return Math.floor(Date.now() / 1000);
}
