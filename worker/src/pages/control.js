// ============================================================
// Panel de control (app/control.php)
// ============================================================
import { all, count, first, run } from '../db.js';
import { requireAuth } from '../http.js';
import { mantenimientoAutomatico, mantenimientoEstado } from '../maintenance.js';
import { qrTokens } from '../qr.js';
import { logSecurityEvent, securityAlertsEvaluate } from '../security.js';
import { csrfToken, csrfVerify, isAuthed, touchSession } from '../session.js';
import { masterPanel, modalsHtml, monitorCard, headerHtml } from '../templates.js';
import {
    clientIp,
    csvRow,
    currentTurno,
    escapeHtml,
    html,
    json,
    localNow,
    localNowMinus,
    redirect,
    text,
    toInt,
    truncate,
    userAgent,
} from '../util.js';

const PALETA = ['#ffa02e', '#00f2ff', '#70ff70', '#ff7eb3', '#ffca28', '#bd93f9', '#c3269c', '#8cba79', '#ff8533', '#00d4ff', '#ff6b6b', '#4ecdc4'];

function jsonForScript(value) {
    return JSON.stringify(value).replace(/</g, '\\u003C');
}

function todayFile(env) {
    const d = localNow(env).slice(0, 10);
    const [y, m, dd] = d.split('-');
    return { dmy: `${dd}-${m}`, ymd: d };
}

function withBom(body) {
    return '\uFEFF' + body;
}

function csvResponse(env, filename, body) {
    return new Response(withBom(body), {
        status: 200,
        headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-store, no-cache',
        },
    });
}

