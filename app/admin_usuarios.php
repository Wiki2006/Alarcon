<?php
/**
 * GESTIÓN DE ANALISTAS — ALARCÓN SEGURIDAD (solo administrador)
 */
require_once '../includes/security.php';
secure_session_start();
require_once '../Conexion/db.php';
require_once '../includes/auth.php';
security_headers();

if (!isset($_SESSION['analista']) || ($_SESSION['rol'] ?? '') !== 'admin') {
    header("Location: control.php");
    exit;
}

$mensaje = "";
$tipo_mensaje = "ok";
$informe_importacion = null;

if (!empty($_SESSION['mensaje_importacion'])) {
    $mensaje = $_SESSION['mensaje_importacion'];
    $tipo_mensaje = "ok";
    unset($_SESSION['mensaje_importacion']);
}

if (!empty($_SESSION['informe_importacion'])) {
    $informe_importacion = $_SESSION['informe_importacion'];
    unset($_SESSION['informe_importacion']);
}

// AGREGAR PERSONA
if (isset($_POST['agregar_persona'])) {
    if (!csrf_verify()) {
        $mensaje = "Token de seguridad inválido. Recarga la página.";
        $tipo_mensaje = "err";
    } else {
        $nombre = trim($_POST['nuevo_nombre'] ?? '');
        $cedula = trim($_POST['nuevo_cedula'] ?? '');
        $tipo = trim($_POST['nuevo_tipo'] ?? '');
        $empresa = trim($_POST['nuevo_empresa'] ?? '');

        if ($nombre !== '') {
            try {
                $nuevo_id = (int)$pdo->query("SELECT COALESCE(MAX(id), 0) + 1 FROM asistencias")->fetchColumn();
                $stmt = $pdo->prepare("INSERT INTO asistencias (id, nombre, cedula, estado, analista, tipo, empresa) VALUES (?, ?, ?, '', ?, ?, ?)");
                $stmt->execute([$nuevo_id, $nombre, $cedula, $_SESSION['analista'] ?? '', $tipo, $empresa]);
                $mensaje = "Persona agregada correctamente (ID: " . (int)$nuevo_id . ")";
            } catch (Exception $e) {
                $mensaje = "Error al agregar: " . $e->getMessage();
                $tipo_mensaje = "err";
            }
        } else {
            $mensaje = "El nombre es obligatorio.";
            $tipo_mensaje = "err";
        }
    }
}

// IMPORTAR EXCEL / CSV (multi-hoja)
if (isset($_POST['importar_csv'])) {
    require_once '../includes/importador.php';
    if (!isset($_FILES['csv_file']) || $_FILES['csv_file']['error'] == UPLOAD_ERR_NO_FILE) {
        $mensaje = "Selecciona un archivo Excel (.xlsx) o CSV para importar.";
        $tipo_mensaje = "err";
    } elseif ($_FILES['csv_file']['error'] != 0) {
        $mensaje = "Error al subir el archivo (código " . (int)$_FILES['csv_file']['error'] . "). Verifica que no supere el tamaño permitido.";
        $tipo_mensaje = "err";
    } elseif (!csrf_verify()) {
        $mensaje = "Token de seguridad inválido. Recarga la página.";
        $tipo_mensaje = "err";
    } else {
        $archivo_temporal = $_FILES['csv_file']['tmp_name'];
        $nombre_archivo = $_FILES['csv_file']['name'];

        if (!imp_validar_extension($nombre_archivo)) {
            $mensaje = "Formato no soportado. Sube un archivo .xlsx (varias hojas) o .csv";
            $tipo_mensaje = "err";
        } else {
            try {
                $datos = imp_leer_archivo($archivo_temporal);
                $informe_importacion = imp_procesar_importacion($datos['hojas'], $pdo, $_SESSION['analista'] ?? '', $datos['formato'] ?? 'xlsx');
                $t = $informe_importacion['totales'];
                $mensaje = "Importación completada: $t[nuevos] nuevos, $t[actualizados] actualizados, $t[errores] errores en $t[hojas] hoja(s).";
            } catch (Exception $e) {
                $mensaje = "Error de importación: " . $e->getMessage();
                $tipo_mensaje = "err";
            }
        }
    }
}

