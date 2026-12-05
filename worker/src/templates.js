// ============================================================
// Plantillas HTML compartidas (header, paneles, modales)
// ============================================================
import { csrfToken } from './session.js';
import { escapeHtml, turnoIcon } from './util.js';

function displayDate(sqlDate) {
    const s = String(sqlDate || '');
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s);
    if (!m) return s;
    return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`;
}

export function headerHtml(session, opts = {}) {
    const {
        dbLatency = 5,
        mantenimientoEstado = null,
        secure = false,
        logoutHref = 'control.php?logout=1&csrf=' + encodeURIComponent(csrfToken(session)),
        initials = null,
        currentHref = 'control.php',
    } = opts;

    const rol = String(session?.r || '');
    const isStack = rol === 'stack';
    const isAdmin = rol === 'admin';
    const inicial = initials ?? String(session?.u || 'A').charAt(0).toUpperCase();
    const turno = session?.t || 'Mañana';

    let tooltip = 'Estado de la base de datos y latencia';
    if (mantenimientoEstado?.proxima_ejecucion) {
        tooltip += ` · Próximo mantenimiento automático: ${displayDate(mantenimientoEstado.proxima_ejecucion)}`;
    }

    return `<header class="dash-header">
    <div class="brand-section">
        <div class="logo-nav"></div>
        <div class="header-titles">
            <span class="kicker">Sistema de Control de Acceso</span>
            <div class="brand-badge">
                <h1>ALARCÓN<span>SEGURIDAD</span></h1>
            </div>
        </div>
    </div>

    <div class="user-widget">
        <div class="header-top-row">
            <div class="header-clock" id="header-clock" title="Hora y Fecha Operativa del Sistema">
                <span class="clock-time" id="clock-time">--:--:--</span>
                <span class="clock-date" id="clock-date">-- --- ----</span>
            </div>
            <div class="mode-badge-db" title="${escapeHtml(tooltip)}">
                🟢 DB <span id="db-latency">${escapeHtml(dbLatency)}</span>ms
            </div>
            <div class="shift-wrapper">
                <div id="shift-badge" class="select-shift" style="cursor: default; display: inline-flex; align-items: center; gap: 6px;" title="Turno Operativo Automático según la hora">${turnoIcon(turno)} ${escapeHtml(turno)}</div>
            </div>
            <button type="button" class="btn-theme" id="btn-theme" onclick="toggleTheme()" title="Cambiar tema">🌙</button>
            <button type="button" class="btn-theme" id="btn-fullscreen" onclick="toggleFullScreen()" title="Pantalla Completa (F11)">⛶</button>
            <button type="button" class="btn-theme" id="btn-shortcuts" onclick="toggleShortcutsModal()" title="Atajos de teclado (?)">⌨️</button>
            ${!isStack ? `<button type="button" class="btn-theme" id="btn-temas" onclick="toggleTemas()" title="Seleccionar tema" aria-label="Seleccionar tema">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M12 3a9 9 0 1 0 0 18c1.66 0 2.5-1 2.5-2.2 0-1.2-.83-1.8-.83-2.8 0-1 .8-1.8 2-1.8H17a4 4 0 0 0 4-4c0-4.2-4-7.2-9-7.2Z"></path>
                    <circle cx="7.5" cy="11.5" r="1.1" fill="currentColor" stroke="none"></circle>
                    <circle cx="10" cy="7.5" r="1.1" fill="currentColor" stroke="none"></circle>
                    <circle cx="14.5" cy="7.5" r="1.1" fill="currentColor" stroke="none"></circle>
                    <circle cx="17.5" cy="11" r="1.1" fill="currentColor" stroke="none"></circle>
                </svg>
            </button>` : ''}
            ${secure ? '<div class="badge-secure">🔒 HTTPS</div>' : ''}
        </div>

        <div class="header-bottom-row">
            <div class="header-actions">
            ${!isStack ? `<button class="btn-scan-main" onclick="startScanner()" title="Escanear código QR">
                    <svg viewBox="0 0 24 24" width="12" height="10" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M3 7V5a2 2 0 0 1 2-2h2"></path>
                        <path d="M17 3h2a2 2 0 0 1 2 2v2"></path>
                        <path d="M21 17v2a2 2 0 0 1-2 2h-2"></path>
                        <path d="M7 21H5a2 2 0 0 1-2-2v-2"></path>
                        <line x1="7" y1="12" x2="17" y2="12"></line>
                    </svg>
                    <span>ESCANEAR</span>
                </button>` : ''}

            ${!isStack ? `<a href="exportar_qrs.php" class="btn-scan-main" title="Exportar todos los QR">
                <svg viewBox="0 0 24 24" width="12" height="10" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M3 3h7v7H3z"></path>
                    <path d="M14 3h7v7h-7z"></path>
                    <path d="M14 14h7v7h-7z"></path>
                    <path d="M3 14h3v3H3z"></path>
                    <path d="M7 14h3v3H7z"></path>
                    <path d="M11 14h2v2h-2z"></path>
                    <path d="M14 11h3v3h-3z"></path>
                    <path d="M18 11h3v3h-3z"></path>
                    <path d="M11 18h3v3h-3z"></path>
                    <path d="M17 18h3v3h-3z"></path>
                </svg>
                <span>EXPORTAR QR</span>
            </a>` : ''}

            ${isAdmin ? `<a href="admin_usuarios.php" class="btn-scan-main" title="Panel de Administración">
                <svg viewBox="0 0 24 24" width="12" height="10" fill="none" stroke="currentColor" stroke-width="2.5">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                    <circle cx="9" cy="7" r="4"></circle>
                    <line x1="19" y1="8" x2="19" y2="14"></line>
                    <line x1="22" y1="11" x2="16" y2="11"></line>
                </svg>
                <span>PANEL ADMIN</span>
            </a>` : ''}
            </div>

            <button type="button" class="btn-sound" id="btn-sound" onclick="toggleSound()" title="Sonidos"></button>

            <div class="user-pill">
                <div class="user-avatar">${escapeHtml(inicial)}</div>
                <span class="user-name-text">${escapeHtml(session?.u || '')}</span>
                <span class="rol-badge">${escapeHtml(String(session?.r || 'analista').toUpperCase())}</span>
            </div>
            <a href="${logoutHref}" class="logout-btn">SALIR</a>
        </div>

        ${!isStack ? `<div id="tema-panel" class="tema-selector" style="display:none;">
            <span class="tema-title">Elegir tema</span>
            <button onclick="setTema('dark')">OSCURO</button>
            <button onclick="setTema('light')">CLARO</button>
            <button onclick="setTema('noche')">NOCHE</button>
            <button onclick="setTema('seguridad')">SEGURIDAD</button>
        </div>` : ''}
    </div>
