// ============================================================
// Gestión de analistas (app/admin_usuarios.php)
// ============================================================
import bcrypt from 'bcryptjs';
import { all, count, first, run } from '../db.js';
import { requireAdmin } from '../http.js';
import { impLeerArchivo, impValidarExtension } from '../import.js';
import {
    importCleanup,
    importReportSave,
    importReportTake,
    importSessionCreate,
} from '../import_store.js';
import { validarPassword } from '../security.js';
import { csrfField, csrfVerify } from '../session.js';
import { escapeHtml, html, localNow, redirect, toInt } from '../util.js';

function msgRedirect(kind, message) {
    const q = new URLSearchParams({ import: kind, msg: message });
    return redirect(`/app/admin_usuarios.php?${q.toString()}`);
}

function renderBadge(rol) {
    if (rol === 'admin') return '<span class="badge role-badge-admin">ADMIN</span>';
    if (rol === 'stack') return '<span class="badge badge-muted">SOLO LECTURA</span>';
    return '<span class="badge badge-success">ANALISTA</span>';
}

function renderReport(informe) {
    if (!informe) return '';
    const t = informe.totales || {};
    const chips = [
        ['NUEVOS', t.nuevos, 'var(--success)', 'rgba(0,230,160,'],
        ['ACTUALIZADOS', t.actualizados, '#00b4ff', 'rgba(0,150,255,'],
        ['OMITIDOS', t.omitidos, 'var(--warning)', 'rgba(255,202,40,'],
        ['ERRORES', t.errores, 'var(--danger)', 'rgba(255,85,85,'],
        ['CON MESA', t.con_mesa, '#bd93f9', 'rgba(189,147,249,'],
        ['CON OBSERVACIÓN', t.con_observacion, '#ffb74d', 'rgba(255,183,77,'],
        ['CON CONDICIÓN', t.con_condicion, '#00f2ff', 'rgba(0,255,242,'],
    ];

    const filas = (informe.hojas || [])
        .map(
            (h) => `<tr>
                <td style="font-weight:800; color:var(--brand);">${escapeHtml(h.hoja)}</td>
                <td><b>${toInt(h.filas)}</b></td>
                <td style="color:var(--success);">${toInt(h.nuevos)}</td>
                <td style="color:#00b4ff;">${toInt(h.actualizados)}</td>
                <td style="color:var(--warning);">${toInt(h.omitidos)}</td>
                <td style="color:var(--danger);">${toInt(h.errores)}</td>
                <td>${toInt(h.con_mesa)}</td>
                <td style="color:#00f2ff;">${toInt(h.con_condicion)}</td>
                <td>
                    ${(h.columnas || [])
                        .map((col) => `<span class="badge badge-muted" style="margin-right:4px;">${escapeHtml(String(col).toUpperCase())}</span>`)
                        .join('')}
                    ${!(h.columnas || []).length ? '<span style="color:var(--danger); font-size:0.7rem;">SIN CABECERA DETECTADA</span>' : ''}
                </td>
            </tr>`
        )
        .join('');

    return `<div class="card card-accent-success" style="border-color: rgba(0, 230, 160, 0.35);">
        <div class="danger-stats" style="align-items:center;">
            <h2 class="card-title" style="margin:0;">📊 MÉTRICA DE IMPORTACIÓN</h2>
            <span class="badge badge-success">${toInt(t.hojas)} HOJAS · ${toInt(t.filas)} FILAS</span>
        </div>
        <div class="admin-grid" style="grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 14px 0;">
            ${chips
                .map(
                    ([label, value, color, bg]) => `<div class="metric-chip" style="background: ${bg}0.08); border:1px solid ${bg}0.3); border-radius:10px; padding:12px; text-align:center;">
                <b style="display:block; font-size:1.5rem; color:${color};">${toInt(value)}</b>
                <span style="font-size:0.65rem; letter-spacing:0.12em; color:var(--text-muted);">${label}</span>
            </div>`
                )
                .join('')}
        </div>

        <h3 style="font-size:0.85rem; letter-spacing:0.14em; color:var(--brand); margin:6px 0 12px;">DETALLE POR HOJA (PARTE)</h3>
        <div class="table-shell" style="margin-bottom:0;">
            <table class="table">
                <thead>
                    <tr>
                        <th>Hoja</th>
                        <th>Filas</th>
                        <th>Nuevos</th>
                        <th>Actualizados</th>
                        <th>Omitidos</th>
                        <th>Errores</th>
                        <th>Con mesa</th>
                        <th>Con condición</th>
                        <th>Columnas detectadas</th>
                    </tr>
                </thead>
                <tbody>${filas}</tbody>
            </table>
        </div>
        <p style="font-size:0.7rem; color:var(--text-muted); margin:10px 0 0;">
            💡 El nombre de cada hoja se convierte en su <b>parte/categoría</b>. La columna <b>Tipo/Rol/Condición</b> de cada hoja se guarda como condición (invitado, graduando, dueño, profesor...).
        </p>
    </div>`;
}

