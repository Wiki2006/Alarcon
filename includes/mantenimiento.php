<?php
/**
 * ALARCÓN SEGURIDAD — MANTENIMIENTO AUTOMÁTICO DE LA BASE DE DATOS
 * ============================================================
 * Ejecuta un movimiento/mantenimiento en la base de datos cada 5 días:
 *   - Depura intentos de login caducados (más de 5 días).
 *   - Actualiza estadísticas de las tablas (ANALYZE).
 *   - Compacta la tabla principal (VACUUM ANALYZE).
 *   - Registra la ejecución y programa la siguiente.
 *
 * El mantenimiento se puede disparar de dos formas:
 *   1. Automáticamente al entrar al panel (si ya vencieron los 5 días).
 *   2. Por línea de comandos / tarea programada:
 *      php scripts/mantenimiento.php [--force]
 */

if (!defined('MANTENIMIENTO_DIAS')) {
    define('MANTENIMIENTO_DIAS', 5);
}
if (!defined('MANTENIMIENTO_NOMBRE')) {
    define('MANTENIMIENTO_NOMBRE', 'auto_5dias');
}
if (!defined('MANTENIMIENTO_LOCK')) {
    // Clave fija para el lock de PostgreSQL (evita ejecuciones simultáneas).
    define('MANTENIMIENTO_LOCK', 917263541);
}

/**
 * Crea las tablas de control si todavía no existen.
 */
