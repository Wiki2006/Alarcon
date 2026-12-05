// ============================================================
// CAPA DE INTERACTIVIDAD — ALARCÓN SEGURIDAD
// Ripple, confeti, sonidos, atajos de teclado y micro-UX
// ============================================================
(function () {
    'use strict';

    // ---------- SONIDOS (WebAudio, sin archivos externos) ----------
    let audioCtx = null;
    function beep(freq, dur, type, when, vol) {
        try {
            if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            if (audioCtx.state === 'suspended') audioCtx.resume();
            const o = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            o.type = type || 'sine';
            o.frequency.value = freq;
            const t = audioCtx.currentTime + (when || 0);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            o.connect(g); g.connect(audioCtx.destination);
            o.start(t); o.stop(t + dur + 0.05);
        } catch (e) { /* audio no disponible */ }
    }
    window.playSound = function (kind) {
        if (localStorage.getItem('as_sound') === '0') return;
        if (kind === 'ok') { beep(660, 0.12, 'sine', 0, 0.1); beep(880, 0.2, 'sine', 0.1, 0.1); }
        else if (kind === 'err') { beep(190, 0.28, 'square', 0, 0.07); }
        else if (kind === 'scan') { beep(540, 0.09, 'triangle', 0, 0.09); }
    };

    // ---------- TOGGLE SONIDO (botón del header) ----------
    const SOUND_ICON_ON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.5 8.5a5 5 0 0 1 0 7"></path><path d="M19 5a9 9 0 0 1 0 14"></path></svg>';
    const SOUND_ICON_OFF = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>';
    function refreshSoundBtn() {
        const btn = document.getElementById('btn-sound');
        if (!btn) return;
        const on = localStorage.getItem('as_sound') !== '0';
        btn.classList.toggle('off', !on);
        btn.innerHTML = on ? SOUND_ICON_ON : SOUND_ICON_OFF;
        btn.title = on ? 'Sonidos activados' : 'Sonidos desactivados';
    }
    window.toggleSound = function () {
        const on = localStorage.getItem('as_sound') !== '0';
        localStorage.setItem('as_sound', on ? '0' : '1');
        refreshSoundBtn();
        window.playSound && window.playSound(on ? 'err' : 'ok');
        showToast(on ? 'Sonidos desactivados' : 'Sonidos activados', on ? 'error' : 'success');
    };

    // ---------- RIPPLE EN BOTONES ----------
    const RIPPLE_SEL = '.btn, .btn-scan-main, .btn-in, .btn-out, .btn-del, .btn-qr-row, .chip-filtro, .tab, .btn-confirm-yes, .btn-confirm-no, .btn-scanner-close, .btn-export, .btn-sound, .btn-top';
    function applyRippleHost() {
        document.querySelectorAll(RIPPLE_SEL).forEach(function (el) { el.classList.add('ripple-target'); });
    }
    document.addEventListener('click', function (e) {
        const btn = e.target.closest(RIPPLE_SEL);
        if (!btn) return;
        const rect = btn.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height) * 1.1;
        const r = document.createElement('span');
        r.className = 'ripple';
        // Posicionamiento absoluto SIEMPRE: sin esto el span entra en el flujo
        // del botón (flex) y lo agranda en cada clic.
        r.style.cssText = 'position:absolute;pointer-events:none;border-radius:50%;';
        r.style.width = r.style.height = size + 'px';
        r.style.left = (e.clientX - rect.left - size / 2) + 'px';
        r.style.top = (e.clientY - rect.top - size / 2) + 'px';
        btn.appendChild(r);
        setTimeout(function () { r.remove(); }, 700);
    });

    // ---------- CONFETI (celebración al registrar) ----------
    window.confettiBurst = function (anchor, count) {
        const el = (typeof anchor === 'string') ? document.querySelector(anchor) : anchor;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const n = count || 26;
        const colors = ['#e77e01', '#ffa02e', '#ffd60a', '#00e676', '#00f2ff', '#bd93f9', '#ffffff'];
        for (let i = 0; i < n; i++) {
            const p = document.createElement('div');
            p.className = 'confetti';
            const size = 5 + Math.random() * 7;
            const angle = Math.random() * Math.PI * 2;
            const dist = 60 + Math.random() * 150;
            p.style.left = x + 'px';
            p.style.top = y + 'px';
            p.style.width = size + 'px';
            p.style.height = (size * (0.4 + Math.random())) + 'px';
            p.style.background = colors[i % colors.length];
            p.style.setProperty('--dx', (Math.cos(angle) * dist) + 'px');
            p.style.setProperty('--dy', (Math.sin(angle) * dist + 140) + 'px');
            p.style.setProperty('--rot', (Math.random() * 720 - 360) + 'deg');
            document.body.appendChild(p);
            setTimeout(function () { p.remove(); }, 1450);
        }
    };

    // ---------- CELEBRACIÓN: cada ingreso + categoría completada ----------
    let lastGlobalSi = null;
    const completedCats = new Set();
    if (window.masterData) {
        lastGlobalSi = masterData.filter(function (p) { return p[3] === 'SI'; }).length;
    }
    const origGlobal = window.actualizarContadorGlobal;
    if (typeof origGlobal === 'function') {
        window.actualizarContadorGlobal = function () {
            const before = lastGlobalSi;
            origGlobal();
            if (!window.masterData) return;
            const si = masterData.filter(function (p) { return p[3] === 'SI'; }).length;
            if (before !== null && si > before) {
                confettiBurst(document.querySelector('.stat-badge'));
                playSound('ok');
            }
            document.querySelectorAll('.stat-card.completed').forEach(function (card) {
                const nameEl = card.querySelector('.stat-cat');
                const name = nameEl ? nameEl.textContent : '';
                if (name && !completedCats.has(name)) {
                    completedCats.add(name);
                    confettiBurst(card, 34);
                    playSound('ok');
                }
            });
            lastGlobalSi = si;
        };
    }

    // ---------- TOASTS CON VARIANTES (success / error / info) ----------
    window.showToast = function (msg, type) {
        type = type || 'info';
        let container = document.getElementById('toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toast-container';
            document.body.appendChild(container);
        }
        const toast = document.createElement('div');
        toast.className = 'toast toast-' + type;
        toast.innerHTML = '<span class="toast-ico">' + (type === 'success' ? '✓' : type === 'error' ? '✕' : '◉') + '</span><span class="toast-msg"></span>';
        toast.querySelector('.toast-msg').textContent = msg;
        container.appendChild(toast);
        if (type === 'error') playSound('err');
        setTimeout(function () {
            toast.classList.add('out');
            setTimeout(function () { toast.remove(); }, 400);
        }, type === 'error' ? 6000 : 4200);
    };

    // ---------- PANTALLA COMPLETA & ATAJOS ----------
    window.toggleFullScreen = function () {
        try {
            if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(function () {});
                if (window.showToast) window.showToast('Modo Pantalla Completa activado', 'info');
            } else {
                if (document.exitFullscreen) document.exitFullscreen().catch(function () {});
                if (window.showToast) window.showToast('Pantalla Completa desactivada', 'info');
            }
        } catch (e) {}
    };

    window.toggleShortcutsModal = function () {
        const modal = document.getElementById('modal-shortcuts');
        if (!modal) return;
        const isVisible = modal.style.display === 'flex';
        modal.style.display = isVisible ? 'none' : 'flex';
    };

    // ---------- RELOJ OPERATIVO EN VIVO ----------
    function initLiveClock() {
        const timeEl = document.getElementById('clock-time');
        const dateEl = document.getElementById('clock-date');
        if (!timeEl || !dateEl) return;
        const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
        const DIAS = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
        function tick() {
            const now = new Date();
            const h = String(now.getHours()).padStart(2, '0');
            const m = String(now.getMinutes()).padStart(2, '0');
            const s = String(now.getSeconds()).padStart(2, '0');
            timeEl.textContent = h + ':' + m + ':' + s;
            const diaSem = DIAS[now.getDay()];
            const dia = String(now.getDate()).padStart(2, '0');
            const mes = MESES[now.getMonth()];
            const anio = now.getFullYear();
            dateEl.textContent = diaSem + ' ' + dia + ' ' + mes + ' ' + anio;
        }
        tick();
        setInterval(tick, 1000);
    }

    // ---------- DETECCIÓN DE CONEXIÓN EN TIEMPO REAL ----------
    window.addEventListener('offline', function () {
        if (window.showToast) window.showToast('⚡ Conexión perdida con el servidor local', 'error');
        const dot = document.getElementById('live-dot');
        if (dot) dot.style.background = '#ff5252';
    });
    window.addEventListener('online', function () {
        if (window.showToast) window.showToast('🟢 Conexión restablecida con el servidor', 'success');
        const dot = document.getElementById('live-dot');
        if (dot) dot.style.background = '#00e676';
    });

    // ---------- ATAJOS DE TECLADO ----------
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            if (typeof closeConfirmQR === 'function') closeConfirmQR();
            if (typeof stopScanner === 'function') stopScanner();
            const sm = document.getElementById('modal-shortcuts');
            if (sm) sm.style.display = 'none';
            return;
        }
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        
        // ? o Shift + / abre atajos
        if (e.key === '?' || (e.shiftKey && e.key === '/')) {
            e.preventDefault();
            window.toggleShortcutsModal();
            return;
        }
        // F2 o Espacio abre escáner de inmediato
        if ((e.key === 'F2' || e.code === 'Space') && typeof startScanner === 'function') {
            e.preventDefault();
            startScanner();
            return;
        }
        // / o Ctrl+K enfoca búsqueda
        if (e.key === '/' || (e.ctrlKey && e.key.toLowerCase() === 'k')) {
            e.preventDefault();
            const i = document.getElementById('busq');
            if (i) { i.focus(); i.select(); }
            return;
        }
        if (e.key.toLowerCase() === 's' && typeof startScanner === 'function') {
            startScanner();
            return;
        }
    });

    // ---------- NAVEGACIÓN CON FLECHAS EN LAS TABS ----------
    document.querySelectorAll('.tabs').forEach(function (tabs) {
        tabs.addEventListener('keydown', function (e) {
            const btns = Array.prototype.slice.call(tabs.querySelectorAll('.tab'));
            const idx = btns.indexOf(document.activeElement);
            if (idx === -1) return;
            if (e.key === 'ArrowRight') { e.preventDefault(); (btns[idx + 1] || btns[0]).focus(); }
            if (e.key === 'ArrowLeft') { e.preventDefault(); (btns[idx - 1] || btns[btns.length - 1]).focus(); }
        });
    });

    // ---------- BUSCADOR: botón limpiar + contador de resultados ----------
    function updateSearchUI() {
        const input = document.getElementById('busq');
        const clearBtn = document.getElementById('busq-clear');
        const countEl = document.getElementById('busq-count');
        if (!input) return;
        const q = input.value;
        if (clearBtn) clearBtn.classList.toggle('visible', q.length > 0);
        if (countEl) {
            if (q.length > 0) {
                const rows = document.querySelectorAll('#lista .row').length;
                const total = window.masterData ? masterData.length : 0;
                countEl.textContent = rows + ' DE ' + total;
                countEl.classList.add('visible');
            } else {
                countEl.classList.remove('visible');
            }
        }
    }
    window.clearSearch = function () {
        const input = document.getElementById('busq');
        if (input) { input.value = ''; }
        if (typeof render === 'function') render();
        if (input) input.focus();
    };
    const origRender = window.render;
    if (typeof origRender === 'function') {
        window.render = function () {
            origRender();
            updateSearchUI();
        };
    }

    // ---------- COPIAR CÉDULA AL HACER CLIC ----------
    document.addEventListener('click', function (e) {
        const tag = e.target.closest('.cedula-text');
        if (!tag) return;
        const text = tag.textContent.trim().replace(/^V-?/i, '');
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () {
                showToast('Cédula ' + text + ' copiada', 'success');
            }).catch(function () {});
        }
    });

    // ---------- SALUDO DINÁMICO + VOLVER ARRIBA + SPOTLIGHT ----------
    const now = new Date();
    const h = now.getHours();
    const saludo = (h < 12) ? 'Buenos días' : (h < 19) ? 'Buenas tardes' : 'Buenas noches';
    const kicker = document.querySelector('.kicker');
    if (kicker && !kicker.dataset.greet) {
        kicker.dataset.greet = '1';
        kicker.textContent = saludo + ' · ' + kicker.textContent;
    }

    window.scrollToTop = function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const btnTop = document.getElementById('btn-top');
    if (btnTop) {
        let topTicking = false;
        window.addEventListener('scroll', function () {
            if (topTicking) return;
            topTicking = true;
            requestAnimationFrame(function () {
                btnTop.classList.toggle('visible', (window.scrollY || document.documentElement.scrollTop) > 420);
                topTicking = false;
            });
        }, { passive: true });
    }

    // Header compacto: al desplazarse se ocultan los controles secundarios
    // y solo quedan logo, nombre, acciones, usuario y salir.
    const dashHeader = document.querySelector('.dash-header');
    if (dashHeader) {
        let headerTicking = false;
        const actualizarHeader = function () {
            const y = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
            const threshold = window.innerWidth <= 768 ? 25 : 45;
            dashHeader.classList.toggle('is-scrolled', y > threshold);
            headerTicking = false;
        };
        window.addEventListener('scroll', function () {
            if (headerTicking) return;
            headerTicking = true;
            requestAnimationFrame(actualizarHeader);
        }, { passive: true });
        
        window.addEventListener('resize', function() {
            if (headerTicking) return;
            headerTicking = true;
            requestAnimationFrame(actualizarHeader);
        });
        
        actualizarHeader();
    }

    const spot = document.querySelector('.spotlight');
    if (spot) {
        let spotTicking = false;
        document.addEventListener('mousemove', function (e) {
            if (spotTicking) return;
            spotTicking = true;
            requestAnimationFrame(function () {
                spot.style.left = e.clientX + 'px';
                spot.style.top = e.clientY + 'px';
                document.body.classList.add('spot-active');
                spotTicking = false;
            });
        }, { passive: true });
    }

    // ---------- INICIALIZACIÓN ----------
    window.addEventListener('load', function () {
        applyRippleHost();
        refreshSoundBtn();
        initLiveClock();
        updateSearchUI();
        document.querySelectorAll('.stat-card.completed').forEach(function (card) {
            const n = card.querySelector('.stat-cat');
            if (n) completedCats.add(n.textContent);
        });
    });
})();