</header>`;
}

export function masterPanel(cats, catStats, colorMap) {
    const rows = cats.map((c) => {
        const si = catStats[c]?.si || 0;
        const tot = catStats[c]?.total || 0;
        const per = tot > 0 ? Math.round((si / tot) * 100) : 0;
        const color = colorMap[c] || '#fff';
        return `<tr>
            <td style="font-weight: 800; color: ${color};">${escapeHtml(c)}</td>
            <td style="font-family: 'Syne'; font-weight: 800;">${tot}</td>
            <td style="color: var(--success); font-weight: 700;">${si}</td>
            <td style="color: var(--danger); opacity: 0.8;">${tot - si}</td>
            <td style="min-width: 150px;">
                <div style="display: flex; align-items: center; gap: 10px;">
                    <div class="progress-bar-container" style="margin: 0; flex: 1; background: rgba(255,255,255,0.03);">
                        <div class="progress-fill" style="width: ${per}%; background: ${color};"></div>
                    </div>
                    <span style="font-size: 0.75rem; font-weight: 800; min-width: 35px; text-align: right;">${per}%</span>
                </div>
            </td>
        </tr>`;
    }).join('');

    return `<div class="master-panel">
        <div style="display: flex; justify-content: space-between; align-items: center;">
            <h2 style="font-family: 'Syne', sans-serif; margin: 0; font-size: 1.4rem; color: var(--brand);">REPORTE BALANCE MAESTRO</h2>
            <span class="master-badge">ACCESO ADMIN</span>
        </div>
        <div class="master-table-wrap" style="overflow-x: auto; -webkit-overflow-scrolling: touch; margin: 0 -15px; padding: 0 15px;">
            <table class="master-table">
                <thead><tr><th>Categoría</th><th>Total</th><th>Presentes</th><th>Faltan</th><th>Progreso</th></tr></thead>
                <tbody>${rows}</tbody>
            </table>
        </div>
        <div style="display: flex; gap: 15px; margin-top: 25px; border-top: 1px solid var(--border); padding-top: 20px; flex-wrap: wrap;">
            <a href="control.php?export=presentes" class="btn-export presentes">
                <svg fill="currentColor" viewBox="0 0 24 24" style="width:16px"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"></path></svg>
                EXPORTAR PRESENTES
            </a>
            <a href="control.php?export=faltantes" class="btn-export faltantes">
                <svg fill="currentColor" viewBox="0 0 24 24" style="width:16px"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"></path></svg>
                EXPORTAR FALTANTES
            </a>
        </div>
    </div>`;
}

export function monitorCard(totalSi, totalRegistros) {
    return `<div class="monitor-card">
        <div class="monitor-info">
            <span class="monitor-subtitle">Métrica en tiempo real</span>
            <h2 class="monitor-title">Asistencia de Invitados</h2>
            <div class="monitor-metrics">
                <div class="metric-card">
                    <span class="metric-label">Han Ingresado</span>
                    <span class="metric-value metric-val-arrival" id="mon-si">${totalSi}</span>
                </div>
                <div class="metric-card">
                    <span class="metric-label">Faltan por Llegar</span>
                    <span class="metric-value metric-val-missing" id="mon-no">${totalRegistros - totalSi}</span>
                </div>
                <div class="metric-card">
                    <span class="metric-label">Total Invitados</span>
                    <span class="metric-value metric-val-total">${totalRegistros}</span>
                </div>
            </div>
        </div>
        <div class="chart-container">
            <canvas id="mainChart"></canvas>
            <div class="chart-center">
                <div id="mon-percent">0%</div>
                <span>LLEGADOS</span>
            </div>
        </div>
    </div>`;
}

export function modalsHtml(session) {
    return `<!-- UI MODALES -->
