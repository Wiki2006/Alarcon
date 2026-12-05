<?php
/**
 * LECTOR DE ARCHIVOS EXCEL (.xlsx) SIN DEPENDENCIAS EXTERNAS
 * ALARCÓN SEGURIDAD
 *
 * Lee TODAS las hojas (hojas) de un libro .xlsx y devuelve, por cada hoja,
 * una matriz fila → [ columna → valor ]. Requiere las extensiones PHP: zip, SimpleXML.
 */

if (!function_exists('xlsx_columna_a_indice')) {
    // Convierte letras de columna de Excel ("A", "BC") a índice 0-based.
    function xlsx_columna_a_indice($letras) {
        $letras = strtoupper($letras);
        $n = 0;
        $len = strlen($letras);
        for ($i = 0; $i < $len; $i++) {
            $n = $n * 26 + (ord($letras[$i]) - 64);
        }
        return max(0, $n - 1);
    }
}

if (!function_exists('xlsx_indice_a_columna')) {
    // Convierte un índice 0-based a referencia de columna Excel.
    function xlsx_indice_a_columna(int $idx): string {
        $name = '';
        $idx = $idx + 1;
        while ($idx > 0) {
            $mod = ($idx - 1) % 26;
            $name = chr(65 + $mod) . $name;
            $idx = intdiv($idx - 1, 26);
        }
        return $name;
    }
}

if (!function_exists('leer_libro_xlsx')) {
    /**
     * Lee un archivo .xlsx completo.
     * @param  string $archivo Ruta al archivo.
     * @return array{hojas: array{nombre: string, filas: array}} 
     *         ['hojas' => [ ['nombre' => 'Inventario', 'filas' => [1 => [0 => 'A1', ...], ...]], ... ]]
     * @throws Exception
     */
    function leer_libro_xlsx(string $archivo): array {
        if (!extension_loaded('zip') || !extension_loaded('SimpleXML')) {
            throw new \RuntimeException('El servidor no tiene habilitadas las extensiones PHP "zip" y "SimpleXML", necesarias para leer archivos .xlsx. Actívalas o importa el archivo como .csv.');
        }
        $zip = new ZipArchive();
        if ($zip->open($archivo) !== true) {
            throw new \RuntimeException('No se pudo abrir el archivo .xlsx (¿está dañado o no es un Excel válido?).');
        }

        // Tabla de cadenas compartidas (xl/sharedStrings.xml)
        $shared = [];
        $ssXml = $zip->getFromName('xl/sharedStrings.xml');
        if ($ssXml !== false) {
            $ss = simplexml_load_string($ssXml);
            if ($ss !== false) {
                foreach ($ss->si as $si) {
                    $texto = '';
                    foreach ($si->t as $t) $texto .= (string)$t;
                    foreach ($si->r as $r) {
                        foreach ($r->t as $t) $texto .= (string)$t;
                    }
                    $shared[] = $texto;
                }
            }
        }

        // Hoja de nombre y el mapa rel → archivo (xl/workbook.xml + rels)
        $wbXml = $zip->getFromName('xl/workbook.xml');
        if ($wbXml === false) {
            $zip->close();
            throw new \RuntimeException('El archivo no tiene un libro (.xlsx válido).');
        }
        $wb = simplexml_load_string($wbXml);
        $relsXml = $zip->getFromName('xl/_rels/workbook.xml.rels');
        $relMap = [];
        if ($relsXml !== false) {
            $rels = simplexml_load_string($relsXml);
            if ($rels !== false) {
                foreach ($rels->Relationship as $rel) {
                    $relMap[(string)$rel['Id']] = (string)$rel['Target'];
                }
            }
        }

        $relNsp = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
        $orden = 0;
        $definiciones = [];
        if (isset($wb->sheets->sheet)) {
            foreach ($wb->sheets->sheet as $hoja) {
                $nombre = trim((string)$hoja['name']);
                $rid = (string)$hoja->attributes($relNsp)['id'];
                $target = $relMap[$rid] ?? '';
                if ($target !== '' && strpos($target, 'xl/') !== 0) {
                    $target = 'xl/' . ltrim($target, '/');
                }
                $definiciones[] = [
                    'nombre' => $nombre === '' ? 'Hoja' . ($orden + 1) : $nombre,
                    'target' => $target,
                    'orden'  => $orden,
                ];
                $orden++;
            }
        }

        if (empty($definiciones)) {
            // Fallback: recorrer xl/worksheets/sheet{N}.xml en orden
            for ($i = 1; $i <= 100; $i++) {
                $target = 'xl/worksheets/sheet' . $i . '.xml';
                if ($zip->locateName($target) === false) break;
                $definiciones[] = ['nombre' => 'Hoja' . $i, 'target' => $target, 'orden' => $i - 1];
            }
        }

        $hojas = [];
        foreach ($definiciones as $def) {
            $content = $zip->getFromName($def['target']);
            if ($content === false) {
                $filename = 'xl/worksheets/sheet' . ($def['orden'] + 1) . '.xml';
                $content = $zip->getFromName($filename);
                $def['target'] = $filename;
            }
            if ($content === false) continue;

            $wsXml = simplexml_load_string($content);
            if ($wsXml === false) continue;

            $filas = [];
            $contadorFilas = 0;
            if (isset($wsXml->sheetData->row)) {
                foreach ($wsXml->sheetData->row as $row) {
                    $contadorFilas++;
                    $rowIdx = (int)$row['r'];
                    if ($rowIdx < 1) $rowIdx = $contadorFilas;
                    $cols = [];
                    foreach ($row->c as $c) {
                        $ref = (string)$c['r'];
                        $tipo = (string)$c['t'];
                        $valor = '';

                        if ($tipo === 'inlineStr') {
                            if (isset($c->is)) {
                                foreach ($c->is->t as $t) $valor .= (string)$t;
                            }
                        } elseif ($tipo === 's') {
                            $idx = (int)$c->v;
                            $valor = $shared[$idx] ?? '';
                        } else {
                            $valor = isset($c->v) ? trim((string)$c->v) : '';
                        }

                        $colIdx = 0;
                        if ($ref !== '') {
                            if (preg_match('/^([A-Z]+)/', $ref, $m)) {
                                $colIdx = xlsx_columna_a_indice($m[1]);
                            }
                        } else {
                            // Referencia ausente: asignar en orden
                            $colIdx = count($cols);
                        }
                        $cols[$colIdx] = $valor;
                    }
                    if (!empty($cols)) {
                        $filas[$rowIdx] = $cols;
                    }
                }
            }

            $hojas[] = [
                'nombre' => $def['nombre'],
                'filas'  => $filas,
            ];
        }

        $zip->close();
        return ['hojas' => $hojas];
    }
}