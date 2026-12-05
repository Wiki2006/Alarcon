<?php
/**
 * PROCESAR MAPEO — ALARCÓN SEGURIDAD
 * Recibe los datos mapeados desde mapear_columnas.php y ejecuta la importación real.
 */

require_once '../includes/security.php';
secure_session_start();
require_once '../Conexion/db.php';
require_once '../includes/importador.php';
require_once '../includes/config.php';

if (isset($_SESSION['analista'])) {
    enforce_session_timeout(SESSION_TIMEOUT_MIN);
}

if (($_SESSION['rol'] ?? '') !== 'admin') {
    header("Location: ../app/control.php");
    exit;
}

$hojasMapeadas = $_SESSION['import_hojas_mapeadas'] ?? null;
$formato = $_SESSION['import_formato'] ?? 'xlsx';

if (!$hojasMapeadas) {
    $_SESSION['mensaje_importacion'] = "❌ No hay datos mapeados para importar.";
    header("Location: ../app/admin_usuarios.php?import=error");
    exit;
}

$usuario = $_SESSION['analista'] ?? '';

// Convertir hojas mapeadas al formato que espera imp_procesar_importacion
// Pero necesitamos pasarle el mapeo personalizado. Como imp_procesar_importacion
// usa detección automática, vamos a sobrescribir el mapa detectado con el del usuario.

// Para esto, vamos a procesar manualmente cada fila usando el mapeo del usuario.
$siguienteId = (int)$pdo->query("SELECT COALESCE(MAX(id), 0) + 1 FROM asistencias")->fetchColumn();

$buscarPorCedula = $pdo->prepare("SELECT id FROM asistencias WHERE BTRIM(cedula) = ? AND tipo = ? LIMIT 1");
$buscarPorNombre = $pdo->prepare("SELECT id FROM asistencias WHERE LOWER(BTRIM(nombre)) = LOWER(BTRIM(?)) AND tipo = ? LIMIT 1");
$stmtIns = $pdo->prepare(
    "INSERT INTO asistencias (id, nombre, cedula, estado, mesa, empresa, observacion, condicion, extra, tipo, analista)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
);
$stmtUpdConEstado = $pdo->prepare(
    "UPDATE asistencias SET nombre = ?, cedula = ?, estado = ?, mesa = ?, empresa = ?, observacion = ?, condicion = ?, extra = ?, tipo = ?, analista = ? WHERE id = ?"
);
$stmtUpdSinEstado = $pdo->prepare(
    "UPDATE asistencias SET nombre = ?, cedula = ?, mesa = ?, empresa = ?, observacion = ?, condicion = ?, extra = ?, tipo = ?, analista = ? WHERE id = ?"
);

$totales = [
    'hojas' => count($hojasMapeadas), 'filas' => 0, 'nuevos' => 0, 'actualizados' => 0,
    'omitidos' => 0, 'errores' => 0, 'con_mesa' => 0, 'con_observacion' => 0, 'con_condicion' => 0,
];
$resumenHojas = [];

$transaccionPropia = !$pdo->inTransaction();
if ($transaccionPropia) {
    $pdo->beginTransaction();
}

