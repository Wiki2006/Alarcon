// --- GRÁFICOS (CHART.JS) ---
let mainChart = null;

// Token CSRF inyectado por el servidor (meta tag)
const CSRF_TOKEN = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';

// En páginas sin listado de personas (p. ej. mapeo de columnas) evitamos
// un ReferenceError: todo el script usa "masterData" como variable global.
if (typeof masterData === 'undefined') { window.masterData = []; }

// Usuario de la sesión actual (lo inyecta control.php antes de cargar este script)
function usuarioActual() {
    return (window.USUARIO_ACTUAL || '').toString().trim();
}

// Texto para avisar quién marcó y a quién
function textoMovimiento(nombre, analista, esIngreso) {
    const quien = (analista || '').toString().trim() || 'SISTEMA';
    return (esIngreso ? '🟢 INGRESO: ' : '🔴 SALIDA: ') + nombre + ' · por ' + quien;
}

// --- CONTADOR ANIMADO (count-up) ---
function animateNum(el, target, from) {
    if (!el) return;
    const suffix = String(el.textContent).trim().replace(/^[\d.,]+/, '');
    let start = from;
    if (start === undefined) {
        const cur = String(el.textContent).trim().replace(/[^\d.]/g, '');
        start = parseFloat(cur) || 0;
    }
    target = Number(target) || 0;
    if (start === target) { el.textContent = target + suffix; return; }
    const dur = 650;
    const t0 = performance.now();
    function tick(now) {
        const p = Math.min(1, (now - t0) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(start + (target - start) * eased) + suffix;
        if (p < 1) requestAnimationFrame(tick);
        else el.textContent = target + suffix;
    }
    requestAnimationFrame(tick);
}

function initChart() {
    const ctx = document.getElementById('mainChart');
    if (!ctx) return;

    const si = masterData.filter(p => p[3] === 'SI').length;
    const no = masterData.length - si;

    const gradSi = ctx.getContext('2d').createLinearGradient(0, 0, 0, 400);
    gradSi.addColorStop(0, '#00ff66');
    gradSi.addColorStop(1, '#008a37');

    const gradNo = ctx.getContext('2d').createLinearGradient(0, 0, 0, 400);
    gradNo.addColorStop(0, '#ff4444');
    gradNo.addColorStop(1, '#9e0d0d');

    try {
        mainChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Presentes', 'Faltantes'],
                datasets: [{
                    data: [si, no],
                    backgroundColor: [gradSi, gradNo],
                    borderColor: 'rgba(3, 4, 6, 0.8)',
                    borderWidth: 10,
                    borderRadius: 5,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '82%',
                plugins: { legend: { display: false }, tooltip: { enabled: false } },
                animation: { duration: 1500, easing: 'easeOutQuart' }
            }
        });
        updateChartMetrics(si, no);
    } catch (e) { console.error(e); }
}

function updateChartMetrics(si, no) {
    const total = si + no;
    const pct = total > 0 ? Math.round((si / total) * 100) : 0;
    const monPercent = document.getElementById('mon-percent');
    if (monPercent) animateNum(monPercent, pct);
    const monSi = document.getElementById('mon-si');
    if (monSi) animateNum(monSi, si);
    const monNo = document.getElementById('mon-no');
    if (monNo) animateNum(monNo, no);
}

function updateChart() {
    if (!mainChart) return;
    const si = masterData.filter(p => p[3] === 'SI').length;
    const no = masterData.length - si;
    mainChart.data.datasets[0].data = [si, no];
    mainChart.update();
    updateChartMetrics(si, no);
}

// --- SYNC EN TIEMPO REAL (TODAS LAS PC SE ACTUALIZAN SOLAS) ---
// Incremental: cada PC manda el último instante (segundos servidor) que conoce.
// El servidor solo devuelve las filas cambiadas desde entonces.
let lastSyncTs = 0;
let syncActive = false;
let syncConnected = false;
let lastLocalChange = null;

