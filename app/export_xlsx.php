<?php
/**
 * EXPORTAR XLSX — ALARCÓN SEGURIDAD (generación nativa sin librerías externas)
 */
require_once '../includes/auth.php';
require_once '../Conexion/db.php';
require_once '../includes/config.php';
security_headers();

if (($_SESSION['rol'] ?? '') !== 'admin') {
    http_response_code(403);
    exit('Acceso denegado');
}

$columns = [
    'ID' => 'id',
    'Nombre' => 'nombre',
    'Cédula' => 'cedula',
    'Tipo / Parte' => 'tipo',
    'Mesa' => 'mesa',
    'Empresa' => 'empresa',
    'Condición' => 'condicion',
    'Estado' => 'estado',
    'Analista' => 'analista',
    'Observación' => 'observacion',
    'Dato extra' => 'extra',
    'Actualizado' => 'fecha_actualizacion',
];

$rows = $pdo->query("SELECT id, nombre, cedula, tipo, mesa, empresa, condicion, estado, analista, observacion, extra, fecha_actualizacion FROM asistencias ORDER BY tipo, nombre")->fetchAll(PDO::FETCH_ASSOC);

function xesc($v): string {
    return htmlspecialchars((string)$v, ENT_XML1 | ENT_QUOTES, 'UTF-8');
}

$sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    . '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    . '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    . '<sheetData>';

function colLetter(int $n): string {
    $s = '';
    while ($n > 0) {
        $n--;
        $s = chr(65 + ($n % 26)) . $s;
        $n = (int)floor($n / 26);
    }
    return $s;
}

$r = 1;
$sheet .= '<row r="1">';
$ci = 1;
foreach (array_keys($columns) as $h) {
    $ref = colLetter($ci) . '1';
    $sheet .= '<c r="' . $ref . '" t="inlineStr" s="1"><is><t>' . xesc($h) . '</t></is></c>';
    $ci++;
}
$sheet .= '</row>';

$r = 2;
foreach ($rows as $row) {
    $sheet .= '<row r="' . $r . '">';
    $ci = 1;
    foreach (array_values($columns) as $field) {
        $ref = colLetter($ci) . $r;
        $val = $row[$field] ?? '';
        if (is_numeric($val) && $field === 'id') {
            $sheet .= '<c r="' . $ref . '"><v>' . (int)$val . '</v></c>';
        } else {
            $sheet .= '<c r="' . $ref . '" t="inlineStr"><is><t>' . xesc($val) . '</t></is></c>';
        }
        $ci++;
    }
    $sheet .= '</row>';
    $r++;
}
$sheet .= '</sheetData><autoFilter ref="A1:' . colLetter(count($columns)) . (count($rows) + 1) . '"/></worksheet>';

// styles.xml
$styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    . '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    . '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font></fonts>'
    . '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2E5A88"/><bgColor indexed="64"/></patternFill></fill></fills>'
    . '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
    . '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    . '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="1" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>'
    . '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
    . '</styleSheet>';

$workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    . '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    . '<sheets><sheet name="Asistencias" sheetId="1" r:id="rId1"/></sheets></workbook>';

$workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
    . '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    . '</Relationships>';

$rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
    . '</Relationships>';

$contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    . '<Default Extension="xml" ContentType="application/xml"/>'
    . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    . '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
    . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    . '</Types>';

$zipPath = tempnam(sys_get_temp_dir(), 'xlsx_');
$zip = new ZipArchive();
if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
    http_response_code(500);
    exit('No se pudo generar el archivo.');
}
$zip->addFromString('[Content_Types].xml', $contentTypes);
$zip->addFromString('_rels/.rels', $rels);
$zip->addFromString('xl/workbook.xml', $workbook);
$zip->addFromString('xl/_rels/workbook.xml.rels', $workbookRels);
$zip->addFromString('xl/styles.xml', $styles);
$zip->addFromString('xl/worksheets/sheet1.xml', $sheet);
$zip->close();

$filename = 'Alarcon_asistencias_' . date('Y-m-d') . '.xlsx';
header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Content-Length: ' . filesize($zipPath));
header('Cache-Control: no-store, no-cache');
readfile($zipPath);
@unlink($zipPath);
exit;
