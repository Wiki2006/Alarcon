<?php
/**
 * ENDPOINTS - ALARCÓN SEGURIDAD
 */

if (session_status() === PHP_SESSION_NONE) {
    require_once __DIR__ . '/security.php';
    secure_session_start();
}
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/../Conexion/db.php';

// ============================================
// STREAM DE AUDITORÍA EN TIEMPO REAL (JSON)
// ============================================
if (isset($_GET['audit_stream'])) {
    header('Content-Type: application/json; charset=utf-8');
    if (!isset($_SESSION['analista'])) {
        echo json_encode([]);
        exit;
    }
    session_write_close();
    try {
        $stmt = $pdo->query("
            SELECT l.id_log, l.id_persona, l.estado_anterior, l.estado_nuevo, l.analista, l.fecha_cambio, a.nombre, a.mesa, a.tipo
            FROM asistencia_log l
            LEFT JOIN asistencias a ON l.id_persona = a.id
            ORDER BY l.id_log DESC
            LIMIT 20
        ");
        echo json_encode($stmt->fetchAll());
    } catch (Exception $e) {
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}

// ============================================
// SYNC EN TIEMPO REAL (POLLING MULTI-PC INCREMENTAL)
// ============================================
// El cliente manda "since" (instante en segundos del servidor que ya conoce).
// El servidor devuelve SOLO las filas modificadas desde ese instante.
// Respuesta mínima cuando no hay cambios (evita saturar con 9000+ filas).
if (isset($_GET['sync'])) {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');

    if (!isset($_SESSION['analista'])) {
        echo json_encode(['error' => 'No hay sesión']);
        exit;
    }
    // Liberar el bloqueo de sesión: permite peticiones concurrentes
    // (varios navegadores/pestañas sincronizando a la vez sin esperarse)
    session_write_close();

    $since = isset($_GET['since']) ? max(0, (int)$_GET['since']) : 0;

    try {
        $resp = ['t' => time()];
        if ($since > 0) {
            // Margen de 3s para no perder cambios hechos en el mismo segundo
            $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
            $timeSql = ($driver === 'pgsql')
                ? "fecha_actualizacion >= to_timestamp(? - 3)"
                : "fecha_actualizacion >= FROM_UNIXTIME(? - 3)";
            // Incluimos el último movimiento del log para saber QUIÉN marcó
            // cada cambio y poder avisarlo en las demás PCs en tiempo real.
            $stmt = $pdo->prepare(
                "SELECT a.id, a.estado,
                        (SELECT l.analista FROM asistencia_log l WHERE l.id_persona = a.id ORDER BY l.id_log DESC LIMIT 1) AS ultimo_analista,
                        (SELECT l.estado_nuevo FROM asistencia_log l WHERE l.id_persona = a.id ORDER BY l.id_log DESC LIMIT 1) AS ultimo_estado,
                        (SELECT l.fecha_cambio FROM asistencia_log l WHERE l.id_persona = a.id ORDER BY l.id_log DESC LIMIT 1) AS ultimo_cambio
                 FROM asistencias a WHERE $timeSql"
            );
            $stmt->execute([$since]);
            $rows = $stmt->fetchAll();
        } else {
            $rows = $pdo->query("SELECT id, estado FROM asistencias")->fetchAll();
        }
        if ($rows) {
            $states = [];
            $meta = [];
            foreach ($rows as $r) {
                $rid = (int)$r['id'];
                $states[$rid] = $r['estado'];
                if (isset($r['ultimo_analista'])) {
                    $meta[$rid] = [
                        'analista' => $r['ultimo_analista'] ?? '',
                        'estado' => $r['ultimo_estado'] ?? $r['estado'],
                        'fecha' => $r['ultimo_cambio'] ?? ''
                    ];
                }
            }
            $resp['data'] = $states;
            if ($since > 0 && $meta) {
                $resp['meta'] = $meta;
            }
        }
        echo json_encode($resp);
    } catch (Exception $e) {
        error_log("Sync error: " . $e->getMessage());
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}

// ============================================
// EXPORTAR CSV
// ============================================
if (isset($_GET['export']) && ($_SESSION['rol'] ?? '') === 'admin') {
    $tipo = $_GET['export'];

    // Exportación completa: presentes + no presentes divididos en secciones
    if ($tipo === 'completo') {
        $filename = "Registro_Alarcon_" . date('d-m') . ".csv";

        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename=' . $filename);

        $output = fopen('php://output', 'w');
        fprintf($output, chr(0xEF) . chr(0xBB) . chr(0xBF));

        $seccion = function ($estado, $etiqueta) use ($pdo, $output) {
            $stmt = $pdo->prepare("SELECT id, nombre, cedula, estado, analista, tipo FROM asistencias WHERE estado = ? ORDER BY nombre");
            $stmt->execute([$estado]);
            $rows = $stmt->fetchAll();
            fputcsv($output, ['=== ' . $etiqueta . ' (' . count($rows) . ') ==='], ';');
            if ($rows) {
                fputcsv($output, ['ID', 'Nombre', 'Cedula', 'Estado', 'Analista', 'Tipo'], ';');
                foreach ($rows as $row) {
                    fputcsv($output, $row, ';');
                }
            }
        };

        $seccion('SI', 'PRESENTES');
        $seccion('', 'NO PRESENTES');
        fclose($output);
        exit;
    }

    $filename = ($tipo === 'presentes') ? "Presentes_Alarcon_" . date('d-m') . ".csv" : "Faltantes_Alarcon_" . date('d-m') . ".csv";

    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename=' . $filename);

    $output = fopen('php://output', 'w');
    fprintf($output, chr(0xEF) . chr(0xBB) . chr(0xBF));

    $stmt = $pdo->prepare("SELECT id, nombre, cedula, estado, analista, tipo FROM asistencias WHERE estado = ? ORDER BY nombre");
    $stmt->execute([$tipo === 'presentes' ? 'SI' : '']);

    fputcsv($output, ['ID', 'Nombre', 'Cedula', 'Estado', 'Analista', 'Tipo'], ';');

    while ($row = $stmt->fetch()) {
        fputcsv($output, $row, ';');
    }

    fclose($output);
    exit;
}

// ============================================
// IMPORTAR EXCEL (.xlsx multi-hoja) / CSV
// ============================================
if (isset($_POST['importar_csv']) && ($_SESSION['rol'] ?? '') === 'admin') {
    require_once __DIR__ . '/importador.php';

    if (!csrf_verify()) {
        $_SESSION['mensaje_importacion'] = "❌ Token de seguridad inválido. Recarga la página.";
        header("Location: ../app/admin_usuarios.php?import=error");
        exit;
    }

    if (isset($_FILES['csv_file']) && $_FILES['csv_file']['error'] == 0) {
        $archivo_temporal = $_FILES['csv_file']['tmp_name'];
        $nombre_archivo  = $_FILES['csv_file']['name'];

        if (!imp_validar_extension($nombre_archivo)) {
            $_SESSION['mensaje_importacion'] = "❌ Formato no soportado. Sube un archivo .xlsx (varias hojas) o .csv";
            header("Location: ../app/admin_usuarios.php?import=error");
            exit;
        }

        try {
            $datos = imp_leer_archivo($archivo_temporal);
            
            // Guardar datos temporalmente en sesión para el mapeo
            $_SESSION['import_datos_temp'] = [
                'hojas' => $datos['hojas'],
                'formato' => $datos['formato'] ?? 'xlsx',
                'nombreArchivo' => $nombre_archivo,
            ];
            
            // Redirigir a la página de mapeo de columnas
            header("Location: ../app/mapear_columnas.php");
            exit;
        } catch (Exception $e) {
            $_SESSION['mensaje_importacion'] = "❌ " . $e->getMessage();
            header("Location: ../app/admin_usuarios.php?import=error");
            exit;
        }
    } else {
        $_SESSION['mensaje_importacion'] = "❌ No se recibió ningún archivo.";
        header("Location: ../app/admin_usuarios.php?import=error");
        exit;
    }
}

// ============================================
// GUARDAR ASISTENCIA (AJAX)
// ============================================
if (isset($_POST['ajax_id'])) {
    header('Content-Type: text/plain');

    if (!isset($_SESSION['analista'])) {
        echo "ERROR: No hay sesión";
        exit;
    }

    // Token CSRF obligatorio en toda petición AJAX
    if (!csrf_verify()) {
        echo "ERROR: Token de sesión inválido";
        exit;
    }

    // Rol de solo lectura no puede modificar
    if (($_SESSION['rol'] ?? '') === 'stack') {
        echo "ERROR: Rol sin permisos";
        exit;
    }
    $now = time();
    $marks = $_SESSION['mark_times'] ?? [];
    $marks = array_values(array_filter($marks, static function($t) use ($now){ return $t > ($now - 60); }));
    if (count($marks) >= 60) {
        $_SESSION['mark_times'] = $marks;
        session_write_close();
        log_security_event($pdo, (string)($_SESSION['analista'] ?? ''), (string)($_SERVER['REMOTE_ADDR'] ?? ''), 'Marcado masivo bloqueado', 'Superado limite de 60 marcados/min');
        echo 'ERROR: Demasiadas acciones. Espere un momento.';
        exit;
    }
    $marks[] = $now;
    $_SESSION['mark_times'] = $marks;
    session_write_close();

    $id = (int)$_POST['ajax_id'];
    $acc = (string)($_POST['accion'] ?? '');
    $user = $_SESSION['analista'];

    // Validar token anti-falsificación del QR
    // (HMAC-SHA256 con soporte retrocompatible para QRs impresos antiguos MD5)
    $token = (string)($_POST['token'] ?? '');
    $hash_full = hash_hmac('sha256', (string)$id, $SECRET_KEY);
    $hash_short = substr($hash_full, 0, 24);
    $token_nuevo_full = $hash_full;
    $token_nuevo_short = $hash_short;
    $token_viejo = md5($id . $SECRET_KEY);
    if (!hash_equals($token_nuevo_full, $token)
        && !hash_equals($token_nuevo_short, $token)
        && !hash_equals($token_viejo, $token)) {
        echo "ERROR: Token inválido";
        exit;
    }

    if (!in_array($acc, ['entrar', 'quitar'], true)) {
        echo "ERROR: Acción inválida";
        exit;
    }

    try {
        $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $callSql = ($driver === 'pgsql')
            ? "SELECT sp_actualizar_asistencia(?, ?, ?, ?, ?)"
            : "CALL sp_actualizar_asistencia(?, ?, ?, ?, ?)";
        $stmt = $pdo->prepare($callSql);
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    $ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
        $stmt->execute([$id, $acc, $user, $ip, $ua]);
        echo "OK";
    } catch (Exception $e) {
        error_log("Error: " . $e->getMessage());
        echo "ERROR: " . $e->getMessage();
    }
    exit;
}
?>
