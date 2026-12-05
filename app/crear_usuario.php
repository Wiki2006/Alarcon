<?php
/**
 * CREAR USUARIO — ALARCÓN SEGURIDAD
 * Página de alta de analistas. Solo accesible cuando no existe
 * ningún usuario (primer arranque) o desde una sesión de administrador.
 */
require_once '../includes/security.php';
secure_session_start();
require_once '../Conexion/db.php';
security_headers();

$mensaje = "";
$error = "";

$total_usuarios = (int)$pdo->query("SELECT COUNT(*) FROM usuarios")->fetchColumn();
$es_admin = ($_SESSION['rol'] ?? '') === 'admin';

// Protección: si ya hay usuarios, solo un admin puede entrar aquí
if ($total_usuarios > 0 && !$es_admin) {
    header("Location: ../index.php");
    exit;
}

if (isset($_POST['crear_usuario'])) {
    if (!csrf_verify()) {
        $error = "Token de seguridad inválido. Recarga la página.";
    } else {
        $user = trim($_POST['username'] ?? '');
        $pass = (string)($_POST['password'] ?? '');
        $pass2 = (string)($_POST['password2'] ?? '');
        $nombre = trim($_POST['nombre_completo'] ?? '');
        $rol = in_array($_POST['rol'] ?? '', ['admin', 'analista', 'stack'], true) ? $_POST['rol'] : 'analista';

        $pw_check = validar_password($pass);

        if (strlen($user) < 3) {
            $error = "El usuario debe tener al menos 3 caracteres.";
        } elseif ($pw_check !== true) {
            $error = $pw_check;
        } elseif ($pass !== $pass2) {
            $error = "Las contraseñas no coinciden.";
        } else {
            try {
                $stmt = $pdo->prepare("INSERT INTO usuarios (username, password, nombre_completo, rol) VALUES (?, ?, ?, ?)");
                $stmt->execute([$user, password_hash($pass, PASSWORD_DEFAULT), $nombre, $rol]);
                $mensaje = "Usuario '$user' creado correctamente (rol: $rol)";
                if ($rol === 'admin' && $total_usuarios == 0) {
                    $mensaje .= " — este es el administrador";
                }
            } catch (Exception $e) {
                $error = "Error: el usuario ya existe o los datos no son válidos.";
            }
        }
    }
}

$usuarios = $pdo->query("SELECT id, username, nombre_completo, rol FROM usuarios ORDER BY id DESC")->fetchAll();
?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Crear Usuario | Alarcón</title>
    <meta name="theme-color" content="#e77e01">
    <link rel="icon" type="image/png" href="../assets/img/alarcon_logo.png">
    <link rel="stylesheet" href="../Estilos/style1.css">
    <style>
        .shell-narrow { max-width: 680px; }
        .first-run {
            background: var(--warning-soft); border: 1px solid rgba(255, 202, 40, 0.35);
            color: var(--warning);
        }
        .role-name { font-size: 0.75rem; opacity: 0.6; text-transform: uppercase; letter-spacing: 0.08em; }
    </style>
</head>
<body>
    <div class="noise-overlay"></div>
    <div class="ambient-mesh"></div>

    <div class="shell shell-narrow">
        <header class="topbar">
            <div class="topbar-brand">
                <div class="topbar-logo"></div>
                <div>
                    <h1 class="topbar-title">CREAR USUARIO</h1>
                    <span class="topbar-subtitle">Gestión de analistas</span>
                </div>
            </div>
            <div class="topbar-actions">
                <a href="control.php" class="link-back">← Volver al panel</a>
            </div>
        </header>

        <?php if ($mensaje): ?><div class="alert alert-ok"><?php echo htmlspecialchars($mensaje, ENT_QUOTES, 'UTF-8'); ?></div><?php endif; ?>
        <?php if ($error): ?><div class="alert alert-err"><?php echo htmlspecialchars($error, ENT_QUOTES, 'UTF-8'); ?></div><?php endif; ?>

        <?php if ($total_usuarios == 0): ?>
            <div class="alert alert-warn first-run">
                <strong>PRIMER ACCESO:</strong> crea tu usuario y selecciona el rol <strong>Administrador</strong>.
                Una vez creado, esta página queda protegida.
            </div>
        <?php endif; ?>

        <div class="card">
            <h2 class="card-title">👤 NUEVO ANALISTA</h2>
            <p class="card-desc">El usuario podrá iniciar sesión en el panel con estas credenciales.</p>
            <form method="POST">
                <?php echo csrf_field(); ?>
                <div class="field">
                    <label>Usuario *</label>
                    <input type="text" class="input" name="username" required minlength="3" maxlength="40" placeholder="ej. LEMM">
                </div>
                <div class="field">
                    <label>Nombre completo</label>
                    <input type="text" class="input" name="nombre_completo" maxlength="120" placeholder="ej. Lemm Melendez">
                </div>
                <div class="field">
                    <label>Contraseña *</label>
                    <input type="password" class="input" name="password" required minlength="8" autocomplete="new-password" placeholder="Mínimo 8 caracteres, letras y números">
                </div>
                <div class="field">
                    <label>Confirmar contraseña *</label>
                    <input type="password" class="input" name="password2" required minlength="8" autocomplete="new-password">
                </div>
                <div class="field">
                    <label>Rol</label>
                    <select name="rol" class="select">
                        <option value="analista">Analista (marca asistencias)</option>
                        <option value="admin">Administrador (control total)</option>
                        <option value="stack">Solo lectura</option>
                    </select>
                </div>
                <button type="submit" name="crear_usuario" class="btn btn-brand btn-lg" style="width:100%;">CREAR USUARIO</button>
            </form>
        </div>

        <div class="card">
            <h2 class="card-title">📋 ANALISTAS REGISTRADOS</h2>
            <div class="table-shell" style="margin-bottom:0;">
                <table class="table">
                    <thead>
                        <tr><th>Usuario</th><th>Nombre</th><th>Rol</th></tr>
                    </thead>
                    <tbody>
                        <?php foreach ($usuarios as $u): ?>
                            <tr>
                                <td style="font-weight: 800;"><?php echo htmlspecialchars($u['username'], ENT_QUOTES, 'UTF-8'); ?></td>
                                <td><?php echo htmlspecialchars($u['nombre_completo'] ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?></td>
                                <td>
                                    <?php if (($u['rol'] ?? '') === 'admin'): ?>
                                        <span class="badge badge-brand">ADMIN</span>
                                    <?php elseif (($u['rol'] ?? '') === 'stack'): ?>
                                        <span class="badge badge-muted">SOLO LECTURA</span>
                                    <?php else: ?>
                                        <span class="badge badge-success">ANALISTA</span>
                                    <?php endif; ?>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        </div>

        <footer class="page-footer">
            <span>ALARCÓNSEGURIDAD © 2026 — Sistema de control de acceso</span>
        </footer>
    </div>
</body>
</html>
