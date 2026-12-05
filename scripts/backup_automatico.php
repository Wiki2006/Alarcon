<?php
require 'C:/wamp64/www/Registro/Conexion/db.php';
require 'C:/wamp64/www/Registro/includes/config.php';

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("Solo CLI.\n");
}

$host = getenv('DB_HOST') ?: '127.0.0.1';
$port = getenv('DB_PORT') ?: '5432';
$name = getenv('DB_NAME') ?: 'alarcon_db';
$user = getenv('DB_USER') ?: 'postgres';
$pass = getenv('DB_PASS') ?: '';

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
    fwrite(STDERR, "pg_dump no encontrado.\n");
    exit(1);
}

$dir = __DIR__ . '/../backups';
if (!is_dir($dir)) {
    mkdir($dir, 0750, true);
}
if (!is_writable($dir)) {
    fwrite(STDERR, "Directorio backups no escribible: $dir\n");
    exit(1);
}

$file = $dir . '/alarcon_db_' . date('Y-m-d_His') . '.sql';
$fp = fopen($file, 'w');
if (!$fp) {
    fwrite(STDERR, "No se pudo crear archivo de respaldo.\n");
    exit(1);
}

if (function_exists('putenv')) {
    putenv('PGPASSWORD=' . $pass);
}
$cmd = escapeshellarg($pgDump)
    . ' -h ' . escapeshellarg($host)
    . ' -p ' . escapeshellarg((string)$port)
    . ' -U ' . escapeshellarg($user)
    . ' ' . escapeshellarg($name);

$descriptors = [
    0 => ['pipe', 'r'],
    1 => ['pipe', 'w'],
    2 => ['pipe', 'w'],
];
$proc = proc_open($cmd, $descriptors, $pipes);
if (!is_resource($proc)) {
    fclose($fp);
    fwrite(STDERR, "No se pudo iniciar pg_dump.\n");
    exit(1);
}
fclose($pipes[0]);
stream_copy_to_stream($pipes[1], $fp);
fclose($pipes[1]);
$err = stream_get_contents($pipes[2]);
fclose($pipes[2]);
fclose($fp);
$rc = proc_close($proc);

if ($rc !== 0) {
    @unlink($file);
    fwrite(STDERR, "Backup fallo: " . trim($err) . "\n");
    exit(1);
}

// Retencion: borrar respaldos de mas de 7 dias
foreach (glob($dir . '/alarcon_db_*.sql') ?: [] as $old) {
    if (is_file($old) && (time() - filemtime($old)) > (7 * 86400)) {
        @unlink($old);
    }
}

echo "[BACKUP] OK => $file\n";
exit(0);
