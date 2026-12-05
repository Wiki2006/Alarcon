// ============================================================
// Seguridad: fuerza bruta, eventos y alertas
// ============================================================
import { count, first, run } from './db.js';
import { localNow, localNowMinus, truncate } from './util.js';

export const BRUTE_WINDOW_SECONDS = 30;
export const BRUTE_MAX_ATTEMPTS = 5;

export async function attemptsGet(db, ip, window = BRUTE_WINDOW_SECONDS) {
    try {
        const row = await first(db, 'SELECT intentos, ultimo FROM login_attempts WHERE ip = ?', ip);
        if (!row) return { intentos: 0, ultimo: 0 };
        const now = Math.floor(Date.now() / 1000);
        if (now - Number(row.ultimo) > window) return { intentos: 0, ultimo: 0 };
        return { intentos: Number(row.intentos), ultimo: Number(row.ultimo) };
    } catch {
        return null;
    }
}

export async function attemptsRegister(db, ip) {
    try {
        const now = Math.floor(Date.now() / 1000);
        await run(
            db,
            `INSERT INTO login_attempts (ip, intentos, ultimo) VALUES (?, 1, ?)
             ON CONFLICT (ip) DO UPDATE SET intentos = login_attempts.intentos + 1, ultimo = excluded.ultimo`,
            ip,
            now
        );
    } catch {
        /* no crítico */
    }
}

export async function attemptsClear(db, ip) {
    try {
        await run(db, 'DELETE FROM login_attempts WHERE ip = ?', ip);
    } catch {
        /* no crítico */
    }
}

export async function logSecurityEvent(state, { username = '', ip = '', evento, detalle = '' }) {
    try {
        await run(
            state.db,
            'INSERT INTO security_events (fecha, username, ip, evento, detalle) VALUES (?, ?, ?, ?, ?)',
            localNow(state.env),
            String(username || ''),
            String(ip || ''),
            String(evento || ''),
            truncate(detalle, 500)
        );
    } catch {
        /* el log nunca debe romper la operación */
    }
}

export async function securityAlertCreate(state, nivel, titulo, mensaje) {
    try {
        const cutoff = localNowMinus(state.env, 3600);
        const existing = await count(
            state.db,
            'SELECT COUNT(*) AS n FROM security_alerts WHERE titulo = ? AND fecha >= ? AND leido = 0',
            titulo,
            cutoff
        );
        if (existing > 0) return;

        await run(
            state.db,
            'INSERT INTO security_alerts (fecha, nivel, titulo, mensaje) VALUES (?, ?, ?, ?)',
            localNow(state.env),
            nivel,
            titulo,
            truncate(mensaje, 1000)
        );

        const webhook = state.env.NOTIFY_WEBHOOK_URL;
        if (webhook && state.ctx && typeof state.ctx.waitUntil === 'function') {
            state.ctx.waitUntil(
                fetch(webhook, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ nivel, titulo, mensaje, fecha: new Date().toISOString() }),
                }).catch(() => {})
            );
        }
    } catch {
        /* no crítico */
    }
}

export async function securityAlertsEvaluate(state) {
    try {
        const failed = await count(
            state.db,
            `SELECT COUNT(*) AS n FROM security_events
              WHERE lower(evento) LIKE '%fallido%' AND fecha >= ?`,
            localNowMinus(state.env, 30 * 60)
        );
        if (failed >= 5) {
            await securityAlertCreate(
                state,
                'warning',
                'Multiples logins fallidos',
                `Se registraron ${failed} logins fallidos en los ultimos 30 minutos.`
            );
        }

        const blocks = await count(
            state.db,
            `SELECT COUNT(*) AS n FROM security_events
              WHERE lower(evento) LIKE '%bloqueado%' AND fecha >= ?`,
            localNowMinus(state.env, 15 * 60)
        );
        if (blocks > 0) {
            await securityAlertCreate(
                state,
                'danger',
                'Bloqueo por fuerza bruta',
                `Se registraron ${blocks} bloqueos en los ultimos 15 minutos.`
            );
        }

        const mass = await count(
            state.db,
            `SELECT COUNT(*) AS n FROM security_events
              WHERE lower(evento) LIKE '%marcado masivo%' AND fecha >= ?`,
            localNowMinus(state.env, 60 * 60)
        );
        if (mass > 0) {
            await securityAlertCreate(
                state,
                'danger',
                'Marcado masivo sospechoso',
                `Se supero el limite de marcados por minuto (eventos: ${mass}).`
            );
        }
    } catch {
        /* no crítico */
    }
}

export async function securityAlertsUnreadCount(db) {
    try {
        return await count(db, 'SELECT COUNT(*) AS n FROM security_alerts WHERE leido = 0');
    } catch {
        return 0;
    }
}

// ---- Política de contraseñas ---------------------------------
export function validarPassword(pass) {
    const s = String(pass || '');
    if (s.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
    if (!/[a-zA-Z]/.test(s)) return 'La contraseña debe incluir letras.';
    if (!/[0-9]/.test(s)) return 'La contraseña debe incluir al menos un número.';
    return true;
}
