<?php
/**
 * IMPORTADOR CENTRAL — ALARCÓN SEGURIDAD
 *
 * Lee un archivo Excel (.xlsx, varias hojas) o CSV, detecta por CADA hoja
 * las columnas disponibles (N, Nombre y apellido, Cédula, Mesa, Observación,
 * Estado, Tipo) y actualiza la base de datos. Devuelve un informe con métricas.
 */

require_once __DIR__ . '/excel_reader.php';

// ---------------------------------------------------------------
// Utilidades de normalización y detección de columnas
// ---------------------------------------------------------------
if (!function_exists('imp_normalizar')) {
    function imp_normalizar($valor): string {
        $s = trim((string)$valor);
        $s = mb_strtolower($s, 'UTF-8');
        $s = strtr($s, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n']);
        $s = preg_replace('/[^a-z0-9#. ]+/', ' ', $s);
        $s = preg_replace('/\s+/', ' ', $s);
        return trim($s);
    }
}

if (!function_exists('imp_detectar_campos')) {
    /**
     * Analiza una fila de cabecera y devuelve el mapa columna→campo.
     * Solo devuelve las columnas que realmente existen en la hoja.
     *
     * @param string $modo 'xlsx' (la hoja es la parte → columna tipo = condición)
     *                    | 'csv' (la columna tipo = categoría, compatibilidad)
     */
    function imp_detectar_campos(array $cabeza, string $modo = 'xlsx'): array {
        $mapa = [];
        foreach ($cabeza as $idx => $valorCab) {
            $n = imp_normalizar($valorCab);
            if ($n === '') continue;

            // ID / Número (N)
            if (in_array($n, ['n', 'id', 'num', 'no', 'numero', 'número', '#', 'numero de persona', 'no de persona', 'identificador'], true)) {
                if (!isset($mapa['id'])) $mapa['id'] = $idx;
                continue;
            }
            // Nombre y apellido (múltiples sinónimos)
            $esNombre = strpos($n, 'nombre') !== false
                || strpos($n, 'apellido') !== false
                || strpos($n, 'persona') !== false
                || strpos($n, 'invitado') !== false
                || in_array($n, ['nom', 'nombe', 'nombres', 'apellidos', 'nombre completo', 'nombre y apellido', 'persona', 'invitado', 'invitada'], true);
            if ($esNombre) {
                if (!isset($mapa['nombre'])) $mapa['nombre'] = $idx;
            }
            // Cédula / Identificación (múltiples sinónimos)
            if (strpos($n, 'cedula') !== false || strpos($n, 'cedula') !== false || strpos($n, 'identificacion') !== false || strpos($n, 'identidad') !== false
                || in_array($n, ['ci', 'c', 'ced', 'cedula', 'cedula de identidad', 'dni', 'pasaporte', 'carnet', 'carne', 'ruc', 'identificacion'], true)) {
                if (!isset($mapa['cedula'])) $mapa['cedula'] = $idx;
                continue;
            }
            // Mesa (múltiples sinónimos)
            if (strpos($n, 'mesa') !== false || in_array($n, ['mes', 'numero de mesa', 'no de mesa', 'mesa numero', 'mesa#'], true)) {
                if (!isset($mapa['mesa'])) $mapa['mesa'] = $idx;
                continue;
            }
            // Empresa / Compañía / Institución / Organización (múltiples sinónimos)
            $esEmpresa = strpos($n, 'empresa') !== false
                || strpos($n, 'compania') !== false
                || strpos($n, 'compañia') !== false
                || strpos($n, 'compañía') !== false
                || strpos($n, 'organizacion') !== false
                || strpos($n, 'organización') !== false
                || strpos($n, 'institucion') !== false
                || strpos($n, 'institución') !== false
                || strpos($n, 'corporacion') !== false
                || strpos($n, 'corporación') !== false
                || strpos($n, 'ente') !== false
                || strpos($n, 'razon social') !== false
                || strpos($n, 'razón social') !== false
                || strpos($n, 'proveedor') !== false
                || strpos($n, 'contratista') !== false
                || in_array($n, ['empresa', 'compania', 'compañia', 'compañía', 'organizacion', 'organización', 'institucion', 'institución', 'ente', 'corporacion', 'corporación', 'negocio', 'firma', 'razon social', 'razón social', 'cliente', 'entidad'], true);
            if ($esEmpresa) {
                if (!isset($mapa['empresa'])) $mapa['empresa'] = $idx;
                continue;
            }
            // Observación / Nota (múltiples sinónimos)
            if (strpos($n, 'observ') !== false || $n === 'obs' || strpos($n, 'nota') !== false || strpos($n, 'comentario') !== false
                || strpos($n, 'comentarios') !== false || strpos($n, 'detalle') !== false || strpos($n, 'detalles') !== false
                || in_array($n, ['observaciones', 'notas', 'comentario', 'detalle', 'observacion'], true)) {
                if (!isset($mapa['observacion'])) $mapa['observacion'] = $idx;
                continue;
            }
            // Estado / Asistencia (múltiples sinónimos)
            if ($n === 'estado' || strpos($n, 'asistencia') !== false || $n === 'acceso' || $n === 'ingreso'
                || strpos($n, 'presente') !== false || strpos($n, 'asistio') !== false || strpos($n, 'asistió') !== false
                || in_array($n, ['estado', 'asistencia', 'presente', 'asistio', 'ingreso', 'acceso'], true)) {
                if (!isset($mapa['estado'])) $mapa['estado'] = $idx;
                continue;
            }
            // Analista / Usuario (múltiples sinónimos)
            if (strpos($n, 'analista') !== false || strpos($n, 'usuario') !== false || strpos($n, 'responsable') !== false
                || strpos($n, 'encargado') !== false || in_array($n, ['analista', 'usuario', 'responsable', 'encargado', 'operador'], true)) {
                if (!isset($mapa['analista'])) $mapa['analista'] = $idx;
                continue;
            }
            // CONDICIÓN / ROL / CATEGORÍA de la persona (múltiples sinónimos)
            $esCondicion = strpos($n, 'condicion') !== false
                || strpos($n, 'condicion') !== false
                || $n === 'rol'
                || strpos($n, 'tipo de persona') !== false
                || strpos($n, 'tipo de invitado') !== false
                || strpos($n, 'clasificacion') !== false
                || strpos($n, 'estatus') !== false
                || strpos($n, 'caracter') !== false
                || strpos($n, 'categoria') !== false
                || strpos($n, 'categoría') !== false
                || strpos($n, 'grupo') !== false
                || strpos($n, 'sector') !== false
                || strpos($n, 'area') !== false
                || strpos($n, 'área') !== false
                || strpos($n, 'departamento') !== false
                || strpos($n, 'invitado') !== false
                || strpos($n, 'graduando') !== false
                || in_array($n, ['condicion', 'condiciones', 'rol', 'tipo de persona', 'clasificacion', 'estatus', 'caracter', 'categoria', 'categoría', 'grupo', 'sector', 'tipo persona'], true);
            if ($modo === 'xlsx') {
                // En Excel la hoja ES la parte: cualquier columna "tipo" es la condición
                $esCondicion = $esCondicion || strpos($n, 'tipo') !== false;
            }
            if ($esCondicion) {
                if (!isset($mapa['condicion'])) $mapa['condicion'] = $idx;
                continue;
            }
            // Tipo / Categoría / Parte (solo CSV: compatibilidad con exportaciones)
            if ($modo === 'csv' && (strpos($n, 'tipo') !== false || strpos($n, 'parte') !== false || strpos($n, 'categoria') !== false || strpos($n, 'categoría') !== false)) {
                if (!isset($mapa['tipo'])) $mapa['tipo'] = $idx;
                continue;
            }
        }

        // Detectar cualquier otra columna no estándar para registrar sus datos automáticamente
        $indicesAsignados = array_values(array_filter($mapa, 'is_int'));
        foreach ($cabeza as $idx => $valorCab) {
            if (!in_array($idx, $indicesAsignados, true) && trim((string)$valorCab) !== '') {
                if (!isset($mapa['__extra'])) $mapa['__extra'] = [];
                $mapa['__extra'][$idx] = trim((string)$valorCab);
            }
        }

        return $mapa;
    }
}

// ---------------------------------------------------------------
// Lectura del archivo: .xlsx (multi-hoja) o .csv
// ---------------------------------------------------------------
if (!function_exists('imp_leer_archivo')) {
    /**
     * Devuelve ['formato' => 'xlsx'|'csv', 'hojas' => [ ['nombre' => ..., 'filas' => [[...], ...]], ... ]]
     * Para .csv se genera una sola "hoja" con el nombre del archivo.
     *
     * El formato se detecta por el CONTENIDO (bytes mágicos), no por la extensión:
     * en la web el archivo llega como temporal sin extensión (phpXXXX.tmp).
     */
    function imp_leer_archivo(string $archivo): array {
        $tipo = 'csv';
        $primeros = @file_get_contents($archivo, false, null, 0, 8);
        if ($primeros !== false && $primeros !== '') {
            $magic = bin2hex(substr($primeros, 0, 4));
            if ($magic === '504b0304' || $magic === '504b0506') {
                $tipo = 'xlsx'; // PK\x03\x04 / PK\x05\x06 → ZIP (xlsx)
            } elseif ($magic === 'd0cf11e0') {
                throw new RuntimeException('Este archivo es un Excel antiguo (.xls). Ábrelo en Excel y guárdalo como .xlsx (Archivo > Guardar como > Libro de Excel .xlsx) para poder importarlo.');
            }
        }

        if ($tipo === 'xlsx') {
            $libro = leer_libro_xlsx($archivo);
            if (!isset($libro['hojas']) || empty($libro['hojas'])) {
                throw new RuntimeException('El archivo .xlsx no contiene hojas.');
            }
            $hojas = [];
            foreach ($libro['hojas'] as $hoja) {
                // Convertir las filas dispersas (rowIdx => [colIdx => valor])
                // a filas densas [0 => valor, ...]
                $planas = [];
                ksort($hoja['filas']);
                foreach ($hoja['filas'] as $filaDispersa) {
                    $maxCol = empty($filaDispersa) ? 0 : max(array_keys($filaDispersa));
                    $fila = [];
                    for ($i = 0; $i <= $maxCol; $i++) {
                        $fila[] = $filaDispersa[$i] ?? '';
                    }
                    $planas[] = $fila;
                }
                $hojas[] = ['nombre' => $hoja['nombre'], 'filas' => $planas];
            }
            return ['formato' => 'xlsx', 'hojas' => $hojas];
        }

        // CSV: detectar delimitador (; o ,)
        $contenido = file_get_contents($archivo);
        if ($contenido === false) {
            throw new RuntimeException('No se pudo leer el archivo CSV.');
        }
        // Quitar BOM
        if (strpos($contenido, "\xEF\xBB\xBF") === 0) {
            $contenido = substr($contenido, 3);
        }
        $delim = (substr_count($contenido, ';') >= substr_count($contenido, ',')) ? ';' : ',';
        $filas = [];
        $tmp = fopen('php://temp', 'r+');
        fwrite($tmp, $contenido);
        rewind($tmp);
        while (($fila = fgetcsv($tmp, 0, $delim)) !== false) {
            $filas[] = array_map(function ($v) {
                return trim((string)$v);
            }, $fila);
        }
        fclose($tmp);

        return ['formato' => 'csv', 'hojas' => [['nombre' => pathinfo($archivo, PATHINFO_FILENAME), 'filas' => $filas]]];
    }
}

// ---------------------------------------------------------------
// Procesamiento e inserción en la base de datos
// ---------------------------------------------------------------
if (!function_exists('imp_procesar_importacion')) {
    /**
     * @param array  $hojas        Estructura de imp_leer_archivo()
     * @param PDO    $pdo          Conexión a la base de datos
     * @param string $usuario      Analista que realiza la importación
     * @param string $formato      'xlsx' (hoja = parte, columna tipo = condición) | 'csv'
     * @return array               Informe con métricas por hoja y totales
     */
    function imp_procesar_importacion(array $hojas, PDO $pdo, string $usuario = '', string $formato = 'xlsx'): array {
        // Buscar la fila de cabecera dentro de las primeras filas de cada hoja.
        $ubicarCabecera = function (array $filas) use ($formato): array {
            $filasVisibles = array_values($filas);
            $nFilas = count($filasVisibles);
            $rango = min($nFilas, 15);
            for ($i = 0; $i < $rango; $i++) {
                $mapa = imp_detectar_campos($filasVisibles[$i], $formato);
                if (count($mapa) >= 2) {
                    return ['indice' => $i, 'mapa' => $mapa];
                }
            }
            // Fallback: primera fila no vacía
            for ($i = 0; $i < $nFilas; $i++) {
                if (!empty(array_filter($filasVisibles[$i], function ($v) { return trim((string)$v) !== ''; }))) {
                    return ['indice' => $i, 'mapa' => imp_detectar_campos($filasVisibles[$i], $formato)];
                }
            }
            return ['indice' => 0, 'mapa' => []];
        };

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

        $informe = ['hojas' => [], 'totales' => [
            'hojas' => count($hojas), 'filas' => 0, 'nuevos' => 0, 'actualizados' => 0,
            'omitidos' => 0, 'errores' => 0, 'con_mesa' => 0, 'con_empresa' => 0, 'con_observacion' => 0, 'con_condicion' => 0, 'con_extra' => 0,
        ]];

        $transaccionPropia = !$pdo->inTransaction();
        if ($transaccionPropia) {
            $pdo->beginTransaction();
        }

        try {
            foreach ($hojas as $hoja) {
            $nombreHoja = trim($hoja['nombre']) === '' ? 'SIN NOMBRE' : $hoja['nombre'];
            $mapa = [];
            $indiceCabecera = 0;

            // Localizar cabecera y su mapa de columnas
            $cabecera = [];
            if (!empty($hoja['filas'])) {
                $loc = $ubicarCabecera($hoja['filas']);
                $indiceCabecera = $loc['indice'];
                $mapa = $loc['mapa'];
                $cabecera = $hoja['filas'][$indiceCabecera];
            }

            $resumen = [
                'hoja' => $nombreHoja,
                'filas' => 0, 'nuevos' => 0, 'actualizados' => 0, 'omitidos' => 0, 'errores' => 0,
                'columnas' => array_keys($mapa),
                'con_mesa' => 0, 'con_observacion' => 0, 'con_condicion' => 0,
                'n_filas_detectadas' => 0,
            ];

            if (!empty($mapa)) {
                $tieneEstado = isset($mapa['estado']);
                $tieneTipo = isset($mapa['tipo']);
                $nFilas = count($hoja['filas']);
                $resumen['n_filas_detectadas'] = $nFilas;

                for ($i = $indiceCabecera + 1; $i < $nFilas; $i++) {
                    $fila = $hoja['filas'][$i];
                    $val = function (string $campo) use ($mapa, $fila) {
                        if (!isset($mapa[$campo])) return '';
                        $idx = $mapa[$campo];
                        return $fila[$idx] ?? '';
                    };

                    $nombre = trim((string)$val('nombre'));
                    $cedula = trim((string)$val('cedula'));
                    $idExcel = trim((string)$val('id'));
                    $mesa = trim((string)$val('mesa'));
                    $empresa = trim((string)$val('empresa'));
                    $obs = trim((string)$val('observacion'));
                    $condicion = trim((string)$val('condicion'));
                    $estado = $tieneEstado ? (strtoupper(trim((string)$val('estado'))) === 'SI' ? 'SI' : '') : '';
                    $tipo = $tieneTipo && trim((string)$val('tipo')) !== '' ? trim((string)$val('tipo')) : $nombreHoja;

                    // Detectar y recopilar cualquier otra columna presente en la fila
                    $extraList = [];
                    if (!empty($mapa['__extra'])) {
                        foreach ($mapa['__extra'] as $colIdx => $colTitle) {
                            $vExtra = trim((string)($fila[$colIdx] ?? ''));
                            if ($vExtra !== '') {
                                $extraList[] = "$colTitle: $vExtra";
                            }
                        }
                    }
                    $extra = implode(' · ', $extraList);

                    // Fila vacía o sin persona (solo número N) → omitir
                    if ($nombre === '' && $cedula === '') {
                        if ($mesa === '' && $obs === '' && $idExcel === '' && $condicion === '' && $empresa === '' && $extra === '') {
                            continue;
                        }
                        $resumen['omitidos']++;
                        $informe['totales']['omitidos']++;
                        continue;
                    }
                    $resumen['filas']++;
                    $informe['totales']['filas']++;

                    try {
                        // Buscar si la persona ya existe en esa misma parte (por cédula, luego por nombre)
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
                            // NUEVO registro
                            $id = $siguienteId;
                            $siguienteId++;
                            $stmtIns->execute([$id, $nombre, $cedula, $estado, $mesa, $empresa, $obs, $condicion, $extra, $tipo, $usuario]);
                            $resumen['nuevos']++;
                            $informe['totales']['nuevos']++;
                        } else {
                            // Actualizar el registro existente (conserva estado si no viene la columna)
                            $id = (int)$idExiste;
                            if ($tieneEstado) {
                                $stmtUpdConEstado->execute([$nombre, $cedula, $estado, $mesa, $empresa, $obs, $condicion, $extra, $tipo, $usuario, $id]);
                            } else {
                                $stmtUpdSinEstado->execute([$nombre, $cedula, $mesa, $empresa, $obs, $condicion, $extra, $tipo, $usuario, $id]);
                            }
                            $resumen['actualizados']++;
                            $informe['totales']['actualizados']++;
                        }

                        if ($empresa !== '') {
                            $informe['totales']['con_empresa'] = ($informe['totales']['con_empresa'] ?? 0) + 1;
                        }
                        if ($extra !== '') {
                            $informe['totales']['con_extra'] = ($informe['totales']['con_extra'] ?? 0) + 1;
                        }

                        if ($mesa !== '') {
                            $informe['totales']['con_mesa']++;
                            $resumen['con_mesa']++;
                        }
                        if ($obs !== '') {
                            $informe['totales']['con_observacion']++;
                            $resumen['con_observacion']++;
                        }
                        if ($condicion !== '') {
                            $informe['totales']['con_condicion']++;
                            $resumen['con_condicion']++;
                        }
                    } catch (Exception $e) {
                        $resumen['errores']++;
                        $informe['totales']['errores']++;
                        error_log("Importación hoja [$nombreHoja] fila " . ($i + 1) . ": " . $e->getMessage());
                    }
                }
            }

            $informe['hojas'][] = $resumen;
        }

        if ($transaccionPropia && $pdo->inTransaction()) {
            $pdo->commit();
        }
    } catch (Exception $e) {
        if ($transaccionPropia && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    return $informe;
    }
}

if (!function_exists('imp_validar_extension')) {
    function imp_validar_extension(string $nombreArchivo): bool {
        $ext = strtolower(pathinfo($nombreArchivo, PATHINFO_EXTENSION));
        return in_array($ext, ['xlsx', 'csv'], true);
    }
}