// Mapa de búsqueda O(1) y pre-indexación rápida para alto rendimiento
const masterMap = new Map();
if (Array.isArray(masterData)) {
    for (let i = 0; i < masterData.length; i++) {
        const p = masterData[i];
        masterMap.set(String(p[0]), p);
        p._s = (String(p[1] || '') + ' ' + String(p[2] || '') + ' ' + String(p[10] || '') + ' ' + String(p[11] || '')).toLowerCase();
        const words = String(p[1] || '').trim().split(/\s+/);
        p._ini = ((words[0] || '').charAt(0) + (words[1] || '').charAt(0)).toUpperCase() || '•';
    }
}

let renderDebounceTimer = null;
function renderDebounced(delay = 100) {
    clearTimeout(renderDebounceTimer);
    renderDebounceTimer = setTimeout(render, delay);
}

function setSyncState(connected) {
    syncConnected = connected;
    const dot = document.getElementById('live-dot');
    const txt = document.getElementById('live-text');
    if (dot && txt) {
        dot.classList.toggle('off', !connected);
        txt.innerText = connected ? 'EN VIVO' : 'SIN CONEXIÓN';
    }
}

function fmtSyncTime(ts) {
    const d = new Date(ts * 1000);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    const el = document.getElementById('sync-time');
    if (el) el.innerText = hh + ':' + mm + ':' + ss;
}

async function syncPanel() {
    if (syncActive) return;
    syncActive = true;
    try {
        const url = 'control.php?sync=1&since=' + lastSyncTs + '&ts=' + Date.now();
        const res = await fetch(url, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
        const j = await res.json();
        if (j.error) throw new Error(j.error);
        setSyncState(true);
        if (j.t) lastSyncTs = j.t;
        if (j.data && Object.keys(j.data).length) {
            const flashIds = applySyncData(j.data, j.meta);
            render();
            actualizarContadorGlobal();
            flashRows(flashIds);
        }
        if (j.t) fmtSyncTime(j.t);
    } catch (e) {
        setSyncState(false);
    } finally {
        syncActive = false;
    }
}

function applySyncData(states, meta) {
    const flashIds = [];
    const toasts = [];
    const now = Date.now();
    for (const [id, estado] of Object.entries(states)) {
        const p = masterMap.get(String(id));
        if (!p) continue;
        const old = p[3];
        const nuevo = estado || '';
        if (old !== nuevo) {
            p[3] = nuevo;
            const isLocal = lastLocalChange && lastLocalChange.id == id && (now - lastLocalChange.t) < 6000;
            if (!isLocal) {
                flashIds.push(id);
                if (toasts.length < 3) {
                    const info = meta && meta[id];
                    toasts.push(textoMovimiento(p[1], info && info.analista, nuevo === 'SI'));
                }
            }
        }
    }
    if (toasts.length) {
        toasts.forEach(t => showToast(t));
        if (flashIds.length) playPing();
    }
    return flashIds;
}

function flashRows(ids) {
    ids.forEach(id => {
        const row = document.getElementById('row-' + id);
        if (row) {
            row.classList.remove('flash-sync');
            void row.offsetWidth;
            row.classList.add('flash-sync');
            setTimeout(() => row.classList.remove('flash-sync'), 3000);
        }
    });
}

// --- RELOJ DE CABECERA ---
function startClock() {
    const timeEl = document.getElementById('clock-time');
    const dateEl = document.getElementById('clock-date');
    if (!timeEl || !dateEl) return;
    const MESES = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
    const DIAS = ['DOM','LUN','MAR','MIÉ','JUE','VIE','SÁB'];
    const tick = () => {
        const d = new Date();
        timeEl.innerText = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
        dateEl.innerText = DIAS[d.getDay()] + ' ' + d.getDate() + ' ' + MESES[d.getMonth()] + ' ' + d.getFullYear();
    };
    tick();
    setInterval(tick, 1000);
}

// --- AUDIO ---
let audioCtx = null;
function unlockAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
}
document.addEventListener('click', unlockAudio, { once: true });

