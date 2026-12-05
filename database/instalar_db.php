<?php
/**
 * INSTALADOR Y DIAGNÓSTICO DE BASE DE DATOS
 * ALARCÓN SEGURIDAD — PostgreSQL / MySQL
 */
header('Content-Type: text/html; charset=utf-8');

$raiz = dirname(__DIR__);
$envPath = "$raiz/.env";

function leerEnvConfig(string $ruta): array {
    $cfg = [
        'DB_HOST' => '127.0.0.1',
        'DB_PORT' => '5432',
        'DB_NAME' => 'alarcon_db',
        'DB_USER' => 'postgres',
        'DB_PASS' => '',
    ];
    if (file_exists($ruta) && is_readable($ruta)) {
        foreach (file($ruta, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $linea) {
            $linea = trim($linea);
            if ($linea === '' || str_starts_with($linea, '#') || !str_contains($linea, '=')) continue;
            [$k, $v] = explode('=', $linea, 2);
            $cfg[trim($k)] = trim(trim($v), '"\'');
        }
    }
    return $cfg;
}

function guardarEnvConfig(string $ruta, array $cfg): bool {
    $contenido = "# ============================================\n"
        . "# ALARCÓN SEGURIDAD — Variables de entorno\n"
        . "# ============================================\n\n"
        . "DB_HOST=" . ($cfg['DB_HOST'] ?? '127.0.0.1') . "\n"
        . "DB_PORT=" . ($cfg['DB_PORT'] ?? '5432') . "\n"
        . "DB_NAME=" . ($cfg['DB_NAME'] ?? 'alarcon_db') . "\n"
        . "DB_USER=" . ($cfg['DB_USER'] ?? 'postgres') . "\n"
        . "DB_PASS=" . ($cfg['DB_PASS'] ?? '') . "\n";
    return (bool)file_put_contents($ruta, $contenido);
}

$cfg = leerEnvConfig($envPath);
$mensaje = '';
$tipoMensaje = 'info';
$pasos = [];

// Sesión básica para poder proteger el instalador tras el primer arranque
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

// Procesar actualización de credenciales si se envió el formulario
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['actualizar_env'])) {
    $cfg['DB_HOST'] = trim($_POST['db_host'] ?? '127.0.0.1');
    $cfg['DB_PORT'] = trim($_POST['db_port'] ?? '5432');
    $cfg['DB_NAME'] = trim($_POST['db_name'] ?? 'alarcon_db');
    $cfg['DB_USER'] = trim($_POST['db_user'] ?? 'postgres');
    $cfg['DB_PASS'] = (string)($_POST['db_pass'] ?? '');
    guardarEnvConfig($envPath, $cfg);
    $mensaje = "Credenciales guardadas en .env. Reintentando conexión...";
    $tipoMensaje = 'ok';
}

$tienePdoPgsql = extension_loaded('pdo_pgsql');
$tienePdoMysql = extension_loaded('pdo_mysql');

$conexionExitosa = false;
$errorConexion = null;
$pdoRoot = null;
$pdoDb = null;