// CREAR USUARIO
if (isset($_POST['crear_usuario'])) {
    if (!csrf_verify()) {
        $mensaje = "Token de seguridad inválido. Recarga la página.";
        $tipo_mensaje = "err";
    } else {
        $user = trim($_POST['username'] ?? '');
        $pass = (string)($_POST['password'] ?? '');
        $nombre = trim($_POST['nombre_completo'] ?? '');
        $rol = in_array($_POST['rol'] ?? '', ['admin', 'analista', 'stack'], true) ? $_POST['rol'] : 'analista';

        $pw_check = validar_password($pass);
        if ($user === '') {
            $mensaje = "El usuario es obligatorio.";
            $tipo_mensaje = "err";
        } elseif ($pw_check !== true) {
            $mensaje = $pw_check;
            $tipo_mensaje = "err";
        } else {
            try {
                $stmt = $pdo->prepare("INSERT INTO usuarios (username, password, nombre_completo, rol) VALUES (?, ?, ?, ?)");
                $stmt->execute([$user, password_hash($pass, PASSWORD_DEFAULT), $nombre, $rol]);
                $mensaje = "Usuario '$user' creado (rol: $rol)";
            } catch (Exception $e) {
                $mensaje = "Error: El usuario ya existe";
                $tipo_mensaje = "err";
            }
        }
    }
}

// ELIMINAR USUARIO (POST con CSRF)
if (isset($_POST['eliminar_id'])) {
    if (!csrf_verify()) {
        $mensaje = "Token de seguridad inválido.";
        $tipo_mensaje = "err";
    } else {
        $stmt = $pdo->prepare("DELETE FROM usuarios WHERE id = ? AND rol != 'admin'");
        $stmt->execute([(int)$_POST['eliminar_id']]);
        $mensaje = "Analista eliminado.";
    }
}

// LIMPIAR BASE DE DATOS
if (isset($_POST['limpiar_asistencias'])) {
    if (!csrf_verify()) {
        $mensaje = "Token de seguridad inválido.";
        $tipo_mensaje = "err";
    } else {
        try {
            $pdo->exec("TRUNCATE TABLE asistencias CASCADE");
            $mensaje = "Base de datos limpiada correctamente.";
        } catch (Exception $e) {
            $mensaje = "Error: " . $e->getMessage();
            $tipo_mensaje = "err";
        }
    }
}

$usuarios = $pdo->query("SELECT * FROM usuarios ORDER BY id DESC")->fetchAll();
$count = $pdo->query("SELECT COUNT(*) FROM asistencias")->fetchColumn();
?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Gestión de Analistas | Alarcón</title>
    <meta name="theme-color" content="#e77e01">
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <link rel="stylesheet" href="../Estilos/style1.css">
    <style>
        .admin-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
            gap: var(--gap);
            margin-bottom: 6px;
        }
        .admin-grid .card { margin-bottom: 0; }
        .role-badge-admin { background: var(--brand-soft); color: var(--brand-300); border: 1px solid rgba(231, 126, 1, 0.35); }
        .danger-stats {
            display: flex; justify-content: space-between; align-items: center;
            gap: 12px; flex-wrap: wrap; margin-bottom: 16px;
        }
        .danger-warn { color: rgba(255, 85, 85, 0.85); font-size: 0.8rem; margin: 0 0 16px; }
        .metric-chip { border: 1px solid var(--border); }
        .table .btn { white-space: nowrap; }
        @media (max-width: 768px) {
            .admin-grid { grid-template-columns: 1fr; }
        }
    </style>
