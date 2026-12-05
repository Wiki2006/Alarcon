/* ============================================================
   PANEL DE CONTROL — código de página (equivalente al inline de control.php)
   Depende de: Chart, panel.js, interact.js
   ============================================================ */
const USER_ROLE = (window.USER_ROLE || '').toString().toUpperCase();

// ---- Turno operativo automático según la hora ----
function updateAutoShift() {
    const hour = new Date().getHours();
    let autoShift;
    let icon;
    if (hour >= 6 && hour < 14) {
        autoShift = 'Mañana';
        icon = '☀️';
    } else if (hour >= 14 && hour < 22) {
        autoShift = 'Tarde';
        icon = '🌤️';
    } else {
        autoShift = 'Nocturno';
        icon = '🌙';
    }
    const badge = document.getElementById('shift-badge');
    if (badge) badge.textContent = icon + ' ' + autoShift;
    const lbl = document.getElementById('current-shift-label');
    if (lbl) lbl.textContent = autoShift;

    const formData = new FormData();
    formData.append('set_shift', autoShift);
    const tk = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';
    if (tk) formData.append('csrf_token', tk);
    fetch('control.php', { method: 'POST', body: formData }).catch(() => {});
}
setInterval(updateAutoShift, 60000);
document.addEventListener('DOMContentLoaded', updateAutoShift);

// ---- Chart.js Flujo Horario & Activity Stream ----
window.addEventListener('DOMContentLoaded', () => {
    const hourlyData = window.HOURLY_DATA || new Array(24).fill(0);
    const ctxFlow = document.getElementById('flowChart');
    if (ctxFlow && typeof Chart !== 'undefined') {
        const labels = [];
        for (let i = 0; i < 24; i++) labels.push((i < 10 ? '0' + i : i) + ':00');
        new Chart(ctxFlow, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Ingresos',
                    data: hourlyData,
                    borderColor: '#e77e01',
                    backgroundColor: 'rgba(231,126,1,0.1)',
                    fill: true,
                    tension: 0.35,
                    borderWidth: 2,
                    pointRadius: 3,
                    pointBackgroundColor: '#e77e01'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { font: { size: 10 }, color: '#9aa3b5' } },
                    y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { font: { size: 10 }, color: '#9aa3b5', precision: 0 } }
                }
            }
        });
    }

    function fetchAuditStream() {
        fetch('control.php?audit_stream=1')
            .then((res) => res.json())
            .then((data) => {
                const box = document.getElementById('audit-stream-box');
                if (!box || !Array.isArray(data)) return;
                if (data.length === 0) {
                    box.innerHTML = '<div style="color:var(--text-muted); text-align:center; padding:20px;">Sin registros de actividad aún.</div>';
                    return;
                }
                const _esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
                let html = '';
                data.forEach((item) => {
                    const time = item.fecha_cambio ? item.fecha_cambio.substring(11, 19) : '--:--:--';
                    const action = item.estado_nuevo === 'SI'
                        ? '<span style="color:var(--success);">INGRESO</span>'
                        : '<span style="color:var(--danger);">SALIDA</span>';
                    const analistaSeg = _esc(item.analista || 'SISTEMA');
                    const nombreSeg = _esc(item.nombre || ('Persona #' + item.id_persona));
                    const mesaSeg = _esc(item.mesa || 'N/A');
                    html += `<div class="audit-item"><b>[${time}]</b> <b>${analistaSeg}</b> marcó ${action} de <b>${nombreSeg}</b> (Mesa ${mesaSeg})</div>`;
                });
                box.innerHTML = html;
            })
            .catch(() => {});
    }
    setInterval(fetchAuditStream, 6000);
    fetchAuditStream();
});

// ---- Solo lectura: forzar vista SOLO ESTÁN ----
if (USER_ROLE === 'STACK') {
    document.addEventListener('DOMContentLoaded', function () {
        if (typeof filtroEstado !== 'undefined') filtroEstado = 'presentes';
        const btnPresentes = document.getElementById('f-presentes');
        if (btnPresentes) btnPresentes.classList.add('active');
        if (typeof render === 'function') render();
    });
}

// ---- PWA: registrar service worker ----
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('../sw.js')
        .then(() => console.log('SW registrado'))
        .catch((err) => console.log('SW error:', err));
}

// ---- MODO KIOSCO / PANTALLA COMPLETA ----
window.toggleKiosco = function () {
    const el = document.documentElement;
    if (!document.fullscreenElement) {
        el.requestFullscreen().catch(() => {});
    } else {
        document.exitFullscreen().catch(() => {});
    }
};
document.addEventListener('fullscreenchange', () => {
    const btn = document.getElementById('btn-kiosco');
    if (btn) btn.classList.toggle('active', !!document.fullscreenElement);
});

