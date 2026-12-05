<?php
require_once '../includes/auth.php';
require_once '../Conexion/db.php';
require_once '../includes/config.php';
security_headers();

if (($_SESSION['rol'] ?? '') !== 'admin') {
    http_response_code(403);
    exit('Acceso denegado');
}

$checks = [];
$ok = static function (string $name, bool $pass, string $detail): array {
    return ['name' => $name, 'pass' => $pass, 'detail' => $detail];
};

try {
    $pdo->query('SELECT 1');
    $checks[] = $ok('Conexión PostgreSQL', true, 'SELECT 1 correcto');
} catch (Throwable $e) {
    $checks[] = $ok('Conexión PostgreSQL', false, $e->getMessage());
}

$extensions = ['pdo_pgsql', 'zip', 'gd', 'openssl', 'mbstring'];
foreach ($extensions as $ext) {
    $checks[] = $ok('Extensión ' . $ext, extension_loaded($ext), extension_loaded($ext) ? 'Activa' : 'Desactivada');
}

$checks[] = $ok('Directorio temporal escribible', is_writable(sys_get_temp_dir()), sys_get_temp_dir());
$checks[] = $ok('exports/ escribible', is_writable(__DIR__ . '/../exports'), __DIR__ . '/../exports');

try {
    $users = (int)$pdo->query('SELECT COUNT(*) FROM usuarios')->fetchColumn();
    $admins = (int)$pdo->query("SELECT COUNT(*) FROM usuarios WHERE rol='admin'")->fetchColumn();
    $persons = (int)$pdo->query('SELECT COUNT(*) FROM asistencias')->fetchColumn();
    $checks[] = $ok('Usuarios registrados', $users > 0, $users . ' (' . $admins . ' admin)');
    $checks[] = $ok('Registros de asistencia', $persons > 0, $persons . ' personas');
} catch (Throwable $e) {
    $checks[] = $ok('Consultas de usuarios', false, $e->getMessage());
}

$checks[] = $ok('HTTPS', is_https(), is_https() ? 'Activo' : 'Inactivo (usar en producción)');

$allPass = true;
foreach ($checks as $c) {
    if (!$c['pass']) {
        $allPass = false;
    }
}

    if (isset($_GET['format']) && $_GET['format'] === 'json') {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['ok' => $allPass, 'checks' => $checks], JSON_UNESCAPED_UNICODE);
        exit;
    }
?>

<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Health Check | Alarcón</title>
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <link rel="stylesheet" href="../Estilos/style1.css">
    <style>
        .hc-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:10px; margin:16px 0; }
        .hc-row { padding:12px 14px; border-radius:var(--r-md); border:1px solid var(--border); background:rgba(255,255,255,.03); display:flex; justify-content:space-between; gap:10px; }
        .hc-ok { border-color:rgba(0,230,118,.35); }
        .hc-fail { border-color:rgba(255,82,82,.35); }
    </style>
</head>
<body>
    <div class="noise-overlay"></div>
    <div class="ambient-mesh"></div>
    <div class="shell shell-wide">
        <header class="topbar">
            <div class="topbar-brand">
                <div class="topbar-logo"></div>
                <div><h1 class="topbar-title">HEALTH CHECK</h1><span class="topbar-subtitle">Diagnóstico de salud del sistema</span></div>
            </div>
            <div class="topbar-actions"><a href="admin_usuarios.php" class="btn btn-brand">← ADMIN</a></div>
        </header>
        <div class="alert <?php echo $allPass ? 'alert-ok' : 'alert-err'; ?>" style="margin:16px 0;">
            <?php echo $allPass ? 'SISTEMA SALUDABLE' : 'SE DETECTARON PROBLEMAS'; ?>
        </div>
        <div class="hc-grid">
            <?php foreach ($checks as $c): ?>
                <div class="hc-row <?php echo $c['pass'] ? 'hc-ok' : 'hc-fail'; ?>">
                    <span><?php echo htmlspecialchars($c['name'], ENT_QUOTES, 'UTF-8'); ?></span>
                    <b style="color:<?php echo $c['pass'] ? 'var(--success)' : 'var(--danger)'; ?>;"><?php echo $c['pass'] ? 'OK' : 'FAIL'; ?></b>
                </div>
                <div style="font-size:.7rem; color:var(--text-muted); margin:-6px 0 10px 4px;"><?php echo htmlspecialchars($c['detail'], ENT_QUOTES, 'UTF-8'); ?></div>
            <?php endforeach; ?>
        </div>
        <footer class="page-footer"><span>ALARCÓNSEGURIDAD © 2026 — Health check</span></footer>
    </div>
</body>
</html>
