<?php
/**
 * MANTENIMIENTO AUTOMÁTICO — EJECUCIÓN POR LÍNEA DE COMANDOS
 * ------------------------------------------------------------
 * Uso:
 *   php scripts/mantenimiento.php            (solo si ya pasaron 5 días)
 *   php scripts/mantenimiento.php --force    (forzar ahora)
 *   php scripts/mantenimiento.php --estado   (consultar fechas)
 *
 * Pensado para el Programador de tareas de Windows. Ver:
 *   scripts/tarea_mantenimiento_5dias.bat
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("Este script solo puede ejecutarse desde la línea de comandos.\n");
}

require_once __DIR__ . '/../Conexion/db.php';
require_once __DIR__ . '/../includes/mantenimiento.php';

$argumentos = $argv ?? [];
$forzar = in_array('--force', $argumentos, true);
$soloEstado = in_array('--estado', $argumentos, true);

if ($soloEstado) {
    $estado = mantenimiento_estado($pdo);
    if ($estado === null) {
        echo "El mantenimiento automático todavía no está inicializado.\n";
        exit(0);
    }
    echo "Última ejecución : " . ($estado['ultima_ejecucion'] ?: 'nunca') . "\n";
    echo "Próxima ejecución: " . ($estado['proxima_ejecucion'] ?: 'pendiente') . "\n";
    echo "Duración         : " . (int)($estado['duracion_ms'] ?? 0) . " ms\n";
    echo "Resultado        : " . ($estado['ultimo_resultado'] ?: 'sin registros') . "\n";
    exit(0);
}

$resultado = mantenimiento_automatico($pdo, $forzar);

if (!empty($resultado['omitido'])) {
    echo "[MANTENIMIENTO] Omitido: " . ($resultado['motivo'] ?? 'sin cambios') . "\n";
    if (!empty($resultado['proxima'])) {
        echo "[MANTENIMIENTO] Próxima ejecución: " . $resultado['proxima'] . "\n";
    }
    exit(0);
}

if (empty($resultado['ok'])) {
    fwrite(STDERR, "[MANTENIMIENTO] Error: " . ($resultado['error'] ?? 'desconocido') . "\n");
    exit(1);
}

echo "[MANTENIMIENTO] Ejecutado en " . (int)($resultado['duracion_ms'] ?? 0) . " ms\n";
foreach (($resultado['tareas'] ?? []) as $tarea) {
    echo '  - ' . $tarea['tarea'] . ': ' . $tarea['detalle'] . "\n";
}
echo "[MANTENIMIENTO] Próxima ejecución: " . ($resultado['proxima'] ?? '') . "\n";
exit(0);
