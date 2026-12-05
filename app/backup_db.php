<?php
/**
 * RESPALDO DE BASE DE DATOS (solo admin) — ALARCÓN SEGURIDAD
 */
require_once '../includes/auth.php';
require_once '../Conexion/db.php';
require_once '../includes/config.php';
security_headers();

if (($_SESSION['rol'] ?? '') !== 'admin') {
    http_response_code(403);
    exit('Acceso denegado');
}

$cfgHost = getenv('DB_HOST') ?: '127.0.0.1';
$cfgPort = getenv('DB_PORT') ?: '5432';
$cfgName = getenv('DB_NAME') ?: 'alarcon_db';
$cfgUser = getenv('DB_USER') ?: 'postgres';
$cfgPass = getenv('DB_PASS');
if ($cfgPass === false || $cfgPass === null) {
    $cfgPass = '';
}

// Localizar pg_dump
$pgDump = null;
$matches = glob('C:/Program Files/PostgreSQL/*/bin/pg_dump.exe');
if ($matches) {
    $pgDump = $matches[0];
} else {
    $where = @shell_exec('where pg_dump 2>NUL');
    if (is_string($where)) {
        foreach (preg_split('/\r?\n/', trim($where)) as $line) {
            if (is_file($line)) { $pgDump = $line; break; }
        }
    }
}
if (!$pgDump) {
    http_response_code(500);
    exit('pg_dump no encontrado en el servidor.');
}

$filename = 'alarcon_db_' . date('Y-m-d_His') . '.sql';

header('Content-Type: application/sql; charset=utf-8');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Cache-Control: no-store, no-cache');

if (function_exists('putenv')) {
    putenv('PGPASSWORD=' . $cfgPass);
}
$_ENV['PGPASSWORD'] = $cfgPass;

$cmd = escapeshellarg($pgDump)
    . ' -h ' . escapeshellarg($cfgHost)
    . ' -p ' . escapeshellarg((string)$cfgPort)
    . ' -U ' . escapeshellarg($cfgUser)
    . ' ' . escapeshellarg($cfgName);

$descriptors = [
    0 => ['pipe', 'r'],
    1 => ['pipe', 'w'],
    2 => ['pipe', 'w'],
];
$proc = proc_open($cmd, $descriptors, $pipes, null, null);
if (!is_resource($proc)) {
    http_response_code(500);
    exit('No se pudo iniciar pg_dump.');
}
fclose($pipes[0]);
fpassthru($pipes[1]);
fclose($pipes[1]);
$err = stream_get_contents($pipes[2]);
fclose($pipes[2]);
proc_close($proc);

if (trim($err) !== '') {
    error_log('[BACKUP] ' . $err);
}
exit;