</head>
<body>
    <div class="noise-overlay"></div>
    <div class="ambient-mesh"></div>

    <div class="shell shell-wide">
        <header class="topbar">
            <div class="topbar-brand">
                <div class="topbar-logo"></div>
                <div>
                    <h1 class="topbar-title">GESTIÓN DE ANALISTAS</h1>
                    <span class="topbar-subtitle">Control de acceso · Privilegios de administrador</span>
                </div>
            </div>
            <div class="topbar-actions">
                <span class="badge badge-brand"><i class="pulse-dot" style="display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--brand);box-shadow:0 0 8px var(--brand);animation:blink 1.6s infinite;"></i> Modo admin</span>
                <a href="health.php" class="btn btn-ghost" title="Diagnostico de salud">HEALTH</a>
                <a href="security_log.php" class="btn btn-ghost" title="Eventos de seguridad">SEC LOG</a>
                <a href="backup_db.php" class="btn btn-ghost" title="Descargar respaldo SQL">💾 BACKUP BD</a>
                <a href="export_xlsx.php" class="btn btn-ghost" title="Exportar asistencias a Excel (XLSX)">📊 XLSX</a>
                <a href="control.php?export=completo" class="btn btn-ghost">
                    <svg fill="currentColor" viewBox="0 0 24 24" width="14" height="14"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"></path></svg>
                    EXPORTAR TODO
                </a>
                <a href="control.php" class="btn btn-brand">← VOLVER</a>
            </div>
        </header>

        <?php if ($mensaje): ?>
            <div class="alert <?php echo $tipo_mensaje === 'ok' ? 'alert-ok' : 'alert-err'; ?>">
                <?php echo htmlspecialchars($mensaje, ENT_QUOTES, 'UTF-8'); ?>
            </div>
        <?php endif; ?>

        <?php if ($informe_importacion): ?>
            <?php $t = $informe_importacion['totales']; ?>
            <div class="card card-accent-success" style="border-color: rgba(0, 230, 160, 0.35);">
                <div class="danger-stats" style="align-items:center;">
                    <h2 class="card-title" style="margin:0;">📊 MÉTRICA DE IMPORTACIÓN</h2>
                    <span class="badge badge-success"><?php echo (int)$t['hojas']; ?> HOJAS · <?php echo (int)$t['filas']; ?> FILAS</span>
                </div>
                <div class="admin-grid" style="grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 14px 0;">
                    <div class="metric-chip" style="background: rgba(0,230,160,0.08); border:1px solid rgba(0,230,160,0.3); border-radius:10px; padding:12px; text-align:center;">
                        <b style="display:block; font-size:1.5rem; color:var(--success);"><?php echo (int)$t['nuevos']; ?></b>
                        <span style="font-size:0.65rem; letter-spacing:0.12em; color:var(--text-muted);">NUEVOS</span>
                    </div>
                    <div class="metric-chip" style="background: rgba(0,150,255,0.08); border:1px solid rgba(0,150,255,0.3); border-radius:10px; padding:12px; text-align:center;">
                        <b style="display:block; font-size:1.5rem; color:#00b4ff;"><?php echo (int)$t['actualizados']; ?></b>
                        <span style="font-size:0.65rem; letter-spacing:0.12em; color:var(--text-muted);">ACTUALIZADOS</span>
                    </div>
                    <div class="metric-chip" style="background: rgba(255,202,40,0.08); border:1px solid rgba(255,202,40,0.3); border-radius:10px; padding:12px; text-align:center;">
                        <b style="display:block; font-size:1.5rem; color:var(--warning);"><?php echo (int)$t['omitidos']; ?></b>
                        <span style="font-size:0.65rem; letter-spacing:0.12em; color:var(--text-muted);">OMITIDOS</span>
                    </div>
                    <div class="metric-chip" style="background: rgba(255,85,85,0.08); border:1px solid rgba(255,85,85,0.3); border-radius:10px; padding:12px; text-align:center;">
                        <b style="display:block; font-size:1.5rem; color:var(--danger);"><?php echo (int)$t['errores']; ?></b>
                        <span style="font-size:0.65rem; letter-spacing:0.12em; color:var(--text-muted);">ERRORES</span>
                    </div>
                    <div class="metric-chip" style="background: rgba(189,147,249,0.08); border:1px solid rgba(189,147,249,0.3); border-radius:10px; padding:12px; text-align:center;">
                        <b style="display:block; font-size:1.5rem; color:#bd93f9;"><?php echo (int)$t['con_mesa']; ?></b>
                        <span style="font-size:0.65rem; letter-spacing:0.12em; color:var(--text-muted);">CON MESA</span>
                    </div>
                    <div class="metric-chip" style="background: rgba(255,183,77,0.08); border:1px solid rgba(255,183,77,0.3); border-radius:10px; padding:12px; text-align:center;">
                        <b style="display:block; font-size:1.5rem; color:#ffb74d;"><?php echo (int)$t['con_observacion']; ?></b>
                        <span style="font-size:0.65rem; letter-spacing:0.12em; color:var(--text-muted);">CON OBSERVACIÓN</span>
                    </div>
                    <div class="metric-chip" style="background: rgba(0,255,242,0.08); border:1px solid rgba(0,255,242,0.3); border-radius:10px; padding:12px; text-align:center;">
                        <b style="display:block; font-size:1.5rem; color:#00f2ff;"><?php echo (int)$t['con_condicion']; ?></b>
                        <span style="font-size:0.65rem; letter-spacing:0.12em; color:var(--text-muted);">CON CONDICIÓN</span>
                    </div>
                </div>

                <h3 style="font-size:0.85rem; letter-spacing:0.14em; color:var(--brand); margin:6px 0 12px;">DETALLE POR HOJA (PARTE)</h3>
                <div class="table-shell" style="margin-bottom:0;">
                    <table class="table">
                        <thead>
                            <tr>
                                <th>Hoja</th>
                                <th>Filas</th>
                                <th>Nuevos</th>
                                <th>Actualizados</th>
                                <th>Omitidos</th>
                                <th>Errores</th>
                                <th>Con mesa</th>
                                <th>Con condición</th>
                                <th>Columnas detectadas</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach ($informe_importacion['hojas'] as $h): ?>
                                <tr>
                                    <td style="font-weight:800; color:var(--brand);"><?php echo htmlspecialchars($h['hoja'], ENT_QUOTES, 'UTF-8'); ?></td>
                                    <td><b><?php echo (int)$h['filas']; ?></b></td>
                                    <td style="color:var(--success);"><?php echo (int)$h['nuevos']; ?></td>
                                    <td style="color:#00b4ff;"><?php echo (int)$h['actualizados']; ?></td>
                                    <td style="color:var(--warning);"><?php echo (int)$h['omitidos']; ?></td>
                                    <td style="color:var(--danger);"><?php echo (int)$h['errores']; ?></td>
                                    <td><?php echo (int)$h['con_mesa']; ?></td>
                                    <td style="color:#00f2ff;"><?php echo (int)$h['con_condicion']; ?></td>
                                    <td>
                                        <?php foreach ($h['columnas'] as $col): ?>
                                            <span class="badge badge-muted" style="margin-right:4px;"><?php echo strtoupper(htmlspecialchars($col)); ?></span>
                                        <?php endforeach; ?>
                                        <?php if (empty($h['columnas'])): ?>
                                            <span style="color:var(--danger); font-size:0.7rem;">SIN CABECERA DETECTADA</span>
                                        <?php endif; ?>
                                    </td>
                                </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
                <p style="font-size:0.7rem; color:var(--text-muted); margin:10px 0 0;">
                    💡 El nombre de cada hoja se convierte en su <b>parte/categoría</b>. La columna <b>Tipo/Rol/Condición</b> de cada hoja se guarda como condición (invitado, graduando, dueño, profesor...). Se conserva el estado de asistencia si la hoja no trae columna de estado.
                </p>
            </div>
        <?php endif; ?>

        <div class="admin-grid">
            <!-- AGREGAR PERSONA -->
            <div class="card card-accent-success">
                <h2 class="card-title">➕ AGREGAR PERSONA</h2>
                <p class="card-desc">Registra una nueva persona en la base de datos.</p>
                <form method="POST">
                    <?php echo csrf_field(); ?>
                    <div class="form-grid">
                        <div class="field">
                            <label>ID (Automático)</label>
                            <input type="text" class="input" value="AUTO" readonly>
                        </div>
                        <div class="field">
                            <label>Nombre *</label>
                            <input type="text" class="input" name="nuevo_nombre" placeholder="Juan Pérez" required maxlength="120">
                        </div>
                        <div class="field">
                            <label>Cédula</label>
                            <input type="text" class="input" name="nuevo_cedula" placeholder="12345678" maxlength="20">
                        </div>
                        <div class="field">
                            <label>Empresa</label>
                            <input type="text" class="input" name="nuevo_empresa" placeholder="Empresa / Institución" maxlength="150">
                        </div>
                        <div class="field">
                            <label>Tipo *</label>
                            <input type="text" class="input" name="nuevo_tipo" placeholder="VIP" required maxlength="60">
                        </div>
                    </div>
                    <button type="submit" name="agregar_persona" class="btn btn-success">✨ AGREGAR</button>
                </form>
            </div>

            <!-- IMPORTAR EXCEL / CSV -->
            <div class="card">
                <h2 class="card-title">📥 IMPORTAR EXCEL MULTI-HOJA</h2>
                <p class="card-desc">Sube un archivo <b>.xlsx</b> (con varias hojas/partes) o <b>.csv</b>. Cada hoja se convierte en una categoría y las columnas <b>N, Nombre, Cédula, Empresa, Mesa, Observación, Tipo/Condición y cualquier otra columna adicional</b> se detectan y registran automáticamente.</p>
                <form method="POST" enctype="multipart/form-data">
                    <?php echo csrf_field(); ?>
                    <div class="file-row">
                        <input type="file" class="file-input" name="csv_file" accept=".xlsx,.csv" required>
                        <button type="submit" name="importar_csv" class="btn btn-brand">📊 IMPORTAR</button>
                    </div>
                    <p style="font-size:0.62rem; color:var(--text-muted); margin:10px 0 0; letter-spacing:0.05em;">
                        SÓLO SE IMPORTAN LAS COLUMNAS PRESENTES EN EL LIBRO.
                    </p>
                </form>
            </div>

            <!-- CREAR USUARIO -->
            <div class="card">
                <h2 class="card-title">👤 CREAR ANALISTA</h2>
                <p class="card-desc">Mínimo 8 caracteres, con letras y números.</p>
                <form method="POST">
                    <?php echo csrf_field(); ?>
                    <div class="form-grid">
                        <div class="field">
                            <label>Usuario *</label>
                            <input type="text" class="input" name="username" required minlength="3" maxlength="40" placeholder="ej. LEMM">
                        </div>
                        <div class="field">
                            <label>Contraseña *</label>
                            <input type="password" class="input" name="password" required minlength="8" autocomplete="new-password">
                        </div>
                        <div class="field">
                            <label>Nombre</label>
                            <input type="text" class="input" name="nombre_completo" maxlength="120">
                        </div>
                        <div class="field">
                            <label>Rol</label>
                            <select name="rol" class="select">
                                <option value="analista">Analista</option>
                                <option value="admin">Administrador</option>
                                <option value="stack">Solo lectura</option>
                            </select>
                        </div>
                    </div>
                    <button type="submit" name="crear_usuario" class="btn btn-brand">REGISTRAR</button>
                </form>
            </div>
        </div>

        <h2 class="section-title">ANALISTAS REGISTRADOS</h2>
        <div class="table-shell">
            <table class="table">
                <thead>
                    <tr><th>Usuario</th><th>Nombre</th><th>Rol</th><th style="width:130px;">Acción</th></tr>
                </thead>
                <tbody>
                    <?php foreach ($usuarios as $u): ?>
                        <tr>
                            <td style="font-weight: 800;"><?php echo htmlspecialchars($u['username'], ENT_QUOTES, 'UTF-8'); ?></td>
                            <td><?php echo htmlspecialchars($u['nombre_completo'] ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?></td>
                            <td>
                                <?php if (($u['rol'] ?? '') === 'admin'): ?>
                                    <span class="badge role-badge-admin">ADMIN</span>
                                <?php elseif (($u['rol'] ?? '') === 'stack'): ?>
                                    <span class="badge badge-muted">SOLO LECTURA</span>
                                <?php else: ?>
                                    <span class="badge badge-success">ANALISTA</span>
                                <?php endif; ?>
                            </td>
                            <td>
                                <?php if (($u['rol'] ?? '') !== 'admin'): ?>
                                    <form method="POST" onsubmit="return confirm('¿Eliminar a este analista? Esta acción no se puede deshacer.')" style="margin:0;">
                                        <?php echo csrf_field(); ?>
                                        <input type="hidden" name="eliminar_id" value="<?php echo (int)$u['id']; ?>">
                                        <button type="submit" class="btn btn-del-ghost btn-sm">🗑 ELIMINAR</button>
                                    </form>
                                <?php else: ?>
                                    <span style="opacity: 0.35; font-size: 0.62rem; font-weight: 800; letter-spacing: 0.1em;">🔒 PROTEGIDO</span>
                                <?php endif; ?>
                            </td>
                        </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        </div>

        <!-- ZONA DE PELIGRO -->
        <div class="card card-accent-danger">
            <div class="danger-stats">
                <h2 class="card-title" style="margin:0;">⚠️ ZONA DE PELIGRO</h2>
                <span class="badge badge-danger">📊 Registros: <strong><?php echo (int)$count; ?></strong></span>
            </div>
            <p class="danger-warn"><strong>ADVERTENCIA:</strong> Esto eliminará TODOS los registros de asistencia permanentemente.</p>
            <form method="POST" onsubmit="return confirm('⚠️ ¿ESTÁS SEGURO? Se borrará toda la base de datos de asistencias.')">
                <?php echo csrf_field(); ?>
                <button type="submit" name="limpiar_asistencias" class="btn btn-danger">🗑️ ELIMINAR TODO</button>
            </form>
        </div>

        <footer class="page-footer">
            <span>ALARCÓNSEGURIDAD © 2026 — Sistema de control de acceso</span>
            <span>ADMIN: <b><?php echo htmlspecialchars($_SESSION['analista'] ?? '', ENT_QUOTES, 'UTF-8'); ?></b></span>
        </footer>
    </div>
</body>
</html>