<div id="qr-modal" class="modal-overlay" onclick="if(event.target==this) closeQR()">
    <div class="modal-content">
        <span class="close-modal" onclick="closeQR()">✕</span>
        <div class="qr-name" id="qr-name">Nombre Persona</div>
        <div class="qr-container" id="qrcode"></div>
        <p style="color: var(--text-muted); font-size: 0.8rem;">Código QR permanente para acceso rápido</p>
        <button class="btn-filter" onclick="imprimirQR()" style="margin-top: 20px; width: 100%;">IMPRIMIR QR</button>
    </div>
</div>

<div id="scanner-overlay">
    <div id="reader"></div>
    <div class="scanner-status" id="scanner-status">Iniciando cámara…</div>
    <div class="scanner-controls">
        <button class="btn-scanner-close" onclick="stopScanner()">CERRAR ESCÁNER</button>
    </div>
</div>

<div id="confirm-modal" class="modal-overlay">
    <div class="confirm-card">
        <div class="confirm-avatar" id="conf-avatar">?</div>
        <div class="confirm-name" id="conf-name">Nombre Persona</div>
        <div class="confirm-details">
            <span class="confirm-tag" id="conf-cedula">V-00000000</span>
            <span class="confirm-tag" id="conf-cond" style="display:none;">CONDICIÓN</span>
            <span class="confirm-tag" id="conf-cat">CATEGORÍA</span>
            <span class="confirm-tag" id="conf-mesa" style="display:none;">MESA</span>
            <span class="confirm-tag" id="conf-empresa" style="display:none;">EMPRESA</span>
        </div>
        <div id="conf-extra" style="display:none; font-size:0.72rem; color:var(--text-muted); margin-top:8px; line-height:1.4;"></div>
        <div id="conf-alerta-reingreso" style="display:none; margin: 12px 0 4px; padding: 8px 12px; background: rgba(255, 160, 46, 0.15); border: 1px solid rgba(255, 160, 46, 0.45); border-radius: 8px; font-size: 0.74rem; font-weight: 700; color: #ffa02e; text-align: center; letter-spacing: 0.04em;">
            ⚠️ ATENCIÓN: ESTA PERSONA YA REGISTRÓ INGRESO
        </div>
        <div class="confirm-actions">
            <button class="btn-confirm-no" onclick="closeConfirmQR()">CANCELAR</button>
            <button class="btn-confirm-yes" onclick="executeConfirm()">MARCAR INGRESO</button>
        </div>
    </div>