export async function handleControl(state) {
    const auth = requireAuth(state);
    if (auth) return auth;

    const { req, url, db, env, session } = state;
    const method = req.method.toUpperCase();

    // ---- Logout (auth.php) ----
    if (url.searchParams.has('logout')) {
        const tk = url.searchParams.get('csrf') || '';
        if (csrfVerify(session, tk)) {
            state.clearSession = true;
        }
        return redirect('/index.php');
    }

    // ---- Cambio de turno ----
    if (method === 'POST' && state.form?.has('set_shift')) {
        if (!csrfVerify(session, state.form.get('csrf_token'))) return text('ERROR');
        const shift = String(state.form.get('set_shift') || '').trim();
        if (['Mañana', 'Tarde', 'Nocturno'].includes(shift)) {
            session.t = shift;
            return text('OK');
        }
        return text('ERROR');
    }

    // ---- Registro rápido ----
    if (method === 'POST' && state.form?.has('registro_rapido')) {
        if (session.r === 'stack') return json({ ok: false, msg: 'Sin permisos' });
        if (!csrfVerify(session, state.form.get('csrf_token'))) {
            return json({ ok: false, msg: 'Token CSRF inválido' });
        }
        const nombre = String(state.form.get('nombre') || '').trim();
        const cedula = String(state.form.get('cedula') || '').trim();
        const tipo = String(state.form.get('tipo') || '').trim() || 'GENERAL';
        const mesa = String(state.form.get('mesa') || '').trim();
        const empresa = String(state.form.get('empresa') || '').trim();
        const cond = String(state.form.get('condicion') || '').trim();
        const obs = String(state.form.get('observacion') || '').trim();

        if (nombre === '' || cedula === '') {
            return json({ ok: false, msg: 'Nombre y cédula son obligatorios' });
        }

        try {
            const nuevoId = Number(
                (await first(db, 'SELECT COALESCE(MAX(id), 0) + 1 AS id FROM asistencias'))?.id || 1
            );
            const ahora = localNow(env);
            await run(
                db,
                `INSERT INTO asistencias
                 (id, nombre, cedula, estado, tipo, mesa, empresa, observacion, condicion, analista,
                  fecha_registro, fecha_actualizacion, sync_epoch)
                 VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                nuevoId,
                nombre,
                cedula,
                tipo,
                mesa,
                empresa,
                obs,
                cond,
                session.u,
                ahora,
                ahora,
                Math.floor(Date.now() / 1000)
            );
            return json({ ok: true, id: nuevoId, msg: 'Persona registrada' });
        } catch (err) {
            return json({ ok: false, msg: String(err.message || err) });
        }
    }

    // ---- Marcar asistencia (AJAX, includes/endpoints.php) ----
    if (method === 'POST' && state.form?.has('ajax_id')) {
        if (!csrfVerify(session, state.form.get('csrf_token'))) return text('ERROR: Token de sesión inválido');
        if (session.r === 'stack') return text('ERROR: Rol sin permisos');

        const id = toInt(state.form.get('ajax_id'), 0);
        const acc = String(state.form.get('accion') || '');
        if (!id || !['entrar', 'quitar'].includes(acc)) return text('ERROR: Acción inválida');

        const token = String(state.form.get('token') || '');
        const persona = await first(db, 'SELECT id, estado FROM asistencias WHERE id = ?', id);
        if (!persona) return text('ERROR: Persona no encontrada');

        const tokens = await qrTokens(env, id);
        if (token !== tokens.full && token !== tokens.short && token !== tokens.legacy) {
            return text('ERROR: Token inválido');
        }

        const ip = clientIp(req);
        const ua = truncate(userAgent(req), 400);

        try {
            const cutoff = localNowMinus(env, 60);
            const marcas = await count(
                db,
                'SELECT COUNT(*) AS n FROM asistencia_log WHERE analista = ? AND fecha_cambio >= ?',
                session.u,
                cutoff
            );
            if (marcas >= 60) {
                await logSecurityEvent(state, {
                    username: session.u,
                    ip,
                    evento: 'Marcado masivo bloqueado',
                    detalle: 'Superado limite de 60 marcados/min',
                });
                return text('ERROR: Demasiadas acciones. Espere un momento.');
            }

            const nuevo = acc === 'entrar' ? 'SI' : '';
            const ahora = localNow(env);
            const epoch = Math.floor(Date.now() / 1000);
            await db.batch([
                db
                    .prepare(
                        `UPDATE asistencias
                            SET estado = ?, analista = ?, fecha_actualizacion = ?, sync_epoch = ?
                          WHERE id = ?`
                    )
                    .bind(nuevo, session.u, ahora, epoch, id),
                db
                    .prepare(
                        `INSERT INTO asistencia_log
                         (id_persona, estado_anterior, estado_nuevo, analista, ip_address, user_agent, fecha_cambio)
                         VALUES (?, ?, ?, ?, ?, ?, ?)`
                    )
                    .bind(id, persona.estado ?? '', nuevo, session.u, ip, ua, ahora),
            ]);
            await securityAlertsEvaluate(state);
            return text('OK');
        } catch (err) {
            return text('ERROR: ' + String(err.message || err));
        }
    }

    // ---- Auditoría paginada ----
    if (url.searchParams.has('auditoria')) {
        const page = Math.max(1, toInt(url.searchParams.get('page'), 1));
        const per = Math.max(5, Math.min(50, toInt(url.searchParams.get('per'), 10)));
        const off = (page - 1) * per;
        const filtro = String(url.searchParams.get('filtro') || '');

        try {
            let where = '';
            const params = [];
            if (filtro !== '') {
                where = 'WHERE lower(l.analista) LIKE lower(?) OR lower(a.nombre) LIKE lower(?) OR l.estado_nuevo = ?';
                params.push(`%${filtro}%`, `%${filtro}%`, filtro);
            }
            const total = await count(
                db,
                `SELECT COUNT(*) AS n FROM asistencia_log l LEFT JOIN asistencias a ON l.id_persona = a.id ${where}`,
                ...params
            );
            const rows = await all(
                db,
                `SELECT l.id_log, l.id_persona, l.estado_anterior, l.estado_nuevo, l.analista, l.fecha_cambio,
                        a.nombre, a.cedula, a.mesa, l.ip_address, l.user_agent
                   FROM asistencia_log l
                   LEFT JOIN asistencias a ON l.id_persona = a.id
                   ${where}
                  ORDER BY l.id_log DESC
                  LIMIT ? OFFSET ?`,
                ...params,
                per,
                off
            );
            return json({ total, page, per, data: rows });
        } catch (err) {
            return json({ error: String(err.message || err) });
        }
    }

    // ---- Estadísticas por turno ----
    if (url.searchParams.has('stats_turno')) {
        try {
            const rows = await all(
                db,
                `SELECT analista AS turno, COUNT(*) AS total,
                        SUM(CASE WHEN estado = 'SI' THEN 1 ELSE 0 END) AS presentes
                   FROM asistencias
                  WHERE analista <> ''
                  GROUP BY analista
                  ORDER BY presentes DESC`
            );
            return json(rows);
        } catch (err) {
            return json({ error: String(err.message || err) });
        }
    }

    // ---- Stream de auditoría (endpoints.php) ----
    if (url.searchParams.has('audit_stream')) {
        try {
            const rows = await all(
                db,
                `SELECT l.id_log, l.id_persona, l.estado_anterior, l.estado_nuevo, l.analista, l.fecha_cambio,
                        a.nombre, a.mesa, a.tipo
                   FROM asistencia_log l
                   LEFT JOIN asistencias a ON l.id_persona = a.id
                  ORDER BY l.id_log DESC
                  LIMIT 20`
            );
            return json(rows);
        } catch (err) {
            return json({ error: String(err.message || err) });
        }
    }

    // ---- Exportación CSV ----
    if (url.searchParams.has('export')) {
        if (session.r !== 'admin') return text('Acceso denegado', 403);
        const tipo = url.searchParams.get('export');
        const { dmy } = todayFile(env);

        const selectRows = async (estado) =>
            all(
                db,
                `SELECT id, nombre, cedula, estado, analista, tipo
                   FROM asistencias WHERE estado = ? ORDER BY nombre`,
                estado
            );

        if (tipo === 'completo') {
            let body = '';
            for (const [estado, etiqueta] of [
                ['SI', 'PRESENTES'],
                ['', 'NO PRESENTES'],
            ]) {
                const rows = await selectRows(estado);
                body += csvRow([`=== ${etiqueta} (${rows.length}) ===`]);
                if (rows.length) {
                    body += csvRow(['ID', 'Nombre', 'Cedula', 'Estado', 'Analista', 'Tipo']);
                    for (const r of rows) {
                        body += csvRow([r.id, r.nombre, r.cedula, r.estado, r.analista, r.tipo]);
                    }
                }
            }
            return csvResponse(env, `Registro_Alarcon_${dmy}.csv`, body);
        }

        const presentes = tipo === 'presentes';
        const rows = await selectRows(presentes ? 'SI' : '');
        let body = csvRow(['ID', 'Nombre', 'Cedula', 'Estado', 'Analista', 'Tipo']);
        for (const r of rows) {
            body += csvRow([r.id, r.nombre, r.cedula, r.estado, r.analista, r.tipo]);
        }
        return csvResponse(
            env,
            `${presentes ? 'Presentes' : 'Faltantes'}_Alarcon_${dmy}.csv`,
            body
        );
    }

    // ---- SYNC incremental ----
    if (url.searchParams.has('sync')) {
        const since = Math.max(0, toInt(url.searchParams.get('since'), 0));
        try {
            const resp = { t: Math.floor(Date.now() / 1000) };
            if (since > 0) {
                const rows = await all(
                    db,
                    `SELECT a.id, a.estado,
                            (SELECT l.analista FROM asistencia_log l WHERE l.id_persona = a.id ORDER BY l.id_log DESC LIMIT 1) AS ultimo_analista,
                            (SELECT l.estado_nuevo FROM asistencia_log l WHERE l.id_persona = a.id ORDER BY l.id_log DESC LIMIT 1) AS ultimo_estado,
                            (SELECT l.fecha_cambio FROM asistencia_log l WHERE l.id_persona = a.id ORDER BY l.id_log DESC LIMIT 1) AS ultimo_cambio
                       FROM asistencias a
                      WHERE a.sync_epoch >= ?`,
                    since - 3
                );
                if (rows.length) {
                    const states = {};
                    const meta = {};
                    for (const r of rows) {
                        const rid = Number(r.id);
                        states[rid] = r.estado;
                        meta[rid] = {
                            analista: r.ultimo_analista ?? '',
                            estado: r.ultimo_estado ?? r.estado,
                            fecha: r.ultimo_cambio ?? '',
                        };
                    }
                    resp.data = states;
                    resp.meta = meta;
                }
            } else {
                const rows = await all(db, 'SELECT id, estado FROM asistencias');
                if (rows.length) {
                    const states = {};
                    for (const r of rows) states[Number(r.id)] = r.estado;
                    resp.data = states;
                }
            }
            return json(resp);
        } catch (err) {
            return json({ error: String(err.message || err) });
        }
    }

    // ---- Página HTML ----
    touchSession(session);
    if (!session.t) session.t = currentTurno(env);

    let dbLatency = 5;
    const t0 = Date.now();
    try {
        await first(db, 'SELECT 1 AS ok');
        dbLatency = Date.now() - t0;
    } catch {
        /* se muestra 5 ms por defecto */
    }

    const maint = await mantenimientoAutomatico({ db, env, ctx: state.ctx }, false);
    const maintEstado = await mantenimientoEstado(db);

    // Estadísticas por categoría
    const statsRows = await all(
        db,
        `SELECT COALESCE(NULLIF(tipo, ''), 'SIN CATEGORIA') AS categoria,
                COUNT(*) AS total,
                SUM(CASE WHEN estado = 'SI' THEN 1 ELSE 0 END) AS presentes
           FROM asistencias
          GROUP BY categoria
          ORDER BY categoria`
    );

    const cats = [];
    const catStats = {};
    const colorMap = {};
    let totalRegistros = 0;
    let totalSi = 0;
    statsRows.forEach((row, i) => {
        const cat = row.categoria || 'SIN CATEGORIA';
        const total = Number(row.total || 0);
        const si = Number(row.presentes || 0);
        cats.push(cat);
        catStats[cat] = { total, si };
        colorMap[cat] = PALETA[i % PALETA.length];
        totalRegistros += total;
        totalSi += si;
    });

    // Distribución horaria de ingresos
    const hourlyStats = new Array(24).fill(0);
    try {
        const rows = await all(
            db,
            `SELECT CAST(substr(fecha_cambio, 12, 2) AS INTEGER) AS hr, COUNT(*) AS cnt
               FROM asistencia_log
              WHERE estado_nuevo = 'SI'
              GROUP BY hr`
        );
        for (const r of rows) {
            const hr = Number(r.hr);
            if (hr >= 0 && hr < 24) hourlyStats[hr] = Number(r.cnt || 0);
        }
    } catch {
        /* sin datos horarios */
    }

    // Turnos / analistas
    let turnosData = [];
    try {
        turnosData = await all(
            db,
            `SELECT analista AS turno, COUNT(*) AS total,
                    SUM(CASE WHEN estado = 'SI' THEN 1 ELSE 0 END) AS presentes
               FROM asistencias
              WHERE analista <> ''
              GROUP BY analista
              ORDER BY presentes DESC`
        );
        turnosData = turnosData.map((r) => ({
            turno: r.turno,
            total: Number(r.total),
            presentes: Number(r.presentes),
        }));
    } catch {
        turnosData = [];
    }

    // Personas para el panel (13 columnas como espera panel.js)
    const personas = await all(
        db,
        `SELECT id, nombre, cedula, estado, tipo, mesa, observacion, condicion, empresa, extra
           FROM asistencias ORDER BY nombre`
    );
    const masterData = [];
    for (const r of personas) {
        const cat = r.tipo || 'SIN CATEGORIA';
        const color = colorMap[cat] || '#ffffff';
        const tokens = await qrTokens(env, r.id);
        masterData.push([
            r.id,
            r.nombre,
            r.cedula ?? '',
            r.estado ?? '',
            cat,
            color,
            tokens.full,
            r.mesa ?? '',
            r.observacion ?? '',
            r.condicion ?? '',
            r.empresa ?? '',
            r.extra ?? '',
            tokens.short,
        ]);
    }

    const isStack = session.r === 'stack';
    const isAdmin = session.r === 'admin';
    const inicial = String(session.u || 'A').charAt(0).toUpperCase();
    const dateStr = localNow(env).slice(0, 10);
    const hoy = dateStr.split('-').reverse().join('/');

    const analyticsFlow = isStack
        ? ''
        : `        <div class="section-head analytics-head">
            <h2>📊 ANALYTICS Y FLUJO DE INGRESOS</h2>
            <span class="section-sub"><span class="live-dot small"></span> Distribución horaria · Turno: <b id="current-shift-label">${escapeHtml(session.t)}</b></span>
        </div>
        <div class="analytics-grid analytics-flow-grid">
            <div class="card analytics-card analytics-card-chart">
                <h3 class="analytics-title">FLUJO HORARIO DE ASISTENCIAS</h3>
                <div class="analytics-chart-box"><canvas id="flowChart"></canvas></div>
            </div>
            <div class="card analytics-card analytics-card-stream">
                <h3 class="analytics-title">⚡ ACTIVITY STREAM (EN VIVO)</h3>
                <div id="audit-stream-box" class="activity-stream-box">
                    <div class="activity-stream-empty">Cargando flujo de actividad...</div>
                </div>
            </div>
        </div>

        <div class="section-head" style="margin-top: 10px;">
            <h2>📈 ANALYTICS AVANZADO</h2>
            <span class="section-sub"><span class="live-dot small"></span> Distribución por categoría y turno</span>
        </div>
        <div class="analytics-grid analytics-advanced-grid">
            <div class="card analytics-card">
                <h3 class="analytics-title">CATEGORÍAS — INGRESOS POR GRUPO</h3>
                <div class="analytics-chart-box analytics-chart-box-tall"><canvas id="catBarChart"></canvas></div>
            </div>
            <div class="card analytics-card analytics-card-pie">
                <h3 class="analytics-title">TURNOS — DISTRIBUCIÓN</h3>
                <div class="analytics-pie-box"><canvas id="turnoPieChart"></canvas></div>
                <div id="turno-leyenda" class="analytics-legend"></div>
            </div>
        </div>
`;

    const catSummary = isStack
        ? ''
        : `        <div class="section-head">
            <h2>Resumen de Categorías</h2>
            <span class="section-sub"><span class="live-dot small"></span> Monitoreo en tiempo real</span>
        </div>
        <div class="stat-grid" id="cat-summary">
${cats
    .map((c) => {
        const total = catStats[c].total;
        const si = catStats[c].si;
        const pct = total > 0 ? Math.round((si / total) * 100) : 0;
        return `            <div class="stat-card ${pct >= 100 ? 'completed' : ''}" style="color: ${colorMap[c]};">
                <span class="stat-icon"></span>
                <span class="stat-cat">${escapeHtml(c)}</span>
                <b>
                    <span class="si-val">${si}</span>
                    <span class="slash">/</span>
                    <span class="total-val">${total}</span>
                    <small class="percent">${pct}%</small>
                </b>
                <div class="progress-bar-container">
                    <div class="progress-fill" style="width: ${pct}%;"></div>
                </div>
            </div>`;
    })
    .join('\n')}
        </div>
`;

    const tabs = isStack
        ? ''
        : `            <div class="tabs">
                <button class="tab active" onclick="setCat('TODOS', this)">
                    <span>TODOS</span>
                    <span class="tab-num" id="count-TODOS">${totalSi} / ${totalRegistros}</span>
                </button>
${cats
    .map(
        (c) => `                <button class="tab" onclick="setCat('${escapeHtml(c).replace(/'/g, "\\'")}', this)" style="--cat: ${colorMap[c]};">
                    <span>${escapeHtml(String(c).toUpperCase())}</span>
                    <span class="tab-num">${catStats[c].si} / ${catStats[c].total}</span>
                </button>`
    )
    .join('\n')}
            </div>`;

    const filtros = isStack
        ? ''
        : `                <button class="btn-filter active" id="f-todos" onclick="setFiltroEstado('todos', this)">TODOS</button>
                <button class="btn-filter" id="f-porllegar" onclick="setFiltroEstado('porllegar', this)">POR LLEGAR</button>`;

    const porLlegarExtra = isStack
        ? ''
        : `                <select class="select cond-filtro" id="filtro-cond" onchange="setFiltroCondicion(this.value)">
                    <option value="">TODAS LAS CONDICIONES</option>
                </select>`;

    const botonesExtra = isStack
        ? ''
        : `                    <button class="btn-filter" onclick="abrirRegistroRapido()" title="Registro rápido de persona">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"></path>
                        </svg>
                        <span>REGISTRO</span>
                    </button>
                    <button class="btn-filter" onclick="exportarPDF()" title="Exportar reporte a PDF">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="14 2 6 2 1 8 1 22 6 22"></polyline>
                            <path d="M16 22v-2a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v2"></path>
                        </svg>
                        <span>PDF</span>
                    </button>`;

    const auditBlock = isStack
        ? ''
        : `        <div class="section-head" style="margin-top: 30px;">
            <h2>📜 HISTORIAL DE AUDITORÍA</h2>
            <span class="section-sub"><span class="live-dot small"></span> Últimos movimientos de entrada y salida</span>
        </div>
        <div class="card" style="margin:0; padding:0; background:var(--bg-card); border:1px solid var(--border); border-radius:var(--r-lg); backdrop-filter:blur(12px); overflow:hidden;">
            <div class="audit-head" style="padding:16px 22px; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; gap:10px;">
                <div class="audit-head-left" style="display:flex; align-items:center; gap:10px;">
                    <input type="text" id="aud-filtro" placeholder="Filtrar analista, persona o estado…" style="padding:8px 12px; border-radius:8px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.8rem;">
                    <span id="aud-total" style="font-size:0.7rem; color:var(--text-muted); background:rgba(255,255,255,0.05); padding:4px 10px; border-radius:20px; border:1px solid var(--border);">Total: 0</span>
                </div>
                <div class="aud-paginacion" style="display:flex; gap:6px;"></div>
            </div>
            <div id="aud-listado" style="max-height:420px; overflow-y:auto; font-size:0.82rem;">
                <div style="padding:24px; text-align:center; color:var(--text-muted);">Cargando auditoría…</div>
            </div>
        </div>
`;

    return html(`<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Panel Control | Alarcón</title>
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <meta name="theme-color" content="#e77e01">
    <meta name="csrf-token" content="${escapeHtml(csrfToken(session))}">
    <link rel="manifest" href="../manifest.json">
    <link rel="stylesheet" href="../Estilos/panel.css?v=39">
    <meta name="mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-title" content="Alarcón">
    <meta name="apple-mobile-web-app-status-bar-style" content="black">
</head>
<body>
    <div class="noise-overlay"></div>
    <div class="ambient-mesh"></div>
    <div class="ambient-particles" aria-hidden="true">
        <span class="orb orb-1"></span>
        <span class="orb orb-2"></span>
        <span class="orb orb-3"></span>
    </div>
    <div class="spotlight" aria-hidden="true"></div>
    <div class="container">
${headerHtml(session, { dbLatency, mantenimientoEstado: maintEstado, secure: url.protocol === 'https:', initials: inicial })}
${isAdmin ? masterPanel(cats, catStats, colorMap) : ''}
${isAdmin || isStack ? monitorCard(totalSi, totalRegistros) : ''}
${analyticsFlow}
        <div class="controls-bar ${isStack || isAdmin ? 'monitor-active' : ''}">
            <div class="search-wrap">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="11" cy="11" r="8"></circle>
                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                <input type="text" id="busq" placeholder="Buscar por nombre o cédula… ( / )" oninput="renderDebounced()" onkeyup="renderDebounced()" title="Escribe para buscar · tecla / para enfocar">
                <span class="search-count" id="busq-count"></span>
                <button type="button" class="search-clear" id="busq-clear" onclick="clearSearch()" title="Limpiar búsqueda" aria-label="Limpiar búsqueda">✕</button>
            </div>
            <div class="stat-badge">
                <div class="live-status">
                    <span class="live-dot" id="live-dot"></span>
                    <span id="live-text">EN VIVO</span>
                    <span class="sync-time" id="sync-time">--:--:--</span>
                </div>
                <span class="stat-label">PERSONAS INGRESADAS</span>
                <b id="count">
                    <span class="stat-highlight">${totalSi}</span>
                    <span class="slash">/</span>
                    <span class="stat-total">${totalRegistros}</span>
                </b>
            </div>
        </div>

${catSummary}
        <div class="view-toolbar">
            <div class="filter-row">
${filtros}
                <button class="btn-filter active" id="f-presentes" onclick="setFiltroEstado('presentes', this)" style="pointer-events:${isStack ? 'none' : 'auto'}; opacity:${isStack ? '0.6' : '1'};">PRESENTES</button>
${porLlegarExtra}
                <button class="btn-filter" id="btn-kiosco" onclick="toggleKiosco()" title="Pantalla completa / modo kiosco">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M8 3H5a2 2 0 0 0-2 2v3M16 21h3a2 2 0 0 0 2-2v-3M3 16l3-3M21 16l-3-3"></path>
                    </svg>
                    <span>PANTALLA COMPLETA</span>
                </button>
${botonesExtra}
            </div>

${tabs}
        </div>

        <div class="section-head">
            <h2>Registro de Personas</h2>
            <span class="section-sub"><span class="live-dot small"></span>
                ${isStack ? `Solo ingresados · <b>${totalSi}</b> de ${totalRegistros}` : `Vista general · ${totalRegistros} registros`}
            </span>
        </div>
        <div id="lista"></div>

${auditBlock}
        <footer class="page-footer">
            <span>ALARCÓNSEGURIDAD © 2026 — Sistema de control de acceso en tiempo real</span>
            <span class="footer-mid"><span class="live-dot small"></span> SISTEMA OPERATIVO · ACCESO RESTRINGIDO</span>
            <span>SESIÓN: <b>${escapeHtml(session.u)}</b></span>
        </footer>
    </div>

    <button type="button" class="btn-top" id="btn-top" onclick="scrollToTop()" title="Volver arriba" aria-label="Volver arriba">↑</button>

${modalsHtml(session)}

    <script>
        window.USER_ROLE = ${jsonForScript(String(session.r || '').toUpperCase())};
        window.USUARIO_ACTUAL = ${jsonForScript(session.u || '')};
        window.masterData = ${jsonForScript(masterData)};
        window.TURNOS_DATA = ${jsonForScript(turnosData)};
        window.HOURLY_DATA = ${jsonForScript(hourlyStats)};
        window.CAT_STATS = ${jsonForScript(cats.map((c) => ({ cat: c, total: catStats[c].total, si: catStats[c].si, color: colorMap[c] })))};
    </script>

    <script src="../scripts/lib/jspdf.umd.min.js"></script>
    <script src="../scripts/lib/qrcode.min.js"></script>
    <script src="../scripts/lib/html5-qrcode.min.js"></script>
    <script src="../scripts/lib/chart.min.js"></script>
    <script src="../scripts/control-page.js?v=1"></script>
    <script src="../scripts/panel.js?v=39"></script>
    <script src="../scripts/interact.js?v=39"></script>
</body>
</html>`);
}
