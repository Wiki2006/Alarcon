// ============================================================
// Mapeo de columnas (app/mapear_columnas.php + procesar_mapeo.php)
// ============================================================
import { requireAdmin } from '../http.js';
import { impDetectarCampos, impNormalizar, impProcesarMapeo } from '../import.js';
import {
    importReportSave,
    importSessionDelete,
    importSessionGet,
    importSessionRows,
} from '../import_store.js';
import { csrfField, csrfVerify } from '../session.js';
import { headerHtml, modalsHtml } from '../templates.js';
import { escapeHtml, html, redirect, toInt } from '../util.js';

const CAMPOS_DISPONIBLES = [
    ['', '— Detectar automáticamente como dato adicional —'],
    ['nombre', 'Nombre y Apellido'],
    ['cedula', 'Cédula / Identificación'],
    ['empresa', '🏢 Empresa / Compañía / Organización'],
    ['mesa', 'Mesa'],
    ['condicion', 'Condición / Rol / Categoría'],
    ['observacion', 'Observación / Nota'],
    ['extra', '📋 Dato Adicional (Cargo, Teléfono, Placa...)'],
    ['estado', 'Estado (Ingresado/Presente)'],
    ['tipo', 'Tipo / Parte'],
    ['analista', 'Analista / Usuario'],
    ['id', 'Número / ID'],
];

const FIELD_NAMES = {
    nombre: 'nombre',
    cedula: 'cedula',
    empresa: 'empresa',
    mesa: 'mesa',
    condicion: 'condicion',
    observacion: 'observacion',
    extra: 'extra',
    estado: 'estado',
    tipo: 'tipo',
    analista: 'analista',
    id: 'id',
};

function errorRedirect(msg) {
    const q = new URLSearchParams({ import: 'error', msg });
    return redirect(`/app/admin_usuarios.php?${q.toString()}`);
}

/** Invierte {campo: idx} en {idx: campo}, ignorando claves auxiliares. */
function invertirMapa(mapa) {
    const out = {};
    for (const [campo, idx] of Object.entries(mapa || {})) {
        if (campo === '__extra') continue;
        if (Number.isInteger(idx)) out[idx] = campo;
    }
    return out;
}