function playPing() {
    try {
        if (!audioCtx) unlockAudio();
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now);
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.12, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.5);
    } catch (e) {}
}

// --- FILTROS ---
const ES_STACK = (typeof USER_ROLE !== 'undefined' && USER_ROLE === 'STACK');
let catActual = 'TODOS';
// El rol de solo lectura arranca SIEMPRE mostrando únicamente a los ingresados.
let filtroEstado = ES_STACK ? 'presentes' : 'todos';
let filtroCondicion = '';

function colCondicion(nombre) {
    const paleta = ['#00f2ff', '#70ff70', '#ff7eb3', '#ffca28', '#bd93f9', '#ff8533', '#00d4ff', '#ffb74d', '#4ecdc4', '#ff6b6b'];
    let h = 0;
    const s = String(nombre || '').toLowerCase();
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return paleta[h % paleta.length];
}

function initFiltroCondiciones() {
    const sel = document.getElementById('filtro-cond');
    if (!sel) return;
    const set = new Set();
    masterData.forEach(p => { if (p[9]) set.add(String(p[9]).trim()); });
    const valores = Array.from(set).sort();
    sel.innerHTML = '<option value="">TODAS LAS CONDICIONES</option>' + valores.map(v =>
        `<option value="${escAttr(v)}">${escHtml(v).toUpperCase()}</option>`).join('');
}

function setFiltroCondicion(v) {
    filtroCondicion = v || '';
    render();
}

function setFiltroEstado(f, b) {
    filtroEstado = f;
    document.querySelectorAll('.btn-filter').forEach(t => t.classList.remove('active'));
    b.classList.add('active');
    render();
}

function setCat(c, b) {
    catActual = c;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    b.classList.add('active');
    render();
}

// --- RENDERIZADO ---
function escAttr(s) {
    return String(s)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '\\"')
        .replace(/</g, '\\u003C')
        .replace(/`/g, '\\`');
}