export async function handleAdmin(state) {
    const auth = requireAdmin(state);
    if (auth) return auth;

    const { req, url, db, env, session } = state;
    const method = req.method.toUpperCase();

    if (method === 'POST') {
        const form = state.form;

        // ---- AGREGAR PERSONA ----
        if (form?.has('agregar_persona')) {
            if (!csrfVerify(session, form.get('csrf_token'))) {
                return msgRedirect('error', 'Token de seguridad inválido. Recarga la página.');
            }
            const nombre = String(form.get('nuevo_nombre') || '').trim();
            const cedula = String(form.get('nuevo_cedula') || '').trim();
            const tipo = String(form.get('nuevo_tipo') || '').trim();
            const empresa = String(form.get('nuevo_empresa') || '').trim();

            if (nombre === '') return msgRedirect('error', 'El nombre es obligatorio.');

            try {
                const nuevoId = Number(
                    (await first(db, 'SELECT COALESCE(MAX(id), 0) + 1 AS id FROM asistencias'))?.id || 1
                );
                const ahora = localNow(env);
                await run(
                    db,
                    `INSERT INTO asistencias
                     (id, nombre, cedula, estado, analista, tipo, empresa, fecha_registro, fecha_actualizacion, sync_epoch)
                     VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?)`,
                    nuevoId,
                    nombre,
                    cedula,
                    session.u,
                    tipo,
                    empresa,
                    ahora,
                    ahora,
                    Math.floor(Date.now() / 1000)
                );
                return msgRedirect('ok', `Persona agregada correctamente (ID: ${nuevoId})`);
            } catch (err) {
                return msgRedirect('error', 'Error al agregar: ' + String(err.message || err));
            }
        }

        // ---- IMPORTAR EXCEL / CSV ----
        if (form?.has('importar_csv')) {
            if (!csrfVerify(session, form.get('csrf_token'))) {
                return msgRedirect('error', 'Token de seguridad inválido. Recarga la página.');
            }
            const file = form.get('csv_file');
            if (!file || typeof file === 'string' || !file.size) {
                return msgRedirect('error', 'Selecciona un archivo Excel (.xlsx) o CSV para importar.');
            }
            const nombreArchivo = file.name || 'archivo';
            if (!impValidarExtension(nombreArchivo)) {
                return msgRedirect('error', 'Formato no soportado. Sube un archivo .xlsx (varias hojas) o .csv');
            }

            try {
                await importCleanup(db, env);
                const buffer = await file.arrayBuffer();
                const datos = impLeerArchivo(buffer, nombreArchivo);
                const token = await importSessionCreate(db, env, {
                    usuario: session.u,
                    formato: datos.formato,
                    nombreArchivo,
                    hojas: datos.hojas,
                });
                return redirect(`/app/mapear_columnas.php?token=${encodeURIComponent(token)}`);
            } catch (err) {
                return msgRedirect('error', String(err.message || err));
            }
        }

        // ---- CREAR USUARIO ----
        if (form?.has('crear_usuario')) {
            if (!csrfVerify(session, form.get('csrf_token'))) {
                return msgRedirect('error', 'Token de seguridad inválido. Recarga la página.');
            }
            const user = String(form.get('username') || '').trim();
            const pass = String(form.get('password') || '');
            const nombre = String(form.get('nombre_completo') || '').trim();
            const rolRaw = String(form.get('rol') || '');
            const rol = ['admin', 'analista', 'stack'].includes(rolRaw) ? rolRaw : 'analista';

            if (user === '') return msgRedirect('error', 'El usuario es obligatorio.');
            const pwCheck = validarPassword(pass);
            if (pwCheck !== true) return msgRedirect('error', pwCheck);

            try {
                const hash = bcrypt.hashSync(pass, 10);
                await run(
                    db,
                    'INSERT INTO usuarios (username, password, nombre_completo, rol) VALUES (?, ?, ?, ?)',
                    user,
                    hash,
                    nombre,
                    rol
                );
                return msgRedirect('ok', `Usuario '${user}' creado (rol: ${rol})`);
            } catch {
                return msgRedirect('error', 'Error: El usuario ya existe');
            }
        }

        // ---- ELIMINAR USUARIO ----
        if (form?.has('eliminar_id')) {
            if (!csrfVerify(session, form.get('csrf_token'))) {
                return msgRedirect('error', 'Token de seguridad inválido.');
            }
            await run(db, "DELETE FROM usuarios WHERE id = ? AND rol != 'admin'", toInt(form.get('eliminar_id')));
            return msgRedirect('ok', 'Analista eliminado.');
        }

        // ---- LIMPIAR ASISTENCIAS ----
        if (form?.has('limpiar_asistencias')) {
            if (!csrfVerify(session, form.get('csrf_token'))) {
                return msgRedirect('error', 'Token de seguridad inválido.');
            }
            try {
                await db.batch([
                    db.prepare('DELETE FROM asistencia_log'),
                    db.prepare('DELETE FROM asistencias'),
                    db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('asistencias', 'asistencia_log')"),
                ]);
                return msgRedirect('ok', 'Base de datos limpiada correctamente.');
            } catch (err) {
                return msgRedirect('error', 'Error: ' + String(err.message || err));
            }
        }
    }

    // ---- GET ----
    let mensaje = String(url.searchParams.get('msg') || '');
    let tipo = url.searchParams.get('import') === 'error' ? 'err' : 'ok';
    let informe = null;

    const reportToken = url.searchParams.get('r');
    if (reportToken) {
        informe = await importReportTake(db, reportToken);
        if (informe) {
            const t = informe.totales || {};
            mensaje = `Importación completada: ${toInt(t.nuevos)} nuevos, ${toInt(t.actualizados)} actualizados, ${toInt(t.errores)} errores en ${toInt(t.hojas)} hoja(s).`;
            tipo = 'ok';
        }
    }

    const usuarios = await all(db, 'SELECT id, username, nombre_completo, rol, totp_enabled FROM usuarios ORDER BY id DESC');
    const totalRegistros = await count(db, 'SELECT COUNT(*) AS n FROM asistencias');

    return html(`<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Gestión de Analistas | Alarcón</title>
    <meta name="theme-color" content="#e77e01">
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <link rel="stylesheet" href="../Estilos/style1.css">
    <style>
        .admin-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: var(--gap); margin-bottom: 6px; }
        .admin-grid .card { margin-bottom: 0; }
        .role-badge-admin { background: var(--brand-soft); color: var(--brand-300); border: 1px solid rgba(231, 126, 1, 0.35); }
        .danger-stats { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
        .danger-warn { color: rgba(255, 85, 85, 0.85); font-size: 0.8rem; margin: 0 0 16px; }
        .metric-chip { border: 1px solid var(--border); }
        .table .btn { white-space: nowrap; }
        @media (max-width: 768px) { .admin-grid { grid-template-columns: 1fr; } }
    </style>
</head>
<body>
    <div class="noise-overlay"></div>
    <div class="ambient-mesh"></div>

    <div class="shell shell-wide">
        <header class="topbar">
            <div class="topbar-brand">
                <div class="topbar-logo"></div>
                <div>
                    <h1 class="topbar-title">GESTIÓN DE ANALISTAS</h1>
                    <span class="topbar-subtitle">Control de acceso · Privilegios de administrador</span>
                </div>
            </div>
            <div class="topbar-actions">
                <span class="badge badge-brand"><i class="pulse-dot" style="display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--brand);box-shadow:0 0 8px var(--brand);animation:blink 1.6s infinite;"></i> Modo admin</span>
                <a href="health.php" class="btn btn-ghost" title="Diagnostico de salud">HEALTH</a>
                <a href="security_log.php" class="btn btn-ghost" title="Eventos de seguridad">SEC LOG</a>
                <a href="backup_db.php" class="btn btn-ghost" title="Descargar respaldo SQL">💾 BACKUP BD</a>
                <a href="export_xlsx.php" class="btn btn-ghost" title="Exportar asistencias a Excel (XLSX)">📊 XLSX</a>
                <a href="control.php?export=completo" class="btn btn-ghost">
                    <svg fill="currentColor" viewBox="0 0 24 24" width="14" height="14"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"></path></svg>
                    EXPORTAR TODO
                </a>
                <a href="control.php" class="btn btn-brand">← VOLVER</a>
            </div>
        </header>

        ${mensaje ? `<div class="alert ${tipo === 'ok' ? 'alert-ok' : 'alert-err'}">${escapeHtml(mensaje)}</div>` : ''}
        ${renderReport(informe)}

        <div class="admin-grid">
            <div class="card card-accent-success">
                <h2 class="card-title">➕ AGREGAR PERSONA</h2>
                <p class="card-desc">Registra una nueva persona en la base de datos.</p>
                <form method="POST">
                    ${csrfField(session)}
                    <div class="form-grid">
                        <div class="field"><label>ID (Automático)</label><input type="text" class="input" value="AUTO" readonly></div>
                        <div class="field"><label>Nombre *</label><input type="text" class="input" name="nuevo_nombre" placeholder="Juan Pérez" required maxlength="120"></div>
                        <div class="field"><label>Cédula</label><input type="text" class="input" name="nuevo_cedula" placeholder="12345678" maxlength="20"></div>
                        <div class="field"><label>Empresa</label><input type="text" class="input" name="nuevo_empresa" placeholder="Empresa / Institución" maxlength="150"></div>
                        <div class="field"><label>Tipo *</label><input type="text" class="input" name="nuevo_tipo" placeholder="VIP" required maxlength="60"></div>
                    </div>
                    <button type="submit" name="agregar_persona" class="btn btn-success">✨ AGREGAR</button>
                </form>
            </div>

            <div class="card">
                <h2 class="card-title">📥 IMPORTAR EXCEL MULTI-HOJA</h2>
                <p class="card-desc">Sube un archivo <b>.xlsx</b> (con varias hojas/partes) o <b>.csv</b>. Cada hoja se convierte en una categoría y las columnas se detectan automáticamente.</p>
                <form method="POST" enctype="multipart/form-data">
                    ${csrfField(session)}
                    <div class="file-row">
                        <input type="file" class="file-input" name="csv_file" accept=".xlsx,.csv" required>
                        <button type="submit" name="importar_csv" class="btn btn-brand">📊 IMPORTAR</button>
                    </div>
                    <p style="font-size:0.62rem; color:var(--text-muted); margin:10px 0 0; letter-spacing:0.05em;">SÓLO SE IMPORTAN LAS COLUMNAS PRESENTES EN EL LIBRO.</p>
                </form>
            </div>

            <div class="card">
                <h2 class="card-title">👤 CREAR ANALISTA</h2>
                <p class="card-desc">Mínimo 8 caracteres, con letras y números.</p>
                <form method="POST">
                    ${csrfField(session)}
                    <div class="form-grid">
                        <div class="field"><label>Usuario *</label><input type="text" class="input" name="username" required minlength="3" maxlength="40" placeholder="ej. LEMM"></div>
                        <div class="field"><label>Contraseña *</label><input type="password" class="input" name="password" required minlength="8" autocomplete="new-password"></div>
                        <div class="field"><label>Nombre</label><input type="text" class="input" name="nombre_completo" maxlength="120"></div>
                        <div class="field"><label>Rol</label>
                            <select name="rol" class="select">
                                <option value="analista">Analista</option>
                                <option value="admin">Administrador</option>
                                <option value="stack">Solo lectura</option>
                            </select>
                        </div>
                    </div>
                    <button type="submit" name="crear_usuario" class="btn btn-brand">REGISTRAR</button>
                </form>
            </div>
        </div>

        <h2 class="section-title">ANALISTAS REGISTRADOS</h2>
        <div class="table-shell">
            <table class="table">
                <thead><tr><th>Usuario</th><th>Nombre</th><th>Rol</th><th style="width:130px;">Acción</th></tr></thead>
                <tbody>
                    ${usuarios
                        .map(
                            (u) => `<tr>
                        <td style="font-weight: 800;">${escapeHtml(u.username)}</td>
                        <td>${escapeHtml(u.nombre_completo || 'N/A')}</td>
                        <td>${renderBadge(u.rol)}</td>
                        <td>${
                            u.rol !== 'admin'
                                ? `<form method="POST" onsubmit="return confirm('¿Eliminar a este analista? Esta acción no se puede deshacer.')" style="margin:0;">
                                    ${csrfField(session)}
                                    <input type="hidden" name="eliminar_id" value="${toInt(u.id)}">
                                    <button type="submit" class="btn btn-del-ghost btn-sm">🗑 ELIMINAR</button>
                                </form>`
                                : '<span style="opacity: 0.35; font-size: 0.62rem; font-weight: 800; letter-spacing: 0.1em;">🔒 PROTEGIDO</span>'
                        }</td>
                    </tr>`
                        )
                        .join('')}
                </tbody>
            </table>
        </div>

        <div class="card card-accent-danger">
            <div class="danger-stats">
                <h2 class="card-title" style="margin:0;">⚠️ ZONA DE PELIGRO</h2>
                <span class="badge badge-danger">📊 Registros: <strong>${totalRegistros}</strong></span>
            </div>
            <p class="danger-warn"><strong>ADVERTENCIA:</strong> Esto eliminará TODOS los registros de asistencia permanentemente.</p>
            <form method="POST" onsubmit="return confirm('⚠️ ¿ESTÁS SEGURO? Se borrará toda la base de datos de asistencias.')">
                ${csrfField(session)}
                <button type="submit" name="limpiar_asistencias" class="btn btn-danger">🗑️ ELIMINAR TODO</button>
            </form>
        </div>

        <footer class="page-footer">
            <span>ALARCÓNSEGURIDAD © 2026 — Sistema de control de acceso</span>
            <span>ADMIN: <b>${escapeHtml(session.u)}</b></span>
        </footer>
    </div>
</body>
</html>`);
}