function mantenimiento_crear_tablas(PDO $pdo): void
{
    $pdo->exec("CREATE TABLE IF NOT EXISTS mantenimiento_sistema (
        id BIGSERIAL PRIMARY KEY,
        nombre VARCHAR(80) NOT NULL UNIQUE,
        ultima_ejecucion TIMESTAMP,
        proxima_ejecucion TIMESTAMP,
        ultimo_resultado TEXT DEFAULT '',
        duracion_ms INTEGER DEFAULT 0
    )");

    $pdo->exec("CREATE TABLE IF NOT EXISTS mantenimiento_log (
        id BIGSERIAL PRIMARY KEY,
        ejecutado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        tarea VARCHAR(150) NOT NULL,
        resultado TEXT DEFAULT '',
        duracion_ms INTEGER DEFAULT 0
    )");

    $pdo->exec("CREATE INDEX IF NOT EXISTS idx_mantenimiento_log_fecha
        ON mantenimiento_log (ejecutado_en DESC)");

    $stmt = $pdo->prepare("INSERT INTO mantenimiento_sistema (nombre)
        VALUES (?) ON CONFLICT (nombre) DO NOTHING");
    $stmt->execute([MANTENIMIENTO_NOMBRE]);
}

/**
 * Devuelve el estado del mantenimiento automático, o null si aún no existe.
 */
function mantenimiento_estado(PDO $pdo): ?array
{
    try {
        $stmt = $pdo->prepare("SELECT nombre, ultima_ejecucion, proxima_ejecucion,
                ultimo_resultado, duracion_ms
            FROM mantenimiento_sistema
            WHERE nombre = ?
            LIMIT 1");
        $stmt->execute([MANTENIMIENTO_NOMBRE]);
        $fila = $stmt->fetch();
        return $fila ?: null;
    } catch (Throwable $e) {
        return null;
    }
}

/**
 * Comprueba si una tabla existe en el esquema public.
 */
function mantenimiento_tabla_existe(PDO $pdo, string $tabla): bool
{
    try {
        $stmt = $pdo->prepare("SELECT to_regclass(?) IS NOT NULL");
        $stmt->execute(['public.' . $tabla]);
        return (bool)$stmt->fetchColumn();
    } catch (Throwable $e) {
        return false;
    }
}

/**
 * Ejecuta el mantenimiento completo (sin comprobar la fecha).
 * Devuelve un array con el resultado. Nunca lanza excepciones hacia afuera.
 */
function mantenimiento_ejecutar(PDO $pdo): array
{
    $inicio = microtime(true);
    $ahora = new DateTimeImmutable('now');
    $tareas = [];

    // Lock de sesión: si otra ejecución está en curso, no duplicamos trabajo.
    $tieneLock = false;
    try {
        $valorLock = $pdo->query("SELECT pg_try_advisory_lock(" . (int)MANTENIMIENTO_LOCK . ")")->fetchColumn();
        $tieneLock = in_array($valorLock, [true, 1, '1', 't', 'true'], true);
    } catch (Throwable $e) {
        // Si el lock no está disponible seguimos; el control de fecha evita duplicados.
        $tieneLock = true;
    }

    if (!$tieneLock) {
        return [
            'ok'       => false,
            'omitido'  => true,
            'motivo'   => 'Ya hay un mantenimiento en ejecución.',
        ];
    }

    try {
        // 1) Depurar intentos de acceso caducados.
        if (mantenimiento_tabla_existe($pdo, 'login_attempts')) {
            $corte = time() - (MANTENIMIENTO_DIAS * 86400);
            $stmt = $pdo->prepare("DELETE FROM login_attempts WHERE ultimo > 0 AND ultimo < ?");
            $stmt->execute([$corte]);
            $tareas[] = [
                'tarea'   => 'Depuración de intentos de acceso',
                'detalle' => $stmt->rowCount() . ' registro(s) eliminado(s)',
                'ok'      => true,
            ];
        }

        // 2) Actualizar estadísticas de las tablas principales.
        foreach (['asistencias', 'asistencia_log', 'usuarios', 'login_attempts'] as $tabla) {
            if (!mantenimiento_tabla_existe($pdo, $tabla)) {
                continue;
            }
            try {
                $pdo->exec('ANALYZE ' . $tabla);
                $tareas[] = [
                    'tarea'   => 'Actualización de estadísticas',
                    'detalle' => 'Tabla ' . $tabla . ' analizada',
                    'ok'      => true,
                ];
            } catch (Throwable $e) {
                $tareas[] = [
                    'tarea'   => 'Actualización de estadísticas',
                    'detalle' => 'No se pudo analizar ' . $tabla . ': ' . $e->getMessage(),
                    'ok'      => false,
                ];
            }
        }

        // 3) Compactar la tabla principal (VACUUM no puede ir dentro de una transacción).
        if (mantenimiento_tabla_existe($pdo, 'asistencias')) {
            try {
                $pdo->exec('VACUUM (ANALYZE) asistencias');
                $tareas[] = [
                    'tarea'   => 'Compactación de la base de datos',
                    'detalle' => 'Tabla asistencias optimizada (VACUUM ANALYZE)',
                    'ok'      => true,
                ];
            } catch (Throwable $e) {
                $tareas[] = [
                    'tarea'   => 'Compactación de la base de datos',
                    'detalle' => 'No se pudo compactar: ' . $e->getMessage(),
                    'ok'      => false,
                ];
            }
        }

        // 4) Registrar el movimiento y programar la próxima ejecución.
        $duracion = (int)round((microtime(true) - $inicio) * 1000);
        $proxima = $ahora->modify('+' . MANTENIMIENTO_DIAS . ' days');

        $resumen = implode(' | ', array_map(
            static fn(array $t): string => $t['tarea'] . ': ' . $t['detalle'],
            $tareas
        ));
        if ($resumen === '') {
            $resumen = 'Mantenimiento ejecutado sin tareas pendientes.';
        }

        $stmt = $pdo->prepare("UPDATE mantenimiento_sistema
            SET ultima_ejecucion = ?,
                proxima_ejecucion = ?,
                ultimo_resultado = ?,
                duracion_ms = ?
            WHERE nombre = ?");
        $resumenDb = function_exists('mb_substr')
            ? mb_substr($resumen, 0, 2000)
            : substr($resumen, 0, 2000);
        $stmt->execute([
            $ahora->format('Y-m-d H:i:s'),
            $proxima->format('Y-m-d H:i:s'),
            $resumenDb,
            $duracion,
            MANTENIMIENTO_NOMBRE,
        ]);

        $stmt = $pdo->prepare("INSERT INTO mantenimiento_log (ejecutado_en, tarea, resultado, duracion_ms)
            VALUES (?, ?, ?, ?)");
        $stmt->execute([
            $ahora->format('Y-m-d H:i:s'),
            'Mantenimiento automático de ' . MANTENIMIENTO_DIAS . ' días',
            $resumenDb,
            $duracion,
        ]);

        // Conservar solo los últimos 50 registros de historial.
        try {
            $pdo->exec("DELETE FROM mantenimiento_log
                WHERE id NOT IN (
                    SELECT id FROM mantenimiento_log ORDER BY id DESC LIMIT 50
                )");
        } catch (Throwable $e) {
            // La poda del historial no es crítica.
        }

        return [
            'ok'          => true,
            'omitido'     => false,
            'duracion_ms' => $duracion,
            'proxima'     => $proxima->format('Y-m-d H:i:s'),
            'tareas'      => $tareas,
        ];
    } catch (Throwable $e) {
        error_log('[MANTENIMIENTO] ' . $e->getMessage());
        return [
            'ok'    => false,
            'omitido' => false,
            'error' => $e->getMessage(),
        ];
    } finally {
        try {
            $pdo->query("SELECT pg_advisory_unlock(" . (int)MANTENIMIENTO_LOCK . ")");
        } catch (Throwable $e) {
            // Sin acción: la conexión se cierra al finalizar la petición.
        }
    }
}

/**
 * Punto de entrada automático. Solo ejecuta si ya pasaron los 5 días.
 *
 * @param bool $forzar Ignora la fecha y ejecuta de inmediato.
 */
function mantenimiento_automatico(PDO $pdo, bool $forzar = false): array
{
    static $evaluado = false;

    if ($evaluado && !$forzar) {
        return ['ok' => true, 'omitido' => true, 'motivo' => 'Comprobado en esta petición.'];
    }
    $evaluado = true;

    try {
        $estado = mantenimiento_estado($pdo);

        if ($estado === null) {
            mantenimiento_crear_tablas($pdo);
            $estado = mantenimiento_estado($pdo);
        }

        if (!$forzar && !empty($estado['proxima_ejecucion'])) {
            $proxima = strtotime((string)$estado['proxima_ejecucion']);
            if ($proxima !== false && $proxima > time()) {
                return [
                    'ok'      => true,
                    'omitido' => true,
                    'motivo'  => 'Todavía no corresponde.',
                    'proxima' => $estado['proxima_ejecucion'],
                ];
            }
        }

        return mantenimiento_ejecutar($pdo);
    } catch (Throwable $e) {
        error_log('[MANTENIMIENTO] ' . $e->getMessage());
        return [
            'ok'    => false,
            'error' => $e->getMessage(),
        ];
    }
}
