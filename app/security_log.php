<?php
require_once '../includes/auth.php';
require_once '../Conexion/db.php';
require_once '../includes/config.php';
security_headers();

if (isset($_GET['mark_read'])) {
    $mid = (int)$_GET['mark_read'];
    if ($mid > 0) {
        $pdo->prepare('UPDATE security_alerts SET leido = TRUE WHERE id = ?')->execute([$mid]);
    }
    header('Location: security_log.php');
    exit;
}

if (($_SESSION['rol'] ?? '') !== 'admin') {
    http_response_code(403);
    exit('Acceso denegado');
}

$total24 = (int)$pdo->query("SELECT COUNT(*) FROM security_events WHERE fecha >= (CURRENT_TIMESTAMP - INTERVAL '24 hours')")->fetchColumn();
$failed24 = (int)$pdo->query("SELECT COUNT(*) FROM security_events WHERE fecha >= (CURRENT_TIMESTAMP - INTERVAL '24 hours') AND evento ILIKE '%fallido%'")->fetchColumn();
$blocked24 = (int)$pdo->query("SELECT COUNT(*) FROM security_events WHERE fecha >= (CURRENT_TIMESTAMP - INTERVAL '24 hours') AND evento ILIKE '%bloqueado%'")->fetchColumn();
$events = $pdo->query("SELECT * FROM security_events ORDER BY id DESC LIMIT 100")->fetchAll(PDO::FETCH_ASSOC);

$unreadAlerts = [];
try {
    $unreadAlerts = $pdo->query("SELECT id, nivel, titulo, mensaje FROM security_alerts
        WHERE leido = FALSE ORDER BY id DESC LIMIT 10")->fetchAll(PDO::FETCH_ASSOC);
} catch (Throwable $e) {
    error_log('security_log alerts: ' . $e->getMessage());
}
?>
<!DOCTYPE html>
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
        <header class="topbar">
            <div class="topbar-brand">
                <div class="topbar-logo"></div>
                <div><h1 class="topbar-title">EVENTOS DE SEGURIDAD</h1><span class="topbar-subtitle">Monitoreo y auditoría de intentos sospechosos</span></div>
            </div>
            <div class="topbar-actions"><a href="admin_usuarios.php" class="btn btn-brand">← ADMIN</a></div>
        </header>
        <div class="sec-grid">
            <div class="sec-card"><span>Total 24h</span><b><?php echo $total24; ?></b></div>
            <div class="sec-card"><span>Logins fallidos 24h</span><b style="color:var(--danger);"><?php echo $failed24; ?></b></div>
            <div class="sec-card"><span>Bloqueos 24h</span><b style="color:var(--warning);"><?php echo $blocked24; ?></b></div>
        </div>
        <?php if (!empty($unreadAlerts)): ?>
        <div style="margin:12px 0 18px; display:grid; gap:10px;">
            <?php foreach ($unreadAlerts as $a): ?>
            <div class="alert <?php echo $a['nivel']==='danger' ? 'alert-err' : 'alert-warn'; ?>" style="display:flex; justify-content:space-between; gap:10px; align-items:center;">
                <div><b><?php echo htmlspecialchars((string)$a['titulo'],ENT_QUOTES,'UTF-8'); ?></b> — <?php echo htmlspecialchars((string)$a['mensaje'],ENT_QUOTES,'UTF-8'); ?></div>
                <a href="security_log.php?mark_read=<?php echo (int)$a['id']; ?>" class="btn btn-ghost" style="white-space:nowrap;">Marcar leída</a>
            </div>
            <?php endforeach; ?>
        </div>
        <?php endif; ?>
        <div class="table-shell">
            <table class="table">
                <thead><tr><th>Fecha</th><th>Usuario</th><th>IP</th><th>Evento</th><th>Detalle</th></tr></thead>
                <tbody>
                <?php foreach ($events as $e): ?>
                    <tr>
                        <td style="font-size:.75rem;"><?php echo htmlspecialchars((string)$e['fecha'], ENT_QUOTES, 'UTF-8'); ?></td>
                        <td style="font-weight:700;"><?php echo htmlspecialchars((string)$e['username'], ENT_QUOTES, 'UTF-8'); ?></td>
                        <td style="font-size:.75rem;"><?php echo htmlspecialchars((string)$e['ip'], ENT_QUOTES, 'UTF-8'); ?></td>
                        <td style="font-weight:700;"><?php echo htmlspecialchars((string)$e['evento'], ENT_QUOTES, 'UTF-8'); ?></td>
                        <td style="font-size:.75rem;color:var(--text-muted);"><?php echo htmlspecialchars((string)$e['detalle'], ENT_QUOTES, 'UTF-8'); ?></td>
                    </tr>
                <?php endforeach; ?>
                </tbody>
            </table>
        </div>
        <footer class="page-footer">
            <span>ALARCÓNSEGURIDAD © 2026 — Panel de seguridad</span>
        </footer>
    </div>
</body>
</html>