export async function handleMapping(state) {
    const auth = requireAdmin(state);
    if (auth) return auth;

    const { req, url, db, env, session } = state;
    let token = String(url.searchParams.get('token') || '');

    if (req.method.toUpperCase() === 'POST') {
        token = String(state.form?.get('token') || token);
    }

    const meta = token ? await importSessionGet(db, token) : null;
    if (!meta) {
        return errorRedirect('❌ No hay datos de importación pendientes. Sube un archivo primero.');
    }

    let hojasMeta = [];
    try {
        hojasMeta = JSON.parse(meta.hojas || '[]');
    } catch {
        hojasMeta = [];
    }

    // ---- Confirmación del mapeo: importar ----
    if (req.method.toUpperCase() === 'POST' && state.form?.has('confirmar_mapeo')) {
        if (!csrfVerify(session, state.form.get('csrf_token'))) {
            return errorRedirect('❌ Token de seguridad inválido. Recarga la página.');
        }

        const mapeoPorHoja = {};
        let tieneNombreOCedula = false;

        for (const [key, value] of state.form.entries()) {
            const m = /^mapeo\[(\d+)\]\[(\d+)\]$/.exec(key);
            if (!m) continue;
            const h = Number(m[1]);
            const c = Number(m[2]);
            const campo = String(value || '');
            if (campo === '') continue;
            if (!mapeoPorHoja[h]) mapeoPorHoja[h] = {};
            mapeoPorHoja[h][c] = campo;
            if (campo === 'nombre' || campo === 'cedula') tieneNombreOCedula = true;
        }

        if (!tieneNombreOCedula) {
            return errorRedirect(
                'Debes asignar al menos una columna a "Nombre" o "Cédula" para poder importar.'
            );
        }

        try {
            const hojasMapeadas = [];
            for (let h = 0; h < hojasMeta.length; h++) {
                const filas = await importSessionRows(db, token, h);
                hojasMapeadas.push({
                    nombre: hojasMeta[h].nombre || `Hoja ${h + 1}`,
                    filas,
                    mapeo: mapeoPorHoja[h] || {},
                });
            }

            const informe = await impProcesarMapeo(
                { db, env },
                hojasMapeadas,
                session.u,
                meta.formato || 'xlsx'
            );
            await importSessionDelete(db, token);
            const reportToken = await importReportSave(db, env, session.u, informe);
            return redirect(`/app/admin_usuarios.php?import=ok&r=${encodeURIComponent(reportToken)}`);
        } catch (err) {
            return errorRedirect('❌ Error durante la importación: ' + String(err.message || err));
        }
    }

    // ---- GET: mostrar el mapeo detectado ----
    const columnasPorHoja = [];
    for (let h = 0; h < hojasMeta.length; h++) {
        const filas = await importSessionRows(db, token, h);
        const cabecera = filas[0] || [];
        const detectado = invertirMapa(impDetectarCampos(cabecera, meta.formato || 'xlsx'));

        const columnas = [];
        for (let idx = 0; idx < cabecera.length; idx++) {
            const raw = String(cabecera[idx] ?? '');
            columnas.push({
                indice: idx,
                nombre: raw !== '' ? raw : `(columna ${idx + 1})`,
                mapeado_a: detectado[idx] || '',
            });
        }

        columnasPorHoja.push({
            hoja_idx: h,
            nombre_hoja: hojasMeta[h].nombre || `Hoja ${h + 1}`,
            total_filas: filas.length,
            columnas,
        });
    }

    const hojasHtml = columnasPorHoja
        .map(
            (hojaData) => `<div style="margin-bottom: 32px;">
                <div class="hoja-titulo">
                    📋 Hoja: ${escapeHtml(hojaData.nombre_hoja)}
                    <span style="font-size:0.75rem; color:var(--text-muted); font-weight:400; margin-left:10px;">
                        (${hojaData.total_filas} filas)
                    </span>
                </div>
                <table class="tabla-mapeo">
                    <thead>
                        <tr>
                            <th style="width:30%;">Columna en tu archivo</th>
                            <th style="width:70%;">Asignar a campo del sistema</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${hojaData.columnas
                            .map(
                                (col) => `<tr>
                            <td><span class="col-nombre">${escapeHtml(col.nombre)}</span></td>
                            <td>
                                <select name="mapeo[${hojaData.hoja_idx}][${col.indice}]" class="mapeo-select">
                                    ${CAMPOS_DISPONIBLES.map(
                                        ([valor, etiqueta]) =>
                                            `<option value="${valor}" ${col.mapeado_a === valor ? 'selected' : ''}>${etiqueta}</option>`
                                    ).join('')}
                                </select>
                            </td>
                        </tr>`
                            )
                            .join('')}
                    </tbody>
                </table>
            </div>`
        )
        .join('');

    return html(`<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Mapear Columnas | Alarcón Seguridad</title>
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <link rel="stylesheet" href="../Estilos/panel.css?v=18">
    <style>
        .mapeo-container { max-width: 900px; margin: 40px auto; padding: 0 20px; }
        .mapeo-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--r-lg); padding: 30px; margin-bottom: 30px; backdrop-filter: blur(12px); }
        .hoja-titulo { font-family: var(--font-display); font-size: 1.3rem; color: var(--brand-3); margin-bottom: 20px; border-bottom: 2px solid var(--brand); padding-bottom: 10px; }
        .tabla-mapeo { width: 100%; border-collapse: collapse; margin-top: 15px; }
        .tabla-mapeo th { text-align: left; padding: 12px; color: var(--text-muted); font-size: 0.7rem; text-transform: uppercase; border-bottom: 1px solid var(--border); letter-spacing: 0.12em; }
        .tabla-mapeo td { padding: 12px; border-bottom: 1px solid rgba(255,255,255,0.03); font-size: 0.9rem; }
        .col-nombre { font-weight: 800; color: var(--text-main); background: rgba(255,255,255,0.03); padding: 10px 14px; border-radius: var(--r-md); border: 1px solid var(--border); }
        select.mapeo-select { width: 100%; padding: 10px 14px; border-radius: var(--r-md); border: 1px solid var(--border); background: rgba(255,255,255,0.03); color: var(--text-main); font-size: 0.9rem; }
        select.mapeo-select:focus { outline: none; border-color: var(--brand-3); box-shadow: 0 0 0 3px rgba(231,126,1,0.15); }
        .btn-confirmar { background: linear-gradient(135deg, var(--brand-3), var(--brand)); color: #0a0a0a; border: none; padding: 16px 32px; border-radius: var(--r-md); font-weight: 800; font-family: var(--font-display); font-size: 1rem; cursor: pointer; text-transform: uppercase; letter-spacing: 0.1em; transition: all 0.3s; box-shadow: 0 8px 24px var(--brand-glow); }
        .btn-confirmar:hover { transform: translateY(-2px); filter: brightness(1.1); }
        .btn-volver { background: rgba(255,255,255,0.05); color: var(--text-main); border: 1px solid var(--border); padding: 14px 24px; border-radius: var(--r-md); text-decoration: none; display: inline-block; margin-right: 12px; font-weight: 700; }
        .info-box { background: rgba(231,126,1,0.08); border: 1px solid rgba(231,126,1,0.24); border-radius: var(--r-md); padding: 16px; margin-bottom: 24px; font-size: 0.85rem; color: var(--text-main); }
        .info-box b { color: var(--brand-3); }
    </style>
</head>
<body>
    <div class="container">
        ${headerHtml(session, { secure: url.protocol === 'https:', mantenimientoEstado: null })}

        <div class="mapeo-container">
            <div class="mapeo-card">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px;">
                    <h2 style="font-family: var(--font-display); color: var(--brand-3); margin:0;">🗂️ Mapear Columnas</h2>
                    <a href="../app/admin_usuarios.php" class="btn-volver">← Volver</a>
                </div>

                <div class="info-box">
                    <b>Archivo:</b> ${escapeHtml(meta.nombre_archivo)} &nbsp;|&nbsp;
                    <b>Formato:</b> ${escapeHtml(String(meta.formato || '').toUpperCase())} &nbsp;|&nbsp;
                    <b>Hojas detectadas:</b> ${hojasMeta.length}
                </div>

                <p style="color: var(--text-muted); font-size: 0.85rem; margin-bottom: 24px;">
                    Revisa que cada columna de tu archivo esté asignada al campo correcto.
                    Las columnas que no necesites, déjalas como "<b>Sin asignar</b>".
                </p>

                <form method="POST" onsubmit="return confirmarMapeo()">
                    ${csrfField(session)}
                    <input type="hidden" name="token" value="${escapeHtml(token)}">
                    <input type="hidden" name="confirmar_mapeo" value="1">
                    ${hojasHtml}
                    <div style="display:flex; gap:12px; margin-top:30px;">
                        <button type="submit" class="btn-confirmar">✅ Confirmar e Importar Datos</button>
                    </div>
                </form>
            </div>
        </div>

        ${modalsHtml(session)}
    </div>

    <script>
        function confirmarMapeo() {
            let tieneNombreOCedula = false;
            document.querySelectorAll('select.mapeo-select').forEach((s) => {
                if (s.value === 'nombre' || s.value === 'cedula') tieneNombreOCedula = true;
            });
            if (!tieneNombreOCedula) {
                alert('Debes asignar al menos una columna a "Nombre" o "Cédula" para poder importar.');
                return false;
            }
            return true;
        }
    </script>
    <script src="../scripts/lib/chart.min.js"></script>
    <script src="../scripts/panel.js"></script>
    <script src="../scripts/interact.js"></script>
</body>
</html>`);
}