</div>

<div id="modal-registro-rapido" class="modal-overlay" onclick="if(event.target==this) cerrarRegistroRapido()">
    <div class="modal-content">
        <span class="close-modal" onclick="cerrarRegistroRapido()">✕</span>
        <div style="font-family: var(--font-display); font-size: 1.3rem; color: var(--brand-3); font-weight: 800; margin-bottom: 20px;">REGISTRO RÁPIDO</div>
        <form id="form-registro-rapido" onsubmit="enviarRegistroRapido(event)">
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Nombre completo</label>
                <input type="text" id="rr-nombre" required placeholder="Ej: Juan Pérez" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Cédula</label>
                <input type="text" id="rr-cedula" required placeholder="Ej: 12345678" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Empresa / Organización</label>
                <input type="text" id="rr-empresa" placeholder="Ej: Seguridad C.A." style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Categoría / Tipo</label>
                <input type="text" id="rr-tipo" placeholder="GENERAL" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Mesa</label>
                <input type="text" id="rr-mesa" placeholder="Ej: Mesa 1" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Condición</label>
                <input type="text" id="rr-condicion" placeholder="Ej: Invitado VIP" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <div style="margin-bottom: 16px; text-align: left;">
                <label style="display:block; font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 6px;">Observación</label>
                <input type="text" id="rr-observacion" placeholder="Notas adicionales" style="width:100%; padding:12px; border-radius:10px; border:1px solid var(--border); background:rgba(255,255,255,0.03); color:var(--text-main); font-size:0.95rem;">
            </div>
            <input type="hidden" name="csrf_token" value="${csrfToken(session)}">
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                <button type="button" class="btn-confirm-no" onclick="cerrarRegistroRapido()">CANCELAR</button>
                <button type="submit" class="btn-confirm-yes">REGISTRAR PERSONA</button>
            </div>
        </form>
        <div id="rr-mensaje" style="margin-top:14px; font-size:0.78rem; min-height:20px;"></div>
    </div>
</div>

<div id="modal-shortcuts" class="modal-overlay" onclick="if(event.target==this) toggleShortcutsModal()">
    <div class="modal-content" style="max-width: 480px; text-align: left;">
        <span class="close-modal" onclick="toggleShortcutsModal()">✕</span>
        <div style="font-family: var(--font-display); font-size: 1.15rem; color: var(--brand-3); font-weight: 800; margin-bottom: 6px; display: flex; align-items: center; gap: 8px;">
            <span>⌨️</span> CENTRO DE CONTROL · ATAJOS
        </div>
        <p style="font-size: 0.72rem; color: var(--text-muted); margin-bottom: 18px; text-transform: uppercase; letter-spacing: 0.08em;">Operación rápida sin necesidad de ratón</p>
        <div style="display: flex; flex-direction: column; gap: 10px; font-size: 0.8rem;">
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 8px;">
                <span>Escanear código QR</span>
                <div><kbd style="background: rgba(231,126,1,0.18); color: var(--brand-3); border: 1px solid var(--brand); padding: 3px 8px; border-radius: 6px; font-weight: 800; font-family: monospace;">F2</kbd> o <kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">Espacio</kbd></div>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 8px;">
                <span>Buscar persona</span>
                <div><kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">/</kbd> o <kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">Ctrl + K</kbd></div>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 8px;">
                <span>Pantalla Completa (Kiosk)</span>
                <kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">F11</kbd>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 8px;">
                <span>Cerrar escáner / modal</span>
                <kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">Esc</kbd>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255,255,255,0.03); border: 1px solid var(--border); border-radius: 8px;">
                <span>Ver esta ayuda de atajos</span>
                <kbd style="background: rgba(255,255,255,0.08); padding: 3px 8px; border-radius: 6px; font-family: monospace;">?</kbd>
            </div>
        </div>
        <button type="button" class="btn-confirm-yes" onclick="toggleShortcutsModal()" style="margin-top: 18px; width: 100%;">ENTENDIDO</button>
    </div>
</div>`;
}
