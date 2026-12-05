// ============================================================
// Exportar todos los QR (app/exportar_qrs.php)
// ============================================================
import { all } from '../db.js';
import { requireAuth } from '../http.js';
import { qrTokenShort } from '../qr.js';
import { redirect, escapeHtml, html, localNow } from '../util.js';

export async function handleExportQrs(state) {
    const auth = requireAuth(state);
    if (auth) return auth;

    const { url, db, env, session } = state;
    if (session.r === 'stack') return redirect('/app/control.php');

    const filtroTipo = String(url.searchParams.get('tipo') || '').trim();
    const filtroEstado = String(url.searchParams.get('estado') || '').trim();

    const where = [];
    const params = [];
    if (filtroTipo !== '') {
        where.push('tipo = ?');
        params.push(filtroTipo);
    }
    if (filtroEstado === 'presentes') where.push("estado = 'SI'");
    else if (filtroEstado === 'faltantes') where.push("estado = ''");

    const personas = await all(
        db,
        `SELECT id, nombre, cedula, tipo, mesa, condicion
           FROM asistencias
          ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
          ORDER BY tipo, nombre`,
        ...params
    );

    let titulo = 'CREDENCIALES DE ACCESO';
    if (filtroTipo !== '') titulo += ' — ' + filtroTipo.toUpperCase();
    if (filtroEstado === 'presentes') titulo += ' (PRESENTES)';
    if (filtroEstado === 'faltantes') titulo += ' (NO PRESENTES)';

    const hoy = localNow(env).slice(0, 10).split('-').reverse().join('/');

    const cards = [];
    for (const p of personas) {
        const token = await qrTokenShort(env, p.id);
        const nombre = String(p.nombre || '').trim();
        const cedula = String(p.cedula || '').trim();
        const mesa = String(p.mesa || '').trim();
        const tipo = String(p.tipo || '').trim();
        const cond = String(p.condicion || '').trim();
        const meta = [
            cedula ? `<b>${escapeHtml(cedula)}</b>` : '',
            mesa ? ` · MESA <b>${escapeHtml(mesa)}</b>` : '',
            cond ? ` · <b>${escapeHtml(cond)}</b>` : '',
            tipo ? ` · ${escapeHtml(tipo)}` : '',
        ]
            .filter(Boolean)
            .join('');

        cards.push(`<div class="qr-card">
            <div class="qr-box" data-text="${escapeHtml(`${nombre}|${p.id}|${token}`)}"></div>
            <div class="qr-nombre">${escapeHtml(nombre)}</div>
            <div class="qr-meta">${meta}</div>
        </div>`);
    }

    return html(`<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(titulo)} | Alarcón</title>
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <script src="../scripts/lib/qrcode.min.js"></script>
    <style>
        :root { --brand: #e77e01; --brand-3: #ffa02e; --brand-600: #c96a00; }
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: Arial, Helvetica, sans-serif; background: #fff; color: #111; }
        .export-toolbar { position: fixed; top: 0; left: 0; right: 0; z-index: 50; display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 10px 18px; background: linear-gradient(135deg, #0b0d12 0%, #13161c 100%); border-bottom: 2px solid var(--brand); color: #fff; box-shadow: 0 4px 20px rgba(0,0,0,0.35); }
        .export-toolbar h1 { font-size: 0.95rem; letter-spacing: 0.12em; font-weight: 800; flex: 1; }
        .export-toolbar h1 span { color: var(--brand-3); }
        .export-toolbar .count { font-size: 0.75rem; color: #9aa4b2; letter-spacing: 0.08em; }
        .export-toolbar a, .export-toolbar button { border: 1px solid rgba(255,255,255,0.2); background: rgba(255,255,255,0.06); color: #fff; padding: 8px 16px; border-radius: 8px; cursor: pointer; font-size: 0.72rem; font-weight: 800; letter-spacing: 0.1em; text-decoration: none; transition: all 0.25s; }
        .export-toolbar a:hover, .export-toolbar button:hover { background: var(--brand); border-color: var(--brand); color: #000; box-shadow: 0 0 16px rgba(231,126,1,0.4); }
        .qr-sheet { padding: 86px 12px 20px; }
        .sheet-head { display: flex; justify-content: space-between; align-items: flex-end; padding: 0 8px 10px; border-bottom: 3px solid var(--brand); margin-bottom: 14px; }
        .sheet-head .sh-title { font-size: 1.5rem; font-weight: 900; letter-spacing: 0.04em; }
        .sheet-head .sh-sub { font-size: 0.68rem; letter-spacing: 0.14em; color: #555; text-transform: uppercase; }
        .qr-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
        .qr-card { border: 1px solid #bbb; border-radius: 8px; padding: 10px; display: flex; flex-direction: column; align-items: center; text-align: center; break-inside: avoid; page-break-inside: avoid; position: relative; border-top: 3px solid var(--brand); }
        .qr-box { width: 156px; height: 156px; margin-bottom: 6px; padding: 0; background: #fff; box-sizing: border-box; border: 1px solid #e6e6e6; border-radius: 6px; position: relative; overflow: hidden; }
        .qr-box svg, .qr-box canvas, .qr-box img { position: absolute; top: 8px; left: 8px; width: calc(100% - 16px) !important; height: calc(100% - 16px) !important; max-width: none; max-height: none; margin: 0; display: block; shape-rendering: crispEdges; }
        .qr-box canvas { display: block !important; }
        .qr-box img { display: none !important; }
        .qr-nombre { font-size: 0.82rem; font-weight: 800; line-height: 1.2; margin-bottom: 3px; }
        .qr-meta { font-size: 0.66rem; color: #444; line-height: 1.35; }
        .qr-meta b { color: #c77700; }
        @media print {
            .export-toolbar { display: none; }
            .qr-sheet { padding: 0; }
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            @page { size: A4 portrait; margin: 8mm; }
            .qr-grid { grid-template-columns: repeat(3, 1fr); gap: 8px; }
            .qr-card { padding: 6px; border-top: 2px solid var(--brand); }
            .qr-box { width: 150px; height: 150px; padding: 8px; }
        }
        @media (max-width: 700px) { .qr-grid { grid-template-columns: repeat(2, 1fr); } }
    </style>
</head>
<body>
    <div class="export-toolbar">
        <h1>ALARCÓN<span>SEGURIDAD</span> — ${escapeHtml(titulo)}</h1>
        <span class="count" id="qr-count">Generando 0 / ${cards.length} QR...</span>
        <button onclick="window.print()">🖨 IMPRIMIR</button>
        <a href="control.php">← VOLVER</a>
    </div>
    <div class="qr-sheet">
        <div class="sheet-head">
            <div>
                <div class="sh-title">${escapeHtml(titulo)}</div>
                <div class="sh-sub">Alarcón Seguridad · Control de acceso</div>
            </div>
            <div class="sh-sub">${cards.length} CREDENCIALES · ${escapeHtml(hoy)}</div>
        </div>
        <div class="qr-grid" id="qr-grid">${cards.join('\n')}</div>
    </div>
    <script>
        (function () {
            const boxes = Array.prototype.slice.call(document.querySelectorAll('.qr-box'));
            const total = boxes.length;
            const countEl = document.getElementById('qr-count');
            let done = 0;
            function renderNext() {
                if (!boxes.length) { finish(); return; }
                for (let i = 0; i < 8 && boxes.length; i++) {
                    const box = boxes.shift();
                    try {
                        new QRCode(box, {
                            text: box.getAttribute('data-text'),
                            width: 512, height: 512,
                            colorDark: '#000000', colorLight: '#ffffff',
                            correctLevel: QRCode.CorrectLevel.H
                        });
                    } catch (e) {
                        box.innerHTML = '<div style="font-size:0.6rem;color:#c00;">ERROR</div>';
                    }
                    done++;
                }
                if (countEl) countEl.innerText = 'Generando ' + done + ' / ' + total + ' QR...';
                if (boxes.length > 0) setTimeout(renderNext, 10);
                else finish();
            }
            function finish() {
                if (countEl) countEl.innerText = '✅ ' + total + ' QR listos para imprimir.';
                setTimeout(function () { try { window.print(); } catch (e) {} }, 600);
            }
            renderNext();
        })();
    </script>
</body>
</html>`);
}
