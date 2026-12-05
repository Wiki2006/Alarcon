<?php
/**
 * PANEL DE CONTROL - ALARCÓN SEGURIDAD
 */

require_once '../includes/auth.php';
require_once '../Conexion/db.php';
require_once '../includes/config.php';
require_once '../includes/endpoints.php';
security_headers();

// Cargar categorías y estadísticas
$cats = [];
$cat_stats = [];
$total_registros = 0;
$total_si = 0;
$color_map = [];

// Turno automático según la hora actual si no está definido
if (!isset($_SESSION['turno'])) {
    $hour = (int)date('G');
    if ($hour >= 6 && $hour < 14) {
        $_SESSION['turno'] = 'Mañana';
    } elseif ($hour >= 14 && $hour < 22) {
        $_SESSION['turno'] = 'Tarde';
    } else {
        $_SESSION['turno'] = 'Nocturno';
    }
}

// Manejo de cambio de turno
if (isset($_POST['set_shift'])) {
    header('Content-Type: text/plain');
    if (!isset($_SESSION['analista'])) { echo "ERROR"; exit; }
    if (!csrf_verify()) { echo "ERROR"; exit; }
    $shift = trim($_POST['set_shift']);
    if (in_array($shift, ['Mañana', 'Tarde', 'Nocturno'], true)) {
        $_SESSION['turno'] = $shift;
        echo "OK";
    } else {
        echo "ERROR";
    }
    exit;
}

$db_latency = 5;
try {
    $t0 = microtime(true);
    $pdo->query("SELECT 1");
    $db_latency = round((microtime(true) - $t0) * 1000);
} catch (Exception $e) {}

// Mantenimiento automático de la base de datos (se ejecuta solo cada 5 días).
require_once '../includes/mantenimiento.php';
mantenimiento_automatico($pdo);
$mantenimiento_estado = mantenimiento_estado($pdo);

$hourly_stats = array_fill(0, 24, 0);
try {
    $stmt_hr = $pdo->query("SELECT EXTRACT(HOUR FROM fecha_cambio) as hr, COUNT(*) as cnt FROM asistencia_log WHERE estado_nuevo = 'SI' GROUP BY hr");
    while ($r = $stmt_hr->fetch()) {
        $hourly_stats[(int)$r['hr']] = (int)$r['cnt'];
    }
} catch (Exception $e) {}