function escHtml(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Renderizado por lotes: evita construir 9000 filas en el DOM (eso congelaba el marcado)
const ROW_CHUNK = 100;
let visibleRows = ROW_CHUNK;
let lastRenderSig = '';

function render() {
    const busqInput = document.getElementById('busq');
    const txt = busqInput ? busqInput.value.toLowerCase().trim() : '';
    const contenedor = document.getElementById('lista');
    if (!contenedor) return;

    const sig = txt + '|' + catActual + '|' + filtroCondicion + '|' + filtroEstado;
    if (sig !== lastRenderSig) { visibleRows = ROW_CHUNK; lastRenderSig = sig; }

    let html = '';
    let mostrados = 0;
    let totalMatch = 0;

    for (let p of masterData) {
        const isPresente = p[3] === 'SI';
        const coincideBusqueda = !txt || (p._s ? p._s.includes(txt) : (p[1].toLowerCase().includes(txt) || (p[2] && p[2].includes(txt))));
        const coincideCat = (catActual === 'TODOS' || p[4] === catActual);
        const coincideCond = (filtroCondicion === '' || String(p[9] || '').trim() === filtroCondicion);
        let coincideFiltro = true;
        if (filtroEstado === 'porllegar') coincideFiltro = !isPresente;
        if (filtroEstado === 'presentes') coincideFiltro = isPresente;

        if (coincideBusqueda && coincideCat && coincideCond && coincideFiltro) {
            totalMatch++;
            if (totalMatch > visibleRows) continue;

            const nombreSeguro = escHtml(p[1]);
            const cedulaSegura = escHtml(p[2]);
            const catSegura = escHtml(p[4]);
            const mesaSegura = p[7] ? escHtml(p[7]) : '';
            const obsSegura = p[8] ? escHtml(p[8]) : '';
            const condSegura = p[9] ? escHtml(p[9]) : '';
            const empresaSegura = p[10] ? escHtml(p[10]) : '';
            const extraSegura = p[11] ? escHtml(p[11]) : '';
            const ini = p._ini || '•';

            const delay = Math.min(mostrados * 0.04, 0.6);
            html += `<div class="row ${isPresente ? 'row-in' : ''}" id="row-${p[0]}" style="animation-delay: ${delay}s;">
                <div class="row-avatar" style="color: ${p[5]}; background: ${p[5]}1f; border-color: ${p[5]}44;">${ini}</div>
                <div class="name-info">
                    <b>#${p[0]} - ${nombreSeguro}</b>
                    <div>
                        <span class="cedula-text">V-${cedulaSegura}</span>
                        ${empresaSegura ? `<span class="cat-tag" style="color: #64b5f6; border-color: rgba(100, 181, 246, 0.35); background: rgba(100, 181, 246, 0.08);">🏢 ${empresaSegura}</span>` : ''}
                        ${condSegura ? `<span class="cat-tag" style="color: ${colCondicion(p[9])}; border-color: ${colCondicion(p[9])}33;">${condSegura}</span>` : ''}
                        ${mesaSegura ? `<span class="cat-tag" style="color: #ffb74d">MESA ${mesaSegura}</span>` : ''}
                        ${p[4] ? `<span class="cat-tag" style="color: ${p[5]}">${catSegura}</span>` : ''}
                    </div>
                    ${extraSegura ? `<small style="display:block;color:var(--text-muted);opacity:0.85;margin-top:2px;font-size:0.72rem;">📋 ${extraSegura}</small>` : ''}
                    ${obsSegura ? `<small style="display:block;color:var(--text-muted);opacity:0.75;margin-top:2px;font-size:0.7rem;">📝 ${obsSegura}</small>` : ''}
                </div>
                <div id="ui-${p[0]}" class="row-actions">
                    <button class="btn-qr-row" onclick="showQR('${escAttr(p[0])}', '${escAttr(p[1])}')">
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="3" y="3" width="7" height="7"></rect>
                            <rect x="14" y="3" width="7" height="7"></rect>
                            <rect x="14" y="14" width="7" height="7"></rect>
                            <rect x="3" y="14" width="3" height="3"></rect>
                            <rect x="3" y="18" width="3" height="3"></rect>
                            <rect x="7" y="18" width="3" height="3"></rect>
                            <rect x="18" y="18" width="3" height="3"></rect>
                            <rect x="14" y="18" width="3" height="3"></rect>
                            <rect x="18" y="14" width="3" height="3"></rect>
                            <rect x="7" y="14" width="3" height="3"></rect>
                        </svg>
                    </button>
                    ${USER_ROLE === 'STACK' ?
                        (isPresente ? `<div class="btn-out">PRESENTE</div>` : `<div class="btn-filter" style="cursor:default;opacity:0.5">PENDIENTE</div>`) :
                        (isPresente ?
                            `<div class="btn-out">PRESENTE</div><button class="btn-del" onclick="marcar('${escAttr(p[0])}','quitar')">✕</button>` :
                            `<button class="btn-in" onclick="marcar('${escAttr(p[0])}','entrar')">INGRESAR</button>`)
                    }
                </div>
            </div>`;
            mostrados++;
        }
    }
    if (totalMatch > visibleRows) {
        html += `<button class="btn-load-more" onclick="loadMoreRows()">VER MÁS · ${totalMatch - visibleRows} restantes</button>`;
    }
    contenedor.innerHTML = html || '<div class="empty-state">No se encontraron registros</div>';
}

function loadMoreRows() {
    visibleRows += ROW_CHUNK;
    render();
}

// --- MARCAR ASISTENCIA ---
function marcar(id, acc) {
    const persona = masterMap.get(String(id));
    if (!persona) {
        showToast("ERROR: Persona no encontrada");
        return;
    }

    let fd = new FormData();
    fd.append('ajax_id', id);
    fd.append('accion', acc);
    fd.append('nombre', persona[1]);
    fd.append('token', persona[6]);
    if (CSRF_TOKEN) fd.append('csrf_token', CSRF_TOKEN);

    fetch('control.php', { method: 'POST', body: fd })
        .then(response => response.text())
        .then(result => {
            if (result !== 'OK') {
                showToast("Respuesta: " + result, "error");
                return;
            }
            if (window.navigator && window.navigator.vibrate) {
                window.navigator.vibrate(acc === 'entrar' ? 40 : [30, 50, 30]);
            }
            showToast(textoMovimiento(persona[1], usuarioActual(), acc === 'entrar'), "success");
            const idx = masterData.findIndex(x => x[0] == id);
            if (idx !== -1) {
                masterData[idx][3] = (acc === 'entrar' ? 'SI' : '');
                lastLocalChange = { id: id, t: Date.now() };
                render();
                actualizarContadorGlobal();
            }
        })
        .catch(error => {
            console.error(error);
            showToast("ERROR: No se pudo registrar", "error");
        });
}

// --- ACTUALIZAR CONTADORES ---
function actualizarContadorGlobal() {
    const counts = {};
    let globalSi = 0;
    for (const p of masterData) {
        const cat = p[4] ? p[4].toUpperCase() : '';
        if (!counts[cat]) counts[cat] = { si: 0, total: 0 };
        counts[cat].total++;
        if (p[3] === 'SI') {
            globalSi++;
            counts[cat].si++;
        }
    }
    const countEl = document.getElementById('count');
    if (countEl) {
        const prevSi = parseInt((countEl.querySelector('.stat-highlight') || { textContent: '0' }).textContent) || 0;
        countEl.innerHTML = `
            <span class="stat-highlight">${globalSi}</span>
            <span class="slash">/</span>
            <span class="stat-total">${masterData.length}</span>
        `;
        animateNum(countEl.querySelector('.stat-highlight'), globalSi, prevSi);
    }
    const countTodos = document.getElementById('count-TODOS');
    if (countTodos) countTodos.innerText = `${globalSi} / ${masterData.length}`;

    document.querySelectorAll('.stat-card').forEach(card => {
        const catName = (card.querySelector('.stat-cat') || { innerText: '' }).innerText;
        const c = counts[catName.toUpperCase()] || { si: 0, total: 0 };
        const percent = c.total > 0 ? Math.round((c.si / c.total) * 100) : 0;

        animateNum(card.querySelector('.si-val'), c.si);
        card.querySelector('.total-val').innerText = c.total;
        card.querySelector('.percent').innerText = `${percent}%`;
        card.querySelector('.progress-fill').style.width = `${percent}%`;
        card.classList.toggle('completed', percent >= 100 && c.total > 0);
    });

    document.querySelectorAll('.tab').forEach(btn => {
        const nameEl = btn.querySelector('span:first-child');
        if (!nameEl) return;
        const catName = nameEl.innerText.trim();
        if (catName === 'TODOS') return;
        const c = counts[catName.toUpperCase()] || { si: 0, total: 0 };
        const numSpan = btn.querySelector('.tab-num');
        if (numSpan) numSpan.innerText = `${c.si} / ${c.total}`;
    });

    updateChart();
    document.title = globalSi + ' Presentes | Alarcón';
}

// --- QR Y ESCÁNER ---
function showQR(id, nombre) {
    const modal = document.getElementById('qr-modal');
    const container = document.getElementById('qrcode');
    const nameEl = document.getElementById('qr-name');
    container.innerHTML = "";
    nameEl.innerText = `${nombre} (#${id})`;
    const p = masterMap.get(String(id)) || masterData.find(x => x[0] == id);
    // Token corto para que el QR no quede tan denso (el token completo sigue
    // usándose para validar en el servidor al marcar la asistencia).
    const token = p ? (p[12] || p[6]) : "INVALID";
    new QRCode(container, {
        text: `${nombre}|${id}|${token}`,
        width: 512,
        height: 512,
        colorDark: "#000000",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H
    });
    // El tamaño final lo controla el CSS (.qr-container) para que se adapte
    // al teléfono sin deformarse. Solo ocultamos el <img> de respaldo porque
    // Firefox/LibreWolf lo genera corrupto y mostramos el canvas original.
    setTimeout(() => {
        const canvas = container.querySelector('canvas');
        const img = container.querySelector('img');
        if (canvas) canvas.style.margin = '0 auto';
        if (img) img.style.setProperty('display', 'none', 'important');
    }, 0);
    modal.style.display = "flex";
}

function closeQR() {
    document.getElementById('qr-modal').style.display = "none";
}

// Imprime SOLO el QR de la persona abierta, no todo el dashboard.
// Copia el canvas ya dibujado con drawImage (no usa toDataURL, que en
// Firefox/LibreWolf genera una imagen corrupta).
function imprimirQR() {
    const src = document.querySelector('#qrcode canvas');
    if (!src) {
        alert('El código QR todavía no está listo. Espera un segundo e inténtalo de nuevo.');
        return;
    }

    const nombre = (document.getElementById('qr-name') || {}).innerText || '';

    // Contenedor de impresión (hijo directo de body)
    let root = document.getElementById('qr-print-root');
    if (root) root.remove();

    root = document.createElement('div');
    root.id = 'qr-print-root';

    const titulo = document.createElement('div');
    titulo.className = 'qr-print-name';
    titulo.innerText = nombre;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 512);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 0, 0, 512, 512);

    const sub = document.createElement('div');
    sub.className = 'qr-print-sub';
    sub.innerText = 'Código QR permanente para acceso rápido';

    root.appendChild(titulo);
    root.appendChild(canvas);
    root.appendChild(sub);
    document.body.appendChild(root);
    document.body.classList.add('printing-qr');

    const cleanup = () => {
        document.body.classList.remove('printing-qr');
        if (root && root.parentNode) root.parentNode.removeChild(root);
        window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    // Respaldo por si el navegador no dispara afterprint
    setTimeout(() => {
        if (document.body.classList.contains('printing-qr')) cleanup();
    }, 30000);

    window.print();
}