try {
    foreach ($hojasMapeadas as $hoja) {
    $nombreHoja = trim($hoja['nombre']) === '' ? 'SIN NOMBRE' : $hoja['nombre'];
    $mapeoUsuario = $hoja['mapeo'] ?? [];
    $filas = $hoja['filas'];
    
    $resumen = [
        'hoja' => $nombreHoja,
        'filas' => 0, 'nuevos' => 0, 'actualizados' => 0, 'omitidos' => 0, 'errores' => 0,
        'con_mesa' => 0, 'con_observacion' => 0, 'con_condicion' => 0,
        'columnas' => [],
    ];

    $nFilas = count($filas);
    
    // La primera fila es la cabecera, saltarla
    for ($i = 1; $i < $nFilas; $i++) {
        $fila = $filas[$i];
        
        $val = function (string $campo) use ($mapeoUsuario, $fila) {
            // El mapeo usuario es colIdx => campo, así que resolvemos por campo.
            foreach ($mapeoUsuario as $colIdx => $campoMapeado) {
                if ($campoMapeado === $campo) {
                    return $fila[(int)$colIdx] ?? '';
                }
            }
            return '';
        };

        $nombre = trim((string)$val('nombre'));
        $cedula = trim((string)$val('cedula'));
        $mesa = trim((string)$val('mesa'));
        $empresa = trim((string)$val('empresa'));
        $obs = trim((string)$val('observacion'));
        $condicion = trim((string)$val('condicion'));
        $estado = $val('estado') !== '' ? (strtoupper(trim((string)$val('estado'))) === 'SI' ? 'SI' : '') : '';
        $tipo = $val('tipo') !== '' ? trim((string)$val('tipo')) : $nombreHoja;

        // Recopilar columnas mapeadas como 'extra' o cualquier otra columna del listado no mapeada
        $extraParts = [];
        $cabecera = $filas[0] ?? [];
        foreach ($cabecera as $colIdx => $colNombre) {
            $campoMapeado = $mapeoUsuario[$colIdx] ?? '';
            if ($campoMapeado === 'extra' || ($campoMapeado === '' && !empty($colNombre))) {
                $valExtra = trim((string)($fila[(int)$colIdx] ?? ''));
                if ($valExtra !== '') {
                    $tituloCol = trim((string)$colNombre) ?: "Columna " . ($colIdx + 1);
                    $extraParts[] = "$tituloCol: $valExtra";
                }
            }
        }
        $extra = implode(' · ', $extraParts);

        // Fila vacía
        if ($nombre === '' && $cedula === '') {
            if ($mesa === '' && $obs === '' && $condicion === '' && $empresa === '' && $extra === '') {
                continue;
            }
            $resumen['omitidos']++;
            $totales['omitidos']++;
            continue;
        }
        $resumen['filas']++;
        $totales['filas']++;

        try {
            $idExiste = null;
            if ($cedula !== '') {
                $buscarPorCedula->execute([$cedula, $tipo]);
                $idExiste = $buscarPorCedula->fetchColumn();
            }
            if ($idExiste === null || $idExiste === false) {
                if ($nombre !== '') {
                    $buscarPorNombre->execute([$nombre, $tipo]);
                    $idExiste = $buscarPorNombre->fetchColumn();
                }
            }

            if ($idExiste === null || $idExiste === false) {
                $id = $siguienteId;
                $siguienteId++;
                $stmtIns->execute([$id, $nombre, $cedula, $estado, $mesa, $empresa, $obs, $condicion, $extra, $tipo, $usuario]);
                $resumen['nuevos']++;
                $totales['nuevos']++;
            } else {
                $id = (int)$idExiste;
                if ($estado !== '') {
                    $stmtUpdConEstado->execute([$nombre, $cedula, $estado, $mesa, $empresa, $obs, $condicion, $extra, $tipo, $usuario, $id]);
                } else {
                    $stmtUpdSinEstado->execute([$nombre, $cedula, $mesa, $empresa, $obs, $condicion, $extra, $tipo, $usuario, $id]);
                }
                $resumen['actualizados']++;
                $totales['actualizados']++;
            }

            if ($mesa !== '') { $totales['con_mesa']++; $resumen['con_mesa']++; }
            if ($obs !== '') { $totales['con_observacion']++; $resumen['con_observacion']++; }
            if ($condicion !== '') { $totales['con_condicion']++; $resumen['con_condicion']++; }
        } catch (Exception $e) {
            $resumen['errores']++;
            $totales['errores']++;
            error_log("Importación mapeada hoja [$nombreHoja] fila " . ($i + 1) . ": " . $e->getMessage());
        }
    }

    $resumenHojas[] = $resumen;
}

if ($transaccionPropia && $pdo->inTransaction()) {
    $pdo->commit();
}
} catch (Exception $e) {
    if ($transaccionPropia && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    $_SESSION['mensaje_importacion'] = "❌ Error durante la importación: " . $e->getMessage();
    header("Location: ../app/admin_usuarios.php?import=error");
    exit;
}

// Limpiar datos temporales
unset($_SESSION['import_datos_temp']);
unset($_SESSION['import_hojas_mapeadas']);
unset($_SESSION['import_formato']);

$_SESSION['informe_importacion'] = [
    'totales' => $totales,
    'hojas' => $resumenHojas,
];

$t = $totales;
$_SESSION['mensaje_importacion'] = "✅ Importación completada: {$t['nuevos']} nuevos, {$t['actualizados']} actualizados, {$t['errores']} errores en {$t['hojas']} hoja(s).";

header("Location: ../app/admin_usuarios.php?import=ok");
exit;