// ---- Registro rápido y PDF ----
window.abrirRegistroRapido = function () {
    const modal = document.getElementById('modal-registro-rapido');
    if (modal) modal.style.display = 'flex';
    const nombre = document.getElementById('rr-nombre');
    if (nombre) nombre.focus();
};

window.exportarPDF = function () {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        showToast('PDF lib no cargada', 'error');
        return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFillColor(231, 126, 1);
    doc.rect(0, 0, doc.internal.pageSize.getWidth(), 22, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.text('REPORTE DE ASISTENCIA — ALARCÓN SEGURIDAD', 15, 15);
    doc.setFontSize(10);
    doc.setTextColor(154, 163, 181);
    doc.text('Generado: ' + new Date().toLocaleString('es-ES'), 15, 22);

    let y = 35;
    const filas = document.querySelectorAll('#lista .row');
    if (filas.length === 0) {
        doc.text('Sin registros para exportar', 15, y);
    } else {
        filas.forEach((f, i) => {
            const nombre = (f.querySelector('b') || {}).textContent || '';
            const estado = f.classList.contains('row-in') ? 'PRESENTE' : 'AUSENTE';
            doc.setFontSize(9);
            doc.setTextColor(10, 10, 10);
            doc.text((i + 1) + '. ' + nombre + ' — ' + estado, 15, y);
            y += 6;
            if (y > 270) {
                doc.addPage();
                y = 35;
            }
        });
    }
    doc.save('Reporte_Alarcon_' + new Date().toISOString().slice(0, 10) + '.pdf');
    showToast('PDF exportado correctamente', 'success');
};

// ---- Gráficos avanzados, auditoría paginada y temas ----
function initMejorasVisuales() {
    const catRows = window.CAT_STATS || [];
    const cats = catRows.map((c) => c.cat);
    const siData = catRows.map((c) => c.si);
    const noData = catRows.map((c) => c.total - c.si);

    const ctxBar = document.getElementById('catBarChart');
    if (ctxBar && typeof Chart !== 'undefined') {
        new Chart(ctxBar, {
            type: 'bar',
            data: {
                labels: cats,
                datasets: [{
                    label: 'Presentes',
                    data: siData,
                    backgroundColor: 'rgba(231,126,1,0.85)',
                    borderRadius: 6
                }, {
                    label: 'Ausentes',
                    data: noData,
                    backgroundColor: 'rgba(255,82,82,0.5)',
                    borderRadius: 6
                }]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: { legend: { position: 'bottom', labels: { color: '#9aa3b5', font: { size: 10 } } } },
                scales: {
                    x: { ticks: { color: '#9aa3b5', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
                    y: { ticks: { color: '#9aa3b5', font: { size: 10 }, precision: 0, beginAtZero: true }, grid: { color: 'rgba(255,255,255,0.04)' } }
                }
            }
        });
    }

    const ctxPie = document.getElementById('turnoPieChart');
    const leyenda = document.getElementById('turno-leyenda');
    if (ctxPie && typeof Chart !== 'undefined' && window.TURNOS_DATA && window.TURNOS_DATA.length) {
        const labels = window.TURNOS_DATA.map((t) => t.turno);
        const data = window.TURNOS_DATA.map((t) => t.presentes);
        const colors = ['#e77e01', '#00f2ff', '#70ff70', '#ff7eb3', '#bd93f9', '#ff8533', '#ffca28', '#c3269c'];
        new Chart(ctxPie, {
            type: 'doughnut',
            data: { labels: labels, datasets: [{ data: data, backgroundColor: colors.slice(0, labels.length), borderWidth: 0, borderRadius: 8 }] },
            options: { responsive: true, maintainAspectRatio: false, cutout: '70%', plugins: { legend: { display: false } } }
        });
        if (leyenda) {
            leyenda.innerHTML = window.TURNOS_DATA.map((t, i) =>
                `<span style="display:inline-flex;align-items:center;gap:6px;margin:4px 8px;white-space:nowrap;"><span style="width:10px;height:10px;border-radius:50%;background:${colors[i % colors.length]};display:inline-block;"></span>${t.turno} (${t.presentes}/${t.total})</span>`
            ).join('');
        }
    }

    // --- AUDITORÍA PAGINADA ---
    let audPage = 1;
    async function cargarAuditoria(page = 1) {
        audPage = page;
        const filtroEl = document.getElementById('aud-filtro');
        const filtro = filtroEl ? filtroEl.value : '';
        const res = await fetch(`control.php?auditoria=1&page=${page}&per=10&filtro=${encodeURIComponent(filtro)}`);
        const j = await res.json();
        const box = document.getElementById('aud-listado');
        const pag = document.querySelector('.aud-paginacion');
        const totalEl = document.getElementById('aud-total');
        if (!box || !j.data) return;
        if (totalEl) totalEl.textContent = 'Total: ' + (j.total ?? 0);
        let html = '';
        if (j.data.length === 0) {
            html = '<div style="padding:24px;text-align:center;color:var(--text-muted);">Sin registros de auditoría</div>';
        } else {
            const _esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
            j.data.forEach((r) => {
                const acc = r.estado_nuevo === 'SI' ? 'INGRESO' : 'SALIDA';
                const time = r.fecha_cambio ? r.fecha_cambio.substring(11, 19) : '--:--:--';
                html += `<div class="audit-row" style="padding:12px 18px; border-bottom:1px solid rgba(255,255,255,0.03); display:flex; justify-content:space-between; align-items:center;">
                    <div>
                        <b style="color:var(--brand-3);">${_esc(r.nombre || ('Persona #' + r.id_persona))}</b>
                        <span style="color:var(--text-muted); font-size:0.7rem; margin-left:8px;">${r.cedula ? 'V-' + _esc(r.cedula) : ''} ${r.mesa ? '· Mesa ' + _esc(r.mesa) : ''}</span>
                        <div style="font-size:0.7rem; color:var(--text-muted); margin-top:2px;">[${time}] <b style="color:var(--brand-3);">${_esc(r.analista || 'SISTEMA')}</b> marcó ${acc}${r.ip_address ? ' · IP ' + _esc(r.ip_address) : ''}</div>
                    </div>
                    <span style="color:var(--text-muted); font-size:0.7rem;">#${r.id_log}</span>
                </div>`;
            });
        }
        box.innerHTML = html;
        const total = j.total ?? 0;
        const paginas = Math.ceil(total / 10) || 1;
        if (pag) {
            pag.innerHTML = '';
            for (let i = 1; i <= paginas; i++) {
                const btn = document.createElement('button');
                btn.textContent = i;
                btn.className = i === audPage ? 'btn-filter active' : 'btn-filter';
                btn.onclick = () => cargarAuditoria(i);
                pag.appendChild(btn);
            }
        }
    }
    const audFiltro = document.getElementById('aud-filtro');
    if (audFiltro) audFiltro.addEventListener('input', () => cargarAuditoria(1));
    cargarAuditoria(1);
}

window.addEventListener('load', initMejorasVisuales);

// ---- TEMA MÚLTIPLE (oscuro, claro, noche, seguridad) ----
const TEMAS = ['dark', 'light', 'noche', 'seguridad'];
const TEMA_ICONO = { dark: '🌙', light: '☀️', noche: '🌃', seguridad: '🛡️' };
const TEMA_NOMBRE = { dark: 'Oscuro', light: 'Claro', noche: 'Noche', seguridad: 'Seguridad' };

window.toggleTheme = function () {
    const actual = document.body.dataset.tema || localStorage.getItem('as_theme') || 'dark';
    const idx = TEMAS.indexOf(actual);
    const siguiente = TEMAS[(idx + 1) % TEMAS.length];
    setTema(siguiente);
};

window.setTema = function (tema) {
    TEMAS.forEach((t) => document.body.classList.remove(t));
    document.body.classList.add(tema);
    document.body.dataset.tema = tema;
    localStorage.setItem('as_theme', tema);
    const btn = document.getElementById('btn-theme');
    if (btn) btn.textContent = TEMA_ICONO[tema] || '🌙';
    const panel = document.getElementById('tema-panel');
    if (panel) panel.style.display = 'none';
    document.querySelectorAll('#tema-panel button').forEach((b) => {
        b.classList.toggle('activo', b.textContent.trim() === TEMA_NOMBRE[tema]);
    });
    if (typeof showToast === 'function') showToast('Tema: ' + TEMA_NOMBRE[tema], 'info');
};

window.toggleTemas = function () {
    const panel = document.getElementById('tema-panel');
    const btn = document.getElementById('btn-temas');
    if (!panel || !btn) return;
    if (panel.style.display === 'block') {
        panel.style.display = 'none';
        return;
    }
    const r = btn.getBoundingClientRect();
    panel.style.position = 'fixed';
    panel.style.top = (r.bottom + 8) + 'px';
    panel.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    panel.style.left = 'auto';
    panel.style.display = 'block';
};
document.addEventListener('click', function (e) {
    const panel = document.getElementById('tema-panel');
    const btn = document.getElementById('btn-temas');
    if (panel && btn && !panel.contains(e.target) && !btn.contains(e.target)) {
        panel.style.display = 'none';
    }
});

(function aplicarTemaGuardado() {
    const guardado = localStorage.getItem('as_theme') || 'dark';
    if (TEMAS.includes(guardado)) {
        setTema(guardado);
    } else {
        setTema('dark');
    }
})();