let html5QrCode = null;
let isProcessingScan = false;

function setScannerMessage(msg, type) {
    const el = document.getElementById('scanner-status');
    if (el) {
        el.innerText = msg;
        el.className = 'scanner-status' + (type === 'error' ? ' scanner-status-error' : type === 'success' ? ' scanner-status-success' : '');
    }
}

async function startScanner() {
    isProcessingScan = false;
    const scannerOverlay = document.getElementById('scanner-overlay');
    scannerOverlay.style.display = "flex";

    if (typeof window.isSecureContext === 'boolean' && !window.isSecureContext) {
        setScannerMessage('Atención: la cámara navegador puede bloquearse sin HTTPS.', 'error');
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setScannerMessage('Este navegador no permite acceder a la cámara.', 'error');
        showToast("ERROR: Cámara no disponible en este navegador", "error");
        return;
    }

    setScannerMessage('Iniciando cámara…');
    if (!html5QrCode) html5QrCode = new Html5Qrcode("reader");

    const config = {
        fps: 10,
        qrbox: { width: 260, height: 260 },
        experimentalFeatures: { useBarCodeDetectorIfSupported: true }
    };

    try { await html5QrCode.stop(); } catch (e) {}

    let cameraId = null;
    try {
        const cameras = await Html5Qrcode.getCameras();
        if (cameras && cameras.length > 0) cameraId = cameras[cameras.length - 1].id;
    } catch (e) { /* sin cámaras reportadas, seguimos */ }

    const onDetected = function (decodedText) {
        setScannerMessage('QR detectado ✓', 'success');
        onScanSuccess(decodedText);
    };

    try {
        if (cameraId) await html5QrCode.start(cameraId, config, onDetected);
        else await html5QrCode.start({ facingMode: "environment" }, config, onDetected);
        setScannerMessage('Cámara activa — apunta el QR al centro del recuadro');
    } catch (err1) {
        try {
            await html5QrCode.start({ facingMode: "user" }, config, onDetected);
            setScannerMessage('Cámara activa — apunta el QR al centro del recuadro');
        } catch (err2) {
            setScannerMessage('No se pudo activar la cámara. Revisa los permisos y que el equipo tenga cámara.', 'error');
            showToast("ERROR: No se pudo activar la cámara", "error");
        }
    }
}