if ($tienePdoPgsql) {
    // 1. Probar conexión al servidor (base por defecto 'postgres')
    try {
        $dsnServer = "pgsql:host={$cfg['DB_HOST']};port={$cfg['DB_PORT']};dbname=postgres";
        $pdoRoot = new PDO($dsnServer, $cfg['DB_USER'], $cfg['DB_PASS'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_TIMEOUT => 3
        ]);
        $pasos[] = ['ok' => true, 'texto' => "Conexión con el servidor PostgreSQL ({$cfg['DB_HOST']}:{$cfg['DB_PORT']}) exitosa."];

        // 2. Verificar si la base existe; si no, crearla
        $stmtCheck = $pdoRoot->prepare("SELECT 1 FROM pg_database WHERE datname = ?");
        $stmtCheck->execute([$cfg['DB_NAME']]);
        if (!$stmtCheck->fetch()) {
            $pdoRoot->exec("CREATE DATABASE " . preg_replace('/[^a-zA-Z0-9_]/', '', $cfg['DB_NAME']));
            $pasos[] = ['ok' => true, 'texto' => "Base de datos '{$cfg['DB_NAME']}' creada correctamente."];
        } else {
            $pasos[] = ['ok' => true, 'texto' => "Base de datos '{$cfg['DB_NAME']}' encontrada."];
        }

        // 3. Conectar directamente a la base de datos de la app
        $dsnDb = "pgsql:host={$cfg['DB_HOST']};port={$cfg['DB_PORT']};dbname={$cfg['DB_NAME']}";
        $pdoDb = new PDO($dsnDb, $cfg['DB_USER'], $cfg['DB_PASS'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION
        ]);

        // Protección: si ya existen usuarios, solo un administrador puede usar el instalador.
        try {
            $totalUsuariosInstalador = (int)$pdoDb->query("SELECT COUNT(*) FROM usuarios")->fetchColumn();
            if ($totalUsuariosInstalador > 0 && (($_SESSION['rol'] ?? '') !== 'admin')) {
                http_response_code(403);
                die('Acceso denegado al instalador. Inicie sesión como administrador.');
            }
        } catch (Throwable $e) {
            // Si la tabla todavía no existe, permitimos el flujo de instalación inicial.
        }

        // 4. Ejecutar el esquema si se solicitó o si está vacía
        $stmtTables = $pdoDb->query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
        $tablasExistentes = $stmtTables->fetchAll(PDO::FETCH_COLUMN);

        $necesitaSchema = (isset($_POST['ejecutar_schema']) || count($tablasExistentes) < 3);

        if ($necesitaSchema) {
            $schemaFile = __DIR__ . '/asistencias_pg.sql';
            if (file_exists($schemaFile)) {
                $sql = file_get_contents($schemaFile);
                $pdoDb->exec($sql);
                $pasos[] = ['ok' => true, 'texto' => "Tablas, índices y procedimientos creados correctamente desde asistencias_pg.sql."];
            }
        } else {
            $pasos[] = ['ok' => true, 'texto' => "Tablas detectadas (" . implode(', ', $tablasExistentes) . ")."];
        }

        // 5. Crear o actualizar usuario administrador LEMM
        $passAdmin = '$2y$10$yTj.v6NmM5MFhogTmJ.a5Oyv5yvtwDnBIEF/EbyhUHLAb1Qe/gM8S'; // Hash de Lemm2024
        $stmtAdmin = $pdoDb->prepare("
            INSERT INTO usuarios (username, password, nombre_completo, rol)
            VALUES ('LEMM', ?, 'Lemm Melendez', 'admin')
            ON CONFLICT (username) DO UPDATE SET
                password = EXCLUDED.password,
                nombre_completo = EXCLUDED.nombre_completo,
                rol = 'admin'
        ");
        $stmtAdmin->execute([$passAdmin]);
        $pasos[] = ['ok' => true, 'texto' => "Usuario administrador 'LEMM' listo con clave 'Lemm2024'."];

        // 6. Verificar conteo de personas
        $stmtCnt = $pdoDb->query("SELECT COUNT(*) FROM asistencias");
        $totalPersonas = (int)$stmtCnt->fetchColumn();
        $pasos[] = ['ok' => true, 'texto' => "Registros en asistencias: {$totalPersonas} personas."];

        $conexionExitosa = true;
    } catch (PDOException $e) {
        $errorConexion = $e->getMessage();
    }
}
?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Instalador y Diagnóstico de Base de Datos | Alarcón</title>
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <style>
        :root {
            --bg: #090b10;
            --card: #121620;
            --brand: #e77e01;
            --brand-3: #ffa02e;
            --text: #eef2f7;
            --muted: #8c98a9;
            --success: #00e676;
            --danger: #ff5252;
            --border: rgba(255, 255, 255, 0.08);
            --r: 12px;
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            background: var(--bg);
            color: var(--text);
            padding: 30px 15px;
            display: flex;
            justify-content: center;
        }
        .container {
            width: 100%;
            max-width: 680px;
        }
        .header {
            text-align: center;
            margin-bottom: 24px;
        }
        .header h1 {
            font-size: 1.4rem;
            color: var(--brand-3);
            letter-spacing: 0.05em;
        }
        .header p {
            color: var(--muted);
            font-size: 0.85rem;
            margin-top: 6px;
        }
        .card {
            background: var(--card);
            border: 1px solid var(--border);
            border-radius: var(--r);
            padding: 24px;
            margin-bottom: 20px;
            box-shadow: 0 10px 30px rgba(0,0,0,0.4);
        }
        .card h2 {
            font-size: 1rem;
            margin-bottom: 16px;
            color: #fff;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .step-list {
            list-style: none;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .step-item {
            display: flex;
            align-items: flex-start;
            gap: 10px;
            font-size: 0.85rem;
            background: rgba(255,255,255,0.02);
            padding: 10px 14px;
            border-radius: 8px;
            border: 1px solid var(--border);
        }
        .step-item.ok { border-color: rgba(0, 230, 118, 0.3); color: #c8ffd4; }
        .step-item.err { border-color: rgba(255, 82, 82, 0.3); color: #ffd6d6; }
        .badge {
            display: inline-block;
            font-size: 0.7rem;
            font-weight: bold;
            padding: 3px 8px;
            border-radius: 4px;
            text-transform: uppercase;
        }
        .badge-ok { background: rgba(0, 230, 118, 0.2); color: var(--success); }
        .badge-err { background: rgba(255, 82, 82, 0.2); color: var(--danger); }
        .form-group {
            margin-bottom: 14px;
        }
        .form-group label {
            display: block;
            font-size: 0.78rem;
            color: var(--muted);
            margin-bottom: 6px;
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
        .form-group input {
            width: 100%;
            padding: 10px 14px;
            background: rgba(0,0,0,0.3);
            border: 1px solid var(--border);
            border-radius: 8px;
            color: #fff;
            font-size: 0.9rem;
            font-family: inherit;
        }
        .form-group input:focus {
            outline: none;
            border-color: var(--brand);
        }
        .btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            background: var(--brand);
            color: #000;
            font-weight: 800;
            padding: 12px 20px;
            border-radius: 8px;
            border: none;
            cursor: pointer;
            width: 100%;
            text-decoration: none;
            font-size: 0.9rem;
            letter-spacing: 0.05em;
            transition: all 0.2s;
        }
        .btn:hover {
            background: var(--brand-3);
            transform: translateY(-1px);
        }
        .btn-outline {
            background: transparent;
            color: var(--text);
            border: 1px solid var(--border);
            margin-top: 10px;
        }
        .btn-outline:hover {
            background: rgba(255,255,255,0.05);
            border-color: rgba(255,255,255,0.2);
        }
        .alert {
            padding: 12px 16px;
            border-radius: 8px;
            font-size: 0.85rem;
            margin-bottom: 16px;
        }
        .alert-err { background: rgba(255, 82, 82, 0.15); border: 1px solid rgba(255, 82, 82, 0.35); color: #ff8585; }
        .alert-ok { background: rgba(0, 230, 118, 0.15); border: 1px solid rgba(0, 230, 118, 0.35); color: #85ffbe; }
        code { background: rgba(255,255,255,0.08); padding: 2px 6px; border-radius: 4px; font-size: 0.82rem; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🛡️ ALARCÓN SEGURIDAD</h1>
            <p>Diagnóstico y Asistente de Base de Datos</p>
        </div>

        <?php if ($mensaje): ?>
            <div class="alert alert-<?php echo $tipoMensaje; ?>"><?php echo htmlspecialchars($mensaje); ?></div>
        <?php endif; ?>

        <!-- ESTADO DE DRIVERS PHP -->
        <div class="card">
            <h2>🔌 Módulos PHP para Base de Datos</h2>
            <div style="display:flex; gap:12px; margin-bottom:10px;">
                <span class="badge <?php echo $tienePdoPgsql ? 'badge-ok' : 'badge-err'; ?>">
                    PDO PostgreSQL: <?php echo $tienePdoPgsql ? 'ACTIVO ✓' : 'DESACTIVADO ✕'; ?>
                </span>
                <span class="badge <?php echo $tienePdoMysql ? 'badge-ok' : 'badge-err'; ?>">
                    PDO MySQL: <?php echo $tienePdoMysql ? 'ACTIVO ✓' : 'DESACTIVADO ✕'; ?>
                </span>
            </div>
            <?php if (!$tienePdoPgsql): ?>
                <p style="font-size:0.8rem; color:var(--danger);">
                    El driver <code>pdo_pgsql</code> no está activo en php.ini. Habilítalo añadiendo <code>extension=pdo_pgsql</code>.
                </p>
            <?php else: ?>
                <p style="font-size:0.8rem; color:var(--muted);">
                    El driver nativo de PostgreSQL en PHP está funcionando correctamente.
                </p>
            <?php endif; ?>
        </div>

        <!-- RESULTADO DE CONEXIÓN -->
        <?php if ($conexionExitosa): ?>
            <div class="card" style="border-color: rgba(0, 230, 118, 0.4);">
                <h2>🎉 ¡BASE DE DATOS LISTA Y OPERATIVA!</h2>
                <ul class="step-list" style="margin-bottom: 20px;">
                    <?php foreach ($pasos as $p): ?>
                        <li class="step-item ok">✓ <?php echo htmlspecialchars($p['texto']); ?></li>
                    <?php endforeach; ?>
                </ul>

                <div style="background: rgba(231,126,1,0.1); border: 1px solid rgba(231,126,1,0.3); border-radius:8px; padding:14px; margin-bottom:20px;">
                    <div style="font-size:0.85rem; font-weight:bold; color:var(--brand-3); margin-bottom:6px;">
                        Credenciales de Acceso al Panel:
                    </div>
                    <div style="font-size:0.85rem;">Usuario: <code>LEMM</code> &nbsp;·&nbsp; Contraseña: <code>Lemm2024</code></div>
                    <div style="font-size:0.75rem; color:var(--muted); margin-top:4px;">Rol: Administrador (acceso total)</div>
                </div>

                <a href="../index.php" class="btn">🚀 IR AL SISTEMA DE ACCESO</a>

                <form method="POST" style="margin-top: 10px;">
                    <input type="hidden" name="ejecutar_schema" value="1">
                    <button type="submit" class="btn btn-outline">🔄 Re-ejecutar esquema y actualizar índices</button>
                </form>
            </div>
        <?php else: ?>
            <div class="card" style="border-color: rgba(255, 82, 82, 0.4);">
                <h2>⚠️ Error de Autenticación con PostgreSQL</h2>
                <div class="alert alert-err">
                    <strong>PostgreSQL respondió:</strong><br>
                    <?php echo htmlspecialchars($errorConexion ?? 'No se pudo conectar.'); ?>
                </div>

                <p style="font-size:0.85rem; color:var(--muted); margin-bottom:16px;">
                    El servidor de PostgreSQL está activo en <code><?php echo htmlspecialchars($cfg['DB_HOST'] . ':' . $cfg['DB_PORT']); ?></code>, pero la contraseña de <code>postgres</code> no coincide con la configurada en <code>.env</code>.
                </p>

                <form method="POST">
                    <input type="hidden" name="actualizar_env" value="1">
                    <div style="display:grid; grid-template-columns: 2fr 1fr; gap:10px;">
                        <div class="form-group">
                            <label>Host</label>
                            <input type="text" name="db_host" value="<?php echo htmlspecialchars($cfg['DB_HOST']); ?>" required>
                        </div>
                        <div class="form-group">
                            <label>Puerto</label>
                            <input type="text" name="db_port" value="<?php echo htmlspecialchars($cfg['DB_PORT']); ?>" required>
                        </div>
                    </div>
                    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px;">
                        <div class="form-group">
                            <label>Base de Datos</label>
                            <input type="text" name="db_name" value="<?php echo htmlspecialchars($cfg['DB_NAME']); ?>" required>
                        </div>
                        <div class="form-group">
                            <label>Usuario PostgreSQL</label>
                            <input type="text" name="db_user" value="<?php echo htmlspecialchars($cfg['DB_USER']); ?>" required>
                        </div>
                    </div>
                    <div class="form-group">
                        <label>Contraseña del Usuario PostgreSQL</label>
                        <input type="password" name="db_pass" value="<?php echo htmlspecialchars($cfg['DB_PASS']); ?>" placeholder="Escribe la clave que pusiste al instalar PostgreSQL" required>
                    </div>

                    <button type="submit" class="btn">💾 PROBAR Y GUARDAR CONTRASEÑA</button>
                </form>
            </div>
        <?php endif; ?>
    </div>
</body>
</html>

