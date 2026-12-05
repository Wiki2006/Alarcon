<?php
/**
 * MAPEO DE COLUMNAS — ALARCÓN SEGURIDAD
 * Permite confirmar o cambiar qué columna de tu Excel/CSV corresponde a cada campo.
 * Se usa después de subir el archivo, antes de importar realmente.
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

// Recibir datos temporales de la sesión (guardados por el endpoint de subida)
$datosTemporales = $_SESSION['import_datos_temp'] ?? null;
if (!$datosTemporales) {
    $_SESSION['mensaje_importacion'] = "❌ No hay datos de importación pendientes. Sube un archivo primero.";
    header("Location: ../app/admin_usuarios.php?import=error");
    exit;
}

$hojas = $datosTemporales['hojas'];
$formato = $datosTemporales['formato'];
$nombreArchivo = $datosTemporales['nombreArchivo'] ?? 'archivo';

// Si el usuario confirmó el mapeo, procesar la importación real
if (isset($_POST['confirmar_mapeo'])) {
    if (!csrf_verify()) {
        $_SESSION['mensaje_importacion'] = "❌ Token de seguridad inválido. Recarga la página.";
        header("Location: ../app/admin_usuarios.php?import=error");
        exit;
    }

    // Reconstruir hojas con el mapeo confirmado por el usuario
    $hojasMapeadas = [];
    foreach ($hojas as $hIdx => $hoja) {
        $mapeoUsuario = $_POST['mapeo'][$hIdx] ?? [];
        $hojasMapeadas[] = [
            'nombre' => $hoja['nombre'],
            'filas' => $hoja['filas'],
            'mapeo' => $mapeoUsuario,
        ];
    }

    // Guardar en sesión para el paso final de importación
    $_SESSION['import_hojas_mapeadas'] = $hojasMapeadas;
    $_SESSION['import_formato'] = $formato;

    // Procesar importación directamente
    require_once '../includes/endpoints.php';
    // Simular el POST de importación con los datos mapeados
    $_POST['importar_csv'] = '1';
    $_POST['csv_file'] = ['tmp_name' => '', 'name' => $nombreArchivo, 'error' => UPLOAD_ERR_OK];
    // Ya no usamos el archivo, usamos los datos mapeados en sesión
    // Redirigir a un endpoint interno que procese los datos mapeados
    header("Location: ../app/procesar_mapeo.php");
    exit;
}

// Preparar datos para la vista: columnas detectadas por hoja
$columnasPorHoja = [];
foreach ($hojas as $hIdx => $hoja) {
    $filas = $hoja['filas'];
    $cabecera = $filas[0] ?? [];
    $mapaDetectado = imp_detectar_campos($cabecera, $formato);

    $columnasDetectadas = [];
    foreach ($cabecera as $idx => $valor) {
        $campoDetectado = array_search($idx, $mapaDetectado, true);
                    if ($campoDetectado === false) $campoDetectado = '';
        $columnasDetectadas[] = [
            'indice' => $idx,
            'nombre' => $valor !== '' ? $valor : "(columna " . ($idx + 1) . ")",
            'mapeado_a' => $campoDetectado,
        ];
    }

    $columnasPorHoja[] = [
        'hoja_idx' => $hIdx,
        'nombre_hoja' => $hoja['nombre'] ?? 'Hoja ' . ($hIdx + 1),
        'total_filas' => count($filas),
        'columnas' => $columnasDetectadas,
    ];
}

$camposDisponibles = [
    '' => '— Detectar automáticamente como dato adicional —',
    'nombre' => 'Nombre y Apellido',
    'cedula' => 'Cédula / Identificación',
    'empresa' => '🏢 Empresa / Compañía / Organización',
    'mesa' => 'Mesa',
    'condicion' => 'Condición / Rol / Categoría',
    'observacion' => 'Observación / Nota',
    'extra' => '📋 Dato Adicional (Cargo, Teléfono, Placa...)',
    'estado' => 'Estado (Ingresado/Presente)',
    'tipo' => 'Tipo / Parte',
    'analista' => 'Analista / Usuario',
    'id' => 'Número / ID',
];
?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Mapear Columnas | Alarcón Seguridad</title>
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <link rel="stylesheet" href="../Estilos/panel.css?v=18">
    <style>
        .mapeo-container { max-width: 900px; margin: 40px auto; padding: 0 20px; }
        .mapeo-card {
            background: var(--bg-card);
            border: 1px solid var(--border);
            border-radius: var(--r-lg);
            padding: 30px;
            margin-bottom: 30px;
            backdrop-filter: blur(12px);
        }
        .hoja-titulo {
            font-family: var(--font-display);
            font-size: 1.3rem;
            color: var(--brand-3);
            margin-bottom: 20px;
            border-bottom: 2px solid var(--brand);
            padding-bottom: 10px;
        }
        .tabla-mapeo { width: 100%; border-collapse: collapse; margin-top: 15px; }
        .tabla-mapeo th {
            text-align: left; padding: 12px;
            color: var(--text-muted);
            font-size: 0.7rem; text-transform: uppercase;
            border-bottom: 1px solid var(--border);
            letter-spacing: 0.12em;
        }
        .tabla-mapeo td { padding: 12px; border-bottom: 1px solid rgba(255,255,255,0.03); font-size: 0.9rem; }
        .col-nombre {
            font-weight: 800;
            color: var(--text-main);
            background: rgba(255,255,255,0.03);
            padding: 10px 14px;
            border-radius: var(--r-md);
            border: 1px solid var(--border);
        }
        select.mapeo-select {
            width: 100%;
            padding: 10px 14px;
            border-radius: var(--r-md);
            border: 1px solid var(--border);
            background: rgba(255,255,255,0.03);
            color: var(--text-main);
            font-size: 0.9rem;
        }
        select.mapeo-select:focus {
            outline: none;
            border-color: var(--brand-3);
            box-shadow: 0 0 0 3px rgba(231,126,1,0.15);
        }
        .btn-confirmar {
            background: linear-gradient(135deg, var(--brand-3), var(--brand));
            color: #0a0a0a;
            border: none;
            padding: 16px 32px;
            border-radius: var(--r-md);
            font-weight: 800;
            font-family: var(--font-display);
            font-size: 1rem;
            cursor: pointer;
            text-transform: uppercase;
            letter-spacing: 0.1em;
            transition: all 0.3s;
            box-shadow: 0 8px 24px var(--brand-glow);
        }
        .btn-confirmar:hover {
            transform: translateY(-2px);
            filter: brightness(1.1);
        }
        .btn-volver {
            background: rgba(255,255,255,0.05);
            color: var(--text-main);
            border: 1px solid var(--border);
            padding: 14px 24px;
            border-radius: var(--r-md);
            text-decoration: none;
            display: inline-block;
            margin-right: 12px;
            font-weight: 700;
        }
        .info-box {
            background: rgba(231,126,1,0.08);
            border: 1px solid rgba(231,126,1,0.24);
            border-radius: var(--r-md);
            padding: 16px;
            margin-bottom: 24px;
            font-size: 0.85rem;
            color: var(--text-main);
        }
        .info-box b { color: var(--brand-3); }
    </style>
</head>
<body>
    <div class="container">
        <?php include '../includes/ui/header.php'; ?>

        <div class="mapeo-container">
            <div class="mapeo-card">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px;">
                    <h2 style="font-family: var(--font-display); color: var(--brand-3); margin:0;">🗂️ Mapear Columnas</h2>
                    <a href="../app/admin_usuarios.php" class="btn-volver">← Volver</a>
                </div>

                <div class="info-box">
                    <b>Archivo:</b> <?php echo htmlspecialchars($nombreArchivo); ?> &nbsp;|&nbsp;
                    <b>Formato:</b> <?php echo strtoupper($formato); ?> &nbsp;|&nbsp;
                    <b>Hojas detectadas:</b> <?php echo count($hojas); ?>
                </div>

                <p style="color: var(--text-muted); font-size: 0.85rem; margin-bottom: 24px;">
                    Revisa que cada columna de tu archivo esté asignada al campo correcto.
                    Las columnas que no necesites, déjalas como "<b>Sin asignar</b>".
                </p>

                <form method="POST" onsubmit="return confirmarMapeo()">
                    <?php echo csrf_field(); ?>
                    <input type="hidden" name="confirmar_mapeo" value="1">

                    <?php foreach ($columnasPorHoja as $hojaData): ?>
                    <div style="margin-bottom: 32px;">
                        <div class="hoja-titulo">
                            📋 Hoja: <?php echo htmlspecialchars($hojaData['nombre_hoja']); ?>
                            <span style="font-size:0.75rem; color:var(--text-muted); font-weight:400; margin-left:10px;">
                                (<?php echo $hojaData['total_filas']; ?> filas)
                            </span>
                        </div>
                        <table class="tabla-mapeo">
                            <thead>
                                <tr>
                                    <th style="width:30%;">Columna en tu archivo</th>
                                    <th style="width:70%;">Asignar a campo del sistema</th>
                                </tr>
                            </thead>
                            <tbody>
                                <?php foreach ($hojaData['columnas'] as $col): ?>
                                <tr>
                                    <td>
                                        <span class="col-nombre"><?php echo htmlspecialchars($col['nombre']); ?></span>
                                        <input type="hidden" name="mapeo[<?php echo $hojaData['hoja_idx']; ?>][<?php echo $col['indice']; ?>]" value="">
                                    </td>
                                    <td>
                                        <select name="mapeo[<?php echo $hojaData['hoja_idx']; ?>][<?php echo $col['indice']; ?>]" class="mapeo-select">
                                            <?php foreach ($camposDisponibles as $valor => $etiqueta): ?>
                                                <option value="<?php echo htmlspecialchars($valor); ?>" <?php echo ($col['mapeado_a'] === $valor) ? 'selected' : ''; ?>>
                                                    <?php echo htmlspecialchars($etiqueta); ?>
                                                </option>
                                            <?php endforeach; ?>
                                        </select>
                                    </td>
                                </tr>
                                <?php endforeach; ?>
                            </tbody>
                        </table>
                    </div>
                    <?php endforeach; ?>

                    <div style="display:flex; gap:12px; margin-top:30px;">
                        <button type="submit" class="btn-confirmar">
                            ✅ Confirmar e Importar Datos
                        </button>
                    </div>
                </form>
            </div>
        </div>

        <?php include '../includes/ui/modals.php'; ?>
    </div>

    <script>
        function confirmarMapeo() {
            // Al menos una columna debe estar mapeada a 'nombre' o 'cedula'
            let tieneNombreOCedula = false;
            document.querySelectorAll('select.mapeo-select').forEach(s => {
                if (s.value === 'nombre' || s.value === 'cedula') tieneNombreOCedula = true;
            });
            if (!tieneNombreOCedula) {
                alert('Debes asignar al menos una columna a "Nombre" o "Cédula" para poder importar.');
                return false;
            }
            return true;
        }
    </script>
    <script src="../scripts/lib/chart.min.js"></script>
    <script src="../scripts/panel.js"></script>
    <script src="../scripts/interact.js"></script>
</body>
</html>