async function stopScanner() {
    isProcessingScan = false;
    const scannerOverlay = document.getElementById('scanner-overlay');
    if (html5QrCode && html5QrCode.isScanning) {
        try { await html5QrCode.stop(); } catch (err) {}
    }
    scannerOverlay.style.display = "none";
}

async function onScanSuccess(decodedText) {
    if (isProcessingScan) return;
    try {
        const parts = decodedText.split('|');
        if (parts.length < 3) { showToast("QR No Válido", "error"); return; }
        const scanId = parts[1];
        const scanHash = parts[2];
        const persona = masterMap.get(String(scanId));
        if (persona) {
            const tokenValido = scanHash === persona[6] || (persona[12] && scanHash === persona[12]);
            if (!tokenValido) {
                showToast("⚠️ QR FALSO DETECTADO ⚠️", "error");
                playPing();
                return;
            }
            if (persona[3] === 'SI') { showToast(`${persona[1]} YA INGRESÓ`, "info"); return; }
            isProcessingScan = true;
            showConfirmQR(persona);
        } else {
            showToast("ERROR: Persona no encontrada", "error");
        }
    } catch (e) {
        console.error(e);
        showToast("ERROR: No se pudo procesar el QR", "error");
    }
}

let pendingScanId = null;

function showConfirmQR(persona) {
    pendingScanId = persona[0];
    document.getElementById('conf-name').innerText = persona[1];
    document.getElementById('conf-cedula').innerText = `V-${persona[2]}`;
    document.getElementById('conf-cat').innerText = persona[4] || 'SIN CATEGORÍA';
    document.getElementById('conf-cat').style.color = persona[5] || 'var(--brand)';
    const condEl = document.getElementById('conf-cond');
    if (condEl) {
        if (persona[9]) {
            condEl.innerText = persona[9].toUpperCase();
            condEl.style.color = colCondicion(persona[9]);
            condEl.style.display = 'inline-flex';
        } else {
            condEl.style.display = 'none';
        }
    }
    const mesaEl = document.getElementById('conf-mesa');
    if (mesaEl) {
        if (persona[7]) {
            mesaEl.innerText = `MESA ${persona[7]}`;
            mesaEl.style.display = 'inline-flex';
        } else {
            mesaEl.style.display = 'none';
        }
    }
    const empEl = document.getElementById('conf-empresa');
    if (empEl) {
        if (persona[10]) {
            empEl.innerText = `🏢 ${persona[10]}`;
            empEl.style.display = 'inline-flex';
        } else {
            empEl.style.display = 'none';
        }
    }
    const extraEl = document.getElementById('conf-extra');
    if (extraEl) {
        if (persona[11]) {
            extraEl.innerText = persona[11];
            extraEl.style.display = 'block';
        } else {
            extraEl.style.display = 'none';
        }
    }

    // Alerta Anti-Passback si ya había marcado ingreso previamente
    const alertaReingreso = document.getElementById('conf-alerta-reingreso');
    const btnConfirmYes = document.querySelector('.btn-confirm-yes');
    if (persona[3] === 'SI') {
        if (alertaReingreso) alertaReingreso.style.display = 'block';
        if (btnConfirmYes) {
            btnConfirmYes.innerText = 'CONFIRMAR REINGRESO';
            btnConfirmYes.style.background = 'linear-gradient(135deg, #ff9800, #e65100)';
        }
        if (window.playSound) window.playSound('err');
    } else {
        if (alertaReingreso) alertaReingreso.style.display = 'none';
        if (btnConfirmYes) {
            btnConfirmYes.innerText = 'MARCAR INGRESO';
            btnConfirmYes.style.background = '';
        }
        if (window.playSound) window.playSound('scan');
    }

    document.getElementById('conf-avatar').innerText = persona[1].charAt(0);
    document.getElementById('confirm-modal').style.display = "flex";
    playPing();
}

