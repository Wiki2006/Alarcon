// ============================================================
// ALARCÓN SEGURIDAD — Cloudflare Worker
// Enrutador principal: mismas URLs que la aplicación PHP.
// ============================================================
import { getDb } from './db.js';
import { securityHeaders } from './http.js';
import { mantenimientoAutomatico } from './maintenance.js';
import {
    clearSessionCookie,
    newSession,
    readSession,
    serializeSessionCookie,
} from './session.js';
import { handleLogin } from './pages/login.js';
import { handleControl } from './pages/control.js';
import { handleAdmin } from './pages/admin.js';
import { handleMapping } from './pages/mapping.js';
import { handleSecurityLog } from './pages/security_log.js';
import { handleHealth } from './pages/health.js';
import { handleBackup } from './pages/backup.js';
import { handleExportXlsx } from './pages/export_xlsx.js';
import { handleExportQrs } from './pages/export_qrs.js';
import { escapeHtml, html, text } from './util.js';

const ROUTES = {
    '/': handleLogin,
    '/index.php': handleLogin,
    '/app/control.php': handleControl,
    '/app/admin_usuarios.php': handleAdmin,
    '/app/mapear_columnas.php': handleMapping,
    '/app/procesar_mapeo.php': handleMapping,
    '/app/security_log.php': handleSecurityLog,
    '/app/health.php': handleHealth,
    '/app/backup_db.php': handleBackup,
    '/app/export_xlsx.php': handleExportXlsx,
    '/app/exportar_qrs.php': handleExportQrs,
};

function normalizePath(pathname) {
    if (!pathname) return '/';
    let p = pathname.replace(/\/+$/, '');
    if (p === '') p = '/';
    return p;
}

function withHeaders(response, url, setCookies = []) {
    const headers = new Headers(response.headers);
    securityHeaders(headers, url);
    for (const c of setCookies) headers.append('Set-Cookie', c);
    if (response.body === null) {
        return new Response(null, { status: response.status, statusText: response.statusText, headers });
    }
    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
    });
}

function errorPage(status, title, detail) {
    return html(
        `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${status} | Alarcón Seguridad</title>
    <link rel="stylesheet" href="/Estilos/style1.css">
</head>
<body>
    <div class="noise-overlay"></div>
    <div class="ambient-mesh"></div>
    <div class="shell" style="min-height:100vh; display:flex; align-items:center; justify-content:center;">
        <div class="card" style="max-width:640px; text-align:center;">
            <h1 class="card-title" style="justify-content:center;">${escapeHtml(title)}</h1>
            <p style="color:var(--text-muted); line-height:1.7;">${escapeHtml(detail)}</p>
            <a href="/index.php" class="btn btn-brand" style="margin-top:18px;">← Volver al inicio</a>
        </div>
    </div>
</body>
</html>`,
        status
    );
}

async function handleRequest(request, env, ctx) {
    const url = new URL(request.url);
    const path = normalizePath(url.pathname);
    const handler = ROUTES[path];

    // Archivos estáticos (CSS, JS, imágenes, manifest, service worker).
    if (!handler) {
        if (path.endsWith('.php')) {
            return errorPage(404, 'Página no encontrada', `La ruta ${path} no existe en esta instalación.`);
        }
        return env.ASSETS.fetch(request);
    }

    let db;
    try {
        db = getDb(env);
    } catch (err) {
        return text(
            `ALARCÓN SEGURIDAD\n\n${err.message}\n\n` +
                'Modo PostgreSQL activo: use la aplicación PHP original como respaldo.',
            503
        );
    }

    const existing = await readSession(request, env);
    const session = existing || newSession();
    const state = {
        req: request,
        url,
        db,
        env,
        ctx,
        session,
        form: null,
        resetSession: null,
        clearSession: false,
    };

    if (request.method === 'POST' || request.method === 'PUT' || request.method === 'PATCH') {
        try {
            state.form = await request.formData();
        } catch {
            state.form = new FormData();
        }
    }

    const before = JSON.stringify(state.session);
    const response = await handler(state);

    const cookies = [];
    if (state.clearSession) {
        cookies.push(clearSessionCookie(url));
    } else {
        const changed = state.resetSession || JSON.stringify(state.session) !== before;
        // Si la sesión acaba de crearse hay que fijar la cookie para que el
        // token CSRF del formulario sobreviva al siguiente POST.
        if (changed || !existing) {
            const payload = state.resetSession || state.session;
            cookies.push(await serializeSessionCookie(payload, url, env));
        }
    }

    return withHeaders(response, url, cookies);
}

export default {
    async fetch(request, env, ctx) {
        try {
            return await handleRequest(request, env, ctx);
        } catch (err) {
            console.error('Worker error:', err);
            return errorPage(
                500,
                'Error interno',
                'Ocurrió un error inesperado. Inténtalo de nuevo o revisa los registros del Worker.'
            );
        }
    },

    // Cron diario (wrangler.toml): mantenimiento cada 5 días.
    async scheduled(event, env, ctx) {
        try {
            const db = getDb(env);
            ctx.waitUntil(
                mantenimientoAutomatico({ db, env, ctx }, false).catch((err) => {
                    console.error('Mantenimiento programado:', err);
                })
            );
        } catch (err) {
            console.error('Cron sin base D1:', err);
        }
    },
};