try {
    // Estadísticas SIEMPRE sobre la lista completa: los totales deben ser
    // reales aunque el rol de solo lectura solo vea a los que ya ingresaron.
    $stmt = $pdo->query("
        SELECT tipo as categoria, COUNT(*) as total,
            SUM(CASE WHEN estado = 'SI' THEN 1 ELSE 0 END) as presentes
        FROM asistencias GROUP BY tipo ORDER BY tipo
    ");

    $paleta = ['#ffa02e', '#00f2ff', '#70ff70', '#ff7eb3', '#ffca28', '#bd93f9', '#c3269c', '#8cba79', '#ff8533', '#00d4ff', '#ff6b6b', '#4ecdc4'];
    $i = 0;

    while ($row = $stmt->fetch()) {
        $cat = $row['categoria'] ?? 'SIN CATEGORIA';
        $cats[] = $cat;
        $cat_stats[$cat] = ['total' => (int)$row['total'], 'si' => (int)$row['presentes']];
        $color_map[$cat] = $paleta[$i % count($paleta)];
        $i++;
        $total_registros += $row['total'];
        $total_si += $row['presentes'];
    }
} catch (Exception $e) {
    error_log("Error: " . $e->getMessage());
}

$inicial = strtoupper(substr($_SESSION['analista'] ?? 'A', 0, 1));

// ============================================
// ENDPOINT: REGISTRO RÁPIDO DE PERSONA (POST)
// ============================================
if (isset($_POST['registro_rapido'])) {
    header('Content-Type: application/json; charset=utf-8');
    if (!isset($_SESSION['analista'])) { echo json_encode(['ok'=>false,'msg'=>'Sin sesión']); exit; }
    if ((($_SESSION['rol'] ?? '') === 'stack')) { echo json_encode(['ok'=>false,'msg'=>'Sin permisos']); exit; }
    if (!csrf_verify()) { echo json_encode(['ok'=>false,'msg'=>'Token CSRF inválido']); exit; }

    $nombre = trim($_POST['nombre'] ?? '');
    $cedula = trim($_POST['cedula'] ?? '');
    $tipo   = trim($_POST['tipo'] ?? 'GENERAL');
    $mesa   = trim($_POST['mesa'] ?? '');
    $empresa = trim($_POST['empresa'] ?? '');
    $cond   = trim($_POST['condicion'] ?? '');
    $obs    = trim($_POST['observacion'] ?? '');

    if ($nombre === '' || $cedula === '') {
        echo json_encode(['ok'=>false,'msg'=>'Nombre y cédula son obligatorios']); exit;
    }

    try {
        $nuevoId = (int)$pdo->query("SELECT COALESCE(MAX(id), 0) + 1 FROM asistencias")->fetchColumn();
        $stmt = $pdo->prepare("INSERT INTO asistencias (id, nombre, cedula, estado, tipo, mesa, empresa, observacion, condicion, analista)
            VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?)");
        $stmt->execute([$nuevoId, $nombre, $cedula, $tipo, $mesa, $empresa, $obs, $cond, $_SESSION['analista']]);
        echo json_encode(['ok'=>true,'id'=>$nuevoId,'msg'=>'Persona registrada']);
    } catch (Exception $e) {
        echo json_encode(['ok'=>false,'msg'=>$e->getMessage()]);
    }
    exit;
}

// ============================================
// ENDPOINT: AUDITORÍA PAGINADA (GET)
// ============================================
if (isset($_GET['auditoria'])) {
    header('Content-Type: application/json; charset=utf-8');
    if (!isset($_SESSION['analista'])) { echo json_encode([]); exit; }
    session_write_close();
    $page = max(1, (int)($_GET['page'] ?? 1));
    $per  = max(5, min(50, (int)($_GET['per'] ?? 10)));
    $off  = ($page - 1) * $per;
    $filtro = $_GET['filtro'] ?? '';
    try {
        $where = '';
        $params = [];
        if ($filtro !== '') {
            $where = "WHERE l.analista ILIKE ? OR a.nombre ILIKE ? OR l.estado_nuevo = ?";
            $params = ["%$filtro%", "%$filtro%", $filtro];
        }
        $cnt = $pdo->prepare("SELECT COUNT(*) FROM asistencia_log l LEFT JOIN asistencias a ON l.id_persona = a.id $where");
        $cnt->execute($params);
        $total = (int)$cnt->fetchColumn();
        $stmt = $pdo->prepare("
            SELECT l.id_log, l.id_persona, l.estado_anterior, l.estado_nuevo, l.analista, l.fecha_cambio, a.nombre, a.cedula, a.mesa, l.ip_address, l.user_agent
            FROM asistencia_log l
            LEFT JOIN asistencias a ON l.id_persona = a.id
            $where
            ORDER BY l.id_log DESC
            LIMIT ? OFFSET ?
        ");
        $params[] = $per; $params[] = $off;
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        echo json_encode(['total'=>$total,'page'=>$page,'per'=>$per,'data'=>$rows]);
    } catch (Exception $e) {
        echo json_encode(['error'=>$e->getMessage()]);
    }
    exit;
}

// ============================================
// ENDPOINT: ESTADÍSTICAS POR TURNO (GET)
// ============================================
if (isset($_GET['stats_turno'])) {
    header('Content-Type: application/json; charset=utf-8');
    if (!isset($_SESSION['analista'])) { echo json_encode([]); exit; }
    session_write_close();
    try {
        $stmt = $pdo->query("
            SELECT analista as turno, COUNT(*) as total,
                SUM(CASE WHEN estado = 'SI' THEN 1 ELSE 0 END) as presentes
            FROM asistencias
            WHERE analista <> ''
            GROUP BY analista ORDER BY presentes DESC
        ");
        echo json_encode($stmt->fetchAll());
    } catch (Exception $e) {
        echo json_encode(['error'=>$e->getMessage()]);
    }
    exit;
}
?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Panel Control | Alarcón</title>
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <meta name="theme-color" content="#e77e01">
    <meta name="csrf-token" content="<?php echo htmlspecialchars(csrf_token(), ENT_QUOTES, 'UTF-8'); ?>">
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
        <?php include '../includes/ui/header.php'; ?>
        <?php include '../includes/ui/master_panel.php'; ?>
        <?php include '../includes/ui/monitor_card.php'; ?>

        <?php if ((($_SESSION['rol'] ?? '') !== 'stack')): ?>
        <div class="section-head analytics-head">
            <h2>📊 ANALYTICS Y FLUJO DE INGRESOS</h2>
            <span class="section-sub"><span class="live-dot small"></span> Distribución horaria · Turno: <b id="current-shift-label"><?php echo htmlspecialchars($_SESSION['turno'] ?? 'Mañana'); ?></b></span>
        </div>
        <div class="analytics-grid analytics-flow-grid">
            <div class="card analytics-card analytics-card-chart">
                <h3 class="analytics-title">FLUJO HORARIO DE ASISTENCIAS</h3>
                <div class="analytics-chart-box">
                    <canvas id="flowChart"></canvas>
                </div>
            </div>
            <div class="card analytics-card analytics-card-stream">
                <h3 class="analytics-title">⚡ ACTIVITY STREAM (EN VIVO)</h3>
                <div id="audit-stream-box" class="activity-stream-box">
                    <div class="activity-stream-empty">Cargando flujo de actividad...</div>
                </div>
            </div>
        </div>
        <?php endif; ?>

        <?php if ((($_SESSION['rol'] ?? '') !== 'stack')): ?>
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
        <?php endif; ?>

        <div class="controls-bar <?php echo in_array($_SESSION['rol'] ?? '', ['stack', 'admin'], true) ? 'monitor-active' : ''; ?>">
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
                    <span class="stat-highlight"><?php echo $total_si; ?></span>
                    <span class="slash">/</span>
                    <span class="stat-total"><?php echo $total_registros; ?></span>
                </b>
            </div>
        </div>

        <?php if ((($_SESSION['rol'] ?? '') !== 'stack')): ?>
        <div class="section-head">
            <h2>Resumen de Categorías</h2>
            <span class="section-sub"><span class="live-dot small"></span> Monitoreo en tiempo real</span>
        </div>
        <div class="stat-grid" id="cat-summary">
            <?php foreach ($cats as $c): ?>
                <?php $pMin = ($cat_stats[$c]['total'] > 0) ? round(($cat_stats[$c]['si'] / $cat_stats[$c]['total']) * 100) : 0; ?>
                <div class="stat-card <?php echo ($pMin >= 100) ? 'completed' : ''; ?>" style="color: <?php echo $color_map[$c]; ?>;">
                    <span class="stat-icon"></span>
                    <span class="stat-cat"><?php echo htmlspecialchars($c); ?></span>
                    <b>
                        <span class="si-val"><?php echo $cat_stats[$c]['si']; ?></span>
                        <span class="slash">/</span>
                        <span class="total-val"><?php echo $cat_stats[$c]['total']; ?></span>
                        <small class="percent"><?php echo $pMin; ?>%</small>
                    </b>
                    <div class="progress-bar-container">
                        <div class="progress-fill" style="width: <?php echo $pMin; ?>%;"></div>
                    </div>
                </div>
            <?php endforeach; ?>
        </div>
        <?php endif; ?>

        <?php $is_stack = (($_SESSION['rol'] ?? '') === 'stack'); ?>
        <div class="view-toolbar">
            <div class="filter-row">
                <?php if (!$is_stack): ?>
                <button class="btn-filter active" id="f-todos" onclick="setFiltroEstado('todos', this)">TODOS</button>
                <button class="btn-filter" id="f-porllegar" onclick="setFiltroEstado('porllegar', this)">POR LLEGAR</button>
                <?php endif; ?>
                <button class="btn-filter active" id="f-presentes" onclick="setFiltroEstado('presentes', this)" style="pointer-events:<?php echo $is_stack ? 'none' : 'auto'; ?>; opacity:<?php echo $is_stack ? '0.6' : '1'; ?>;">PRESENTES</button>
                <?php if (!$is_stack): ?>
                <select class="select cond-filtro" id="filtro-cond" onchange="setFiltroCondicion(this.value)">
                    <option value="">TODAS LAS CONDICIONES</option>
                </select>
                <?php endif; ?>
                <button class="btn-filter" id="btn-kiosco" onclick="toggleKiosco()" title="Pantalla completa / modo kiosco">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M8 3H5a2 2 0 0 0-2 2v3M16 21h3a2 2 0 0 0 2-2v-3M3 16l3-3M21 16l-3-3"></path>
                    </svg>
                    <span>PANTALLA COMPLETA</span>
                </button>
                <?php if ((($_SESSION['rol'] ?? '') !== 'stack')): ?>
                    <button class="btn-filter" onclick="abrirRegistroRapido()" title="Registro rápido de persona">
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
                    </button>
                <?php endif; ?>
            </div>

            <?php if (!$is_stack): ?>
            <div class="tabs">
                <button class="tab active" onclick="setCat('TODOS', this)">
                    <span>TODOS</span>
                    <span class="tab-num" id="count-TODOS"><?php echo $total_si; ?> / <?php echo $total_registros; ?></span>
                </button>
                <?php foreach ($cats as $c): ?>
                    <button class="tab" onclick="setCat('<?php echo htmlspecialchars($c); ?>', this)" style="--cat: <?php echo $color_map[$c]; ?>;">
                        <span><?php echo strtoupper(htmlspecialchars($c)); ?></span>
                        <span class="tab-num"><?php echo $cat_stats[$c]['si']; ?> / <?php echo $cat_stats[$c]['total']; ?></span>
                    </button>
                <?php endforeach; ?>
            </div>
            <?php endif; ?>
        </div>

        <div class="section-head">
            <h2>Registro de Personas</h2>
            <span class="section-sub"><span class="live-dot small"></span>
                <?php if ($is_stack): ?>
                    Solo ingresados · <b><?php echo $total_si; ?></b> de <?php echo $total_registros; ?>
                <?php else: ?>
                    Vista general · <?php echo $total_registros; ?> registros
                <?php endif; ?>
            </span>
        </div>
        <div id="lista"></div>

        <?php if ((($_SESSION['rol'] ?? '') !== 'stack')): ?>
        <div class="section-head" style="margin-top: 30px;">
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
        <?php endif; ?>

        <footer class="page-footer">
            <span>ALARCÓNSEGURIDAD © 2026 — Sistema de control de acceso en tiempo real</span>
            <span class="footer-mid"><span class="live-dot small"></span> SISTEMA OPERATIVO · ACCESO RESTRINGIDO</span>
            <span>SESIÓN: <b><?php echo htmlspecialchars($_SESSION['analista'] ?? '', ENT_QUOTES, 'UTF-8'); ?></b></span>
        </footer>
    </div>

    <button type="button" class="btn-top" id="btn-top" onclick="scrollToTop()" title="Volver arriba" aria-label="Volver arriba">↑</button>

    <?php include '../includes/ui/modals.php'; ?>

    <script>
        const USER_ROLE = <?php echo json_encode(strtoupper($_SESSION['rol'] ?? '')); ?>;
        window.USUARIO_ACTUAL = <?php echo json_encode($_SESSION['analista'] ?? ''); ?>;
        window.masterData = <?php
            $js_data = [];
            try {
                // Se cargan todas las filas para poder calcular el TOTAL real
                // de la lista y recibir en vivo a los nuevos ingresados.
                // El rol 'stack' solo los MUESTRA si estado = 'SI' (ver render()).
                $stmt = $pdo->query("SELECT id, nombre, cedula, estado, tipo, mesa, observacion, condicion, empresa, extra FROM asistencias ORDER BY nombre");
                $rows = $stmt->fetchAll(PDO::FETCH_NUM);
                foreach ($rows as $r) {
                    $cat = $r[4] ?: 'SIN CATEGORIA';
                    $color = $color_map[$cat] ?? '#ffffff';
                    $hash = hash_hmac('sha256', (string)$r[0], $SECRET_KEY);
                    $hash_qr = substr($hash, 0, 24);
                    $js_data[] = [$r[0], $r[1], $r[2] ?? '', $r[3] ?? '', $cat, $color, $hash, $r[5] ?? '', $r[6] ?? '', $r[7] ?? '', $r[8] ?? '', $r[9] ?? '', $hash_qr];
                }
            } catch (Exception $e) {
                error_log("Error: " . $e->getMessage());
            }
            echo json_encode($js_data, JSON_UNESCAPED_UNICODE);
        ?>;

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
            fetch('', { method: 'POST', body: formData }).catch(() => {});
        }
        setInterval(updateAutoShift, 60000);
        document.addEventListener('DOMContentLoaded', updateAutoShift);

        // ---- Chart.js Flujo Horario & Activity Stream ----
        window.addEventListener('DOMContentLoaded', () => {
            const hourlyData = <?php echo json_encode(array_values($hourly_stats)); ?>;
            const ctxFlow = document.getElementById('flowChart');
            if (ctxFlow && typeof Chart !== 'undefined') {
                const labels = [];
                for(let i=0; i<24; i++) labels.push((i < 10 ? '0' + i : i) + ':00');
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
                    .then(res => res.json())
                    .then(data => {
                        const box = document.getElementById('audit-stream-box');
                        if (!box || !Array.isArray(data)) return;
                        if (data.length === 0) {
                            box.innerHTML = '<div style="color:var(--text-muted); text-align:center; padding:20px;">Sin registros de actividad aún.</div>';
                            return;
                        }
                        let html = '';
                        data.forEach(item => {
                            const time = item.fecha_cambio ? item.fecha_cambio.substring(11, 19) : '--:--:--';
                            const action = item.estado_nuevo === 'SI' ? '<span style="color:var(--success);">INGRESO</span>' : '<span style="color:var(--danger);">SALIDA</span>';
                            const _esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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
    </script>
        <?php if (($_SESSION['rol'] ?? '') === 'stack'): ?>
        <script>
        // Solo lectura: forzar vista SOLO ESTÁN
        document.addEventListener('DOMContentLoaded', function() {
            filtroEstado = 'presentes';
            const btnPresentes = document.getElementById('f-presentes');
            if (btnPresentes) btnPresentes.classList.add('active');
            if (typeof render === 'function') render();
        });
        </script>
        <?php endif; ?>

        <script>
        // --- PWA: registrar service worker ---
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('../sw.js')
                .then(() => console.log('SW registrado'))
                .catch(err => console.log('SW error:', err));
        }

        // --- MODO KIOSCO / PANTALLA COMPLETA ---
        window.toggleKiosco = function() {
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
        </script>

    <script src="../scripts/lib/jspdf.umd.min.js"></script>
    <script src="../scripts/lib/qrcode.min.js"></script>
    <script src="../scripts/lib/html5-qrcode.min.js"></script>
    <script src="../scripts/lib/chart.min.js"></script>
    <script>
        // Datos adicionales inyectados por PHP para gráficos avanzados
        window.TURNOS_DATA = <?php
            $turnos = [];
            try {
                $stmtT = $pdo->query("
                    SELECT analista as turno, COUNT(*) as total,
                        SUM(CASE WHEN estado = 'SI' THEN 1 ELSE 0 END) as presentes
                    FROM asistencias
                    WHERE analista <> ''
                    GROUP BY analista ORDER BY presentes DESC
                ");
                while ($r = $stmtT->fetch()) {
                    $turnos[] = ['turno'=>$r['turno'],'total'=>(int)$r['total'],'presentes'=>(int)$r['presentes']];
                }
            } catch (Exception $e) { error_log($e->getMessage()); }
            echo json_encode($turnos);
        ?>;

        // Funciones globales de mejoras
        window.abrirRegistroRapido = function() {
            const modal = document.getElementById('modal-registro-rapido');
            if (modal) modal.style.display = 'flex';
            document.getElementById('rr-nombre').focus();
        };

        window.exportarPDF = function() {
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
                    const nombre = f.querySelector('b')?.textContent || '';
                    const estado = f.classList.contains('row-in') ? 'PRESENTE' : 'AUSENTE';
                    doc.setFontSize(9);
                    doc.setTextColor(10, 10, 10);
                    doc.text((i+1) + '. ' + nombre + ' — ' + estado, 15, y);
                    y += 6;
                    if (y > 270) { doc.addPage(); y = 35; }
                });
            }
            doc.save('Reporte_Alarcon_' + new Date().toISOString().slice(0,10) + '.pdf');
            showToast('PDF exportado correctamente', 'success');
        };
    </script>
    <script src="../scripts/panel.js?v=39"></script>
    <script src="../scripts/interact.js?v=39"></script>
    <script>
        function initMejorasVisuales() {
            // --- GRÁFICO DE BARAS: CATEGORÍAS (presentes vs ausentes) ---
            const ctxBar = document.getElementById('catBarChart');
            if (ctxBar && typeof Chart !== 'undefined') {
                const cats = <?php echo json_encode(array_keys($cat_stats)); ?>;
                const siData = <?php echo json_encode(array_column($cat_stats, 'si')); ?>;
                const noData = cats.map((c, i) => {
                    const total = <?php echo json_encode(array_column($cat_stats, 'total')); ?>[i];
                    const s = siData[i];
                    return total - s;
                });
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

            // --- GRÁFICO DE TORTA: TURNOS ---
            const ctxPie = document.getElementById('turnoPieChart');
            const leyenda = document.getElementById('turno-leyenda');
            if (ctxPie && typeof Chart !== 'undefined' && window.TURNOS_DATA && window.TURNOS_DATA.length) {
                const labels = window.TURNOS_DATA.map(t => t.turno);
                const data = window.TURNOS_DATA.map(t => t.presentes);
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
                const filtro = document.getElementById('aud-filtro').value;
                const res = await fetch(`control.php?auditoria=1&page=${page}&per=10&filtro=${encodeURIComponent(filtro)}`);
                const j = await res.json();
                const box = document.getElementById('aud-listado');
                const pag = document.querySelector('.aud-paginacion');
                const totalEl = document.getElementById('aud-total');
                if (!box || !j.data) return;
                totalEl.textContent = 'Total: ' + (j.total ?? 0);
                let html = '';
                if (j.data.length === 0) {
                    html = '<div style="padding:24px;text-align:center;color:var(--text-muted);">Sin registros de auditoría</div>';
                } else {
                    const _esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
                    j.data.forEach(r => {
                        const acc = r.estado_nuevo === 'SI' ? 'INGRESO' : 'SALIDA';
                        const time = r.fecha_cambio ? r.fecha_cambio.substring(11, 19) : '--:--:--';
                        html += `<div class="audit-row" style="padding:12px 18px; border-bottom:1px solid rgba(255,255,255,0.03); display:flex; justify-content:space-between; align-items:center;">
                            <div>
                                <b style="color:var(--brand-3);">${_esc(r.nombre || ('Persona #' + r.id_persona))}</b>
                                <span style="color:var(--text-muted); font-size:0.7rem; margin-left:8px;">${r.cedula ? 'V-'+_esc(r.cedula) : ''} ${r.mesa ? '· Mesa '+_esc(r.mesa) : ''}</span>
                                <div style="font-size:0.7rem; color:var(--text-muted); margin-top:2px;">[${time}] <b style="color:var(--brand-3);">${_esc(r.analista || 'SISTEMA')}</b> marcó ${acc}${r.ip_address ? ' · IP ' + _esc(r.ip_address) : ''}</div>
                            </div>
                            <span style="color:var(--text-muted); font-size:0.7rem;">#${r.id_log}</span>
                        </div>`;
                    });
                }
                box.innerHTML = html;
                const total = j.total ?? 0;
                const paginas = Math.ceil(total / 10) || 1;
                pag.innerHTML = '';
                for (let i = 1; i <= paginas; i++) {
                    const btn = document.createElement('button');
                    btn.textContent = i;
                    btn.className = i === audPage ? 'btn-filter active' : 'btn-filter';
                    btn.onclick = () => cargarAuditoria(i);
                    pag.appendChild(btn);
                }
            }
            document.getElementById('aud-filtro')?.addEventListener('input', () => cargarAuditoria(1));
            cargarAuditoria(1);
        }

        window.addEventListener('load', initMejorasVisuales);
    </script>

    <script>
    // ---- TEMA MÚLTIPLE (oscuro, claro, noche, seguridad) ----
    const TEMAS = ['dark', 'light', 'noche', 'seguridad'];
    const TEMA_ICONO = { dark: '🌙', light: '☀️', noche: '🌃', seguridad: '🛡️' };
    const TEMA_NOMBRE = { dark: 'Oscuro', light: 'Claro', noche: 'Noche', seguridad: 'Seguridad' };

    window.toggleTheme = function() {
        const actual = document.body.dataset.tema || localStorage.getItem('as_theme') || 'dark';
        const idx = TEMAS.indexOf(actual);
        const siguiente = TEMAS[(idx + 1) % TEMAS.length];
        setTema(siguiente);
    };

    window.setTema = function(tema) {
        TEMAS.forEach(t => document.body.classList.remove(t));
        document.body.classList.add(tema);
        document.body.dataset.tema = tema;
        localStorage.setItem('as_theme', tema);
        const btn = document.getElementById('btn-theme');
        if (btn) btn.textContent = TEMA_ICONO[tema] || '🌙';
        const panel = document.getElementById('tema-panel');
        if (panel) panel.style.display = 'none';
        document.querySelectorAll('#tema-panel button').forEach(b => {
            b.classList.toggle('activo', b.textContent.trim() === TEMA_NOMBRE[tema]);
        });
        if (typeof showToast === 'function') showToast('Tema: ' + TEMA_NOMBRE[tema], 'info');
    };

    window.toggleTemas = function() {
        const panel = document.getElementById('tema-panel');
        const btn = document.getElementById('btn-temas');
        if (!panel || !btn) return;
        if (panel.style.display === 'block') {
            panel.style.display = 'none';
            return;
        }
        // Anclar el panel justo debajo del botón del selector de temas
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
    </script>
</body>
</html>