function closeConfirmQR() {
    document.getElementById('confirm-modal').style.display = "none";
    pendingScanId = null;
    setTimeout(() => { isProcessingScan = false; }, 500);
}

function executeConfirm() {
    if (pendingScanId) {
        // El aviso "quién marcó a quién" lo muestra marcar() al confirmar el servidor.
        marcar(pendingScanId, 'entrar');
        closeConfirmQR();
        stopScanner();
    }
}

// --- TOAST ---
function showToast(msg) {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = 'toast';
    const indicator = document.createElement('div');
    indicator.className = 'toast-indicator';
    const span = document.createElement('span');
    span.textContent = msg;
    toast.appendChild(indicator);
    toast.appendChild(span);
    container.appendChild(toast);
    setTimeout(() => {
        toast.classList.add('out');
        setTimeout(() => toast.remove(), 400);
    }, 5000);
}

// --- REGISTRO RÁPIDO DE PERSONA ---
function cerrarRegistroRapido() {
    const modal = document.getElementById('modal-registro-rapido');
    if (modal) modal.style.display = 'none';
    document.getElementById('rr-mensaje').textContent = '';
    document.getElementById('form-registro-rapido').reset();
}

async function enviarRegistroRapido(e) {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    const msgEl = document.getElementById('rr-mensaje');
    const fd = new FormData();
    fd.append('registro_rapido', '1');
    fd.append('nombre', document.getElementById('rr-nombre').value);
    fd.append('cedula', document.getElementById('rr-cedula').value);
    fd.append('tipo', document.getElementById('rr-tipo').value || 'GENERAL');
    fd.append('mesa', document.getElementById('rr-mesa').value);
    fd.append('empresa', document.getElementById('rr-empresa') ? document.getElementById('rr-empresa').value : '');
    fd.append('condicion', document.getElementById('rr-condicion').value);
    fd.append('observacion', document.getElementById('rr-observacion').value);
    fd.append('csrf_token', CSRF_TOKEN);

    btn.disabled = true;
    btn.textContent = 'REGISTRANDO…';
    try {
        const res = await fetch('control.php', { method: 'POST', body: fd });
        const j = await res.json();
        if (j.ok) {
            msgEl.style.color = 'var(--success)';
            msgEl.textContent = j.msg + ' (ID #' + j.id + ')';
            setTimeout(() => { cerrarRegistroRapido(); render(); actualizarContadorGlobal(); showToast('Persona registrada', 'success'); }, 900);
        } else {
            msgEl.style.color = 'var(--danger)';
            msgEl.textContent = j.msg || 'Error desconocido';
            showToast(j.msg || 'Error al registrar', 'error');
        }
    } catch (err) {
        msgEl.style.color = 'var(--danger)';
        msgEl.textContent = 'Error de conexión';
        showToast('Error de conexión', 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = 'REGISTRAR PERSONA';
    }
}

// --- INICIALIZAR ---
window.onload = () => {
    initChart();
    initFiltroCondiciones();
    render();
    startClock();
    syncPanel();
    setInterval(() => { if (!document.hidden) syncPanel(); }, 3000);
};
