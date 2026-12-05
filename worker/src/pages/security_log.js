// ============================================================
// Eventos de seguridad (app/security_log.php)
// ============================================================
import { all, count, first, run } from '../db.js';
import { requireAdmin } from '../http.js';
import { securityAlertsEvaluate } from '../security.js';
import { csrfVerify } from '../session.js';
import { escapeHtml, html, localNowMinus, redirect, toInt } from '../util.js';

export function adminTopbar(title, subtitle, extra = '') {
    return `<header class="topbar">
        <div class="topbar-brand">
            <div class="topbar-logo"></div>
            <div>
                <h1 class="topbar-title">${escapeHtml(title)}</h1>
                <span class="topbar-subtitle">${escapeHtml(subtitle)}</span>
            </div>
        </div>
        <div class="topbar-actions">
            ${extra}
            <a href="admin_usuarios.php" class="btn btn-brand">← ADMIN</a>
        </div>
    </header>`;
}

export async function handleSecurityLog(state) {
    const auth = requireAdmin(state);
    if (auth) return auth;

    const { url, db, session } = state;

    if (url.searchParams.has('mark_read')) {
        const mid = toInt(url.searchParams.get('mark_read'));
        if (mid > 0) {
            await run(db, 'UPDATE security_alerts SET leido = 1 WHERE id = ?', mid);
        }
        return redirect('/app/security_log.php');
    }

    await securityAlertsEvaluate(state);

    const desde = localNowMinus(state.env, 24 * 3600);
    const total24 = await count(db, 'SELECT COUNT(*) AS n FROM security_events WHERE fecha >= ?', desde);
    const failed24 = await count(
        db,
        "SELECT COUNT(*) AS n FROM security_events WHERE fecha >= ? AND lower(evento) LIKE '%fallido%'",
        desde
    );
    const blocked24 = await count(
        db,
        "SELECT COUNT(*) AS n FROM security_events WHERE fecha >= ? AND lower(evento) LIKE '%bloqueado%'",
        desde
    );
    const events = await all(db, 'SELECT * FROM security_events ORDER BY id DESC LIMIT 100');
    let unreadAlerts = [];
    try {
        unreadAlerts = await all(
            db,
            'SELECT id, nivel, titulo, mensaje FROM security_alerts WHERE leido = 0 ORDER BY id DESC LIMIT 10'
        );
    } catch {
        unreadAlerts = [];
    }

    const alertsHtml = unreadAlerts
        .map(
            (a) => `<div class="alert ${a.nivel === 'danger' ? 'alert-err' : 'alert-warn'}" style="display:flex; justify-content:space-between; gap:10px; align-items:center;">
                <div><b>${escapeHtml(a.titulo)}</b> — ${escapeHtml(a.mensaje)}</div>
                <a href="security_log.php?mark_read=${toInt(a.id)}" class="btn btn-ghost" style="white-space:nowrap;">Marcar leída</a>
            </div>`
        )
        .join('');

    const filas = events
        .map(
            (e) => `<tr>
                <td style="font-size:.75rem;">${escapeHtml(e.fecha)}</td>
                <td style="font-weight:700;">${escapeHtml(e.username)}</td>
                <td style="font-size:.75rem;">${escapeHtml(e.ip)}</td>
                <td style="font-weight:700;">${escapeHtml(e.evento)}</td>
                <td style="font-size:.75rem;color:var(--text-muted);">${escapeHtml(e.detalle)}</td>
            </tr>`
        )
        .join('');

    return html(`<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Eventos de Seguridad | Alarcón</title>
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <link rel="stylesheet" href="../Estilos/style1.css">
    <style>
        .sec-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:12px; margin-bottom:16px; }
        .sec-card { padding:16px; border-radius:var(--r-md); border:1px solid var(--border); background:rgba(255,255,255,.03); }
        .sec-card b { display:block; font-size:1.6rem; }
    </style>
</head>
<body>
    <div class="noise-overlay"></div>
    <div class="ambient-mesh"></div>
    <div class="shell shell-wide">
        ${adminTopbar('EVENTOS DE SEGURIDAD', 'Monitoreo y auditoría de intentos sospechosos')}
        <div class="sec-grid">
            <div class="sec-card"><span>Total 24h</span><b>${total24}</b></div>
            <div class="sec-card"><span>Logins fallidos 24h</span><b style="color:var(--danger);">${failed24}</b></div>
            <div class="sec-card"><span>Bloqueos 24h</span><b style="color:var(--warning);">${blocked24}</b></div>
        </div>
        ${alertsHtml ? `<div style="margin:12px 0 18px; display:grid; gap:10px;">${alertsHtml}</div>` : ''}
        <div class="table-shell">
            <table class="table">
                <thead><tr><th>Fecha</th><th>Usuario</th><th>IP</th><th>Evento</th><th>Detalle</th></tr></thead>
                <tbody>${filas || '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:24px;">Sin eventos registrados</td></tr>'}</tbody>
            </table>
        </div>
        <footer class="page-footer">
            <span>ALARCÓNSEGURIDAD © 2026 — Panel de seguridad</span>
            <span>ADMIN: <b>${escapeHtml(session.u)}</b></span>
        </footer>
    </div>
</body>
</html>`);
}
