// ============================================================
// Health check (app/health.php)
// ============================================================
import { count, first } from '../db.js';
import { requireAdmin } from '../http.js';
import { adminTopbar } from './security_log.js';
import { escapeHtml, html, json } from '../util.js';

export async function handleHealth(state) {
    const auth = requireAdmin(state);
    if (auth) return auth;

    const { url, db, env } = state;
    const checks = [];
    const add = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: String(detail) });

    try {
        await first(db, 'SELECT 1 AS ok');
        add('Conexión Cloudflare D1', true, 'SELECT 1 correcto');
    } catch (err) {
        add('Conexión Cloudflare D1', false, err.message || err);
    }

    add(
        'Modo de base de datos',
        String(env.DB_MODE || 'd1').toLowerCase() === 'd1',
        `DB_MODE=${env.DB_MODE || 'd1'} (Worker solo soporta D1)`
    );
    add('Zona horaria', true, env.APP_TIMEZONE || 'America/Caracas (por defecto)');
    add('Clave QR (SECRET_KEY)', !!env.SECRET_KEY, env.SECRET_KEY ? 'Configurada' : 'Usando valor por defecto');
    add(
        'Secreto de sesión (SESSION_SECRET)',
        !!env.SESSION_SECRET,
        env.SESSION_SECRET ? 'Configurado' : 'Usando valor de desarrollo'
    );

    try {
        const users = await count(db, 'SELECT COUNT(*) AS n FROM usuarios');
        const admins = await count(db, "SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'admin'");
        const persons = await count(db, 'SELECT COUNT(*) AS n FROM asistencias');
        const logs = await count(db, 'SELECT COUNT(*) AS n FROM asistencia_log');
        add('Usuarios registrados', users > 0, `${users} (${admins} admin)`);
        add('Registros de asistencia', true, `${persons} personas`);
        add('Movimientos de auditoría', true, `${logs} registros`);
    } catch (err) {
        add('Consultas de usuarios', false, err.message || err);
    }

    try {
        const m = await first(
            db,
            "SELECT ultima_ejecucion, proxima_ejecucion FROM mantenimiento_sistema WHERE nombre = 'auto_5dias'"
        );
        add(
            'Mantenimiento automático',
            true,
            m?.proxima_ejecucion ? `Última: ${m.ultima_ejecucion || '—'} · Próxima: ${m.proxima_ejecucion}` : 'Pendiente de primera ejecución'
        );
    } catch (err) {
        add('Mantenimiento automático', false, err.message || err);
    }

    add('HTTPS', url.protocol === 'https:', url.protocol === 'https:' ? 'Activo' : 'Inactivo (usar en producción)');
    add('Entorno', true, env.ENVIRONMENT || 'production');

    const allPass = checks.every((c) => c.pass);

    if (url.searchParams.get('format') === 'json') {
        return json({ ok: allPass, checks });
    }

    const rows = checks
        .map(
            (c) => `<div class="hc-row ${c.pass ? 'hc-ok' : 'hc-fail'}">
                <span>${escapeHtml(c.name)}</span>
                <b style="color:${c.pass ? 'var(--success)' : 'var(--danger)'};">${c.pass ? 'OK' : 'FAIL'}</b>
            </div>
            <div style="font-size:.7rem; color:var(--text-muted); margin:-6px 0 10px 4px;">${escapeHtml(c.detail)}</div>`
        )
        .join('');

    return html(`<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Health Check | Alarcón</title>
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <link rel="stylesheet" href="../Estilos/style1.css">
    <style>
        .hc-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:10px; margin:16px 0; }
        .hc-row { padding:12px 14px; border-radius:var(--r-md); border:1px solid var(--border); background:rgba(255,255,255,.03); display:flex; justify-content:space-between; gap:10px; }
        .hc-ok { border-color:rgba(0,230,118,.35); }
        .hc-fail { border-color:rgba(255,82,82,.35); }
    </style>
</head>
<body>
    <div class="noise-overlay"></div>
    <div class="ambient-mesh"></div>
    <div class="shell shell-wide">
        ${adminTopbar('HEALTH CHECK', 'Diagnóstico de salud del sistema')}
        <div class="alert ${allPass ? 'alert-ok' : 'alert-err'}" style="margin:16px 0;">
            ${allPass ? 'SISTEMA SALUDABLE' : 'SE DETECTARON PROBLEMAS'}
        </div>
        <div class="hc-grid">${rows}</div>
        <footer class="page-footer"><span>ALARCÓNSEGURIDAD © 2026 — Health check</span></footer>
    </div>
</body>
</html>`);
}
