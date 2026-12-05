<?php
/**
 * ACCESO SEGURO — ALARCÓN SEGURIDAD
 */
require_once 'includes/security.php';
secure_session_start();
security_headers();
require_once 'Conexion/db.php';

$intentos_max = 5;
$bloqueo_tiempo = 30;
$error = "";
$ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';

if (isset($_SESSION['analista'])) {
    header("Location: app/control.php");
    exit;
}

if ($_SERVER['REQUEST_METHOD'] == 'POST') {
    // Honeypot anti-bots: los bots rellenan este campo oculto
    if (trim($_POST['website'] ?? '') !== '') {
        header("Location: index.php");
        exit;
    }

    if (!csrf_verify()) {
        $error = "Formulario expirado. Inténtalo de nuevo.";
    } else {
        $intentos_sesion = (int)($_SESSION['intentos'] ?? 0);
        $att_ip = bruteforce_get($pdo, $ip, $bloqueo_tiempo);
        $intentos_ip = $att_ip === null ? 0 : $att_ip['intentos'];
        $ultimo_ip = $att_ip === null ? 0 : $att_ip['ultimo'];

        $espera_sesion = max(0, ((int)($_SESSION['last_attempt'] ?? 0) + $bloqueo_tiempo) - time());
        $espera_ip = max(0, ($ultimo_ip + $bloqueo_tiempo) - time());

$user_input = trim((string)($_POST['username'] ?? ''));
        $bloqueado = ($intentos_sesion >= $intentos_max && $espera_sesion > 0)
            || ($intentos_ip >= $intentos_max && $espera_ip > 0);

        if ($bloqueado) {
            $error = "Demasiados intentos. Espere " . max($espera_sesion, $espera_ip) . " segundos.";
            log_security_event($pdo, $user_input, $ip, "Login bloqueado", "Demasiados intentos de acceso");
        } else {
            // user_input ya definido arriba
            $pass_input = (string)($_POST['password'] ?? '');

            if (!empty($user_input) && $pass_input !== '') {
                $stmt = $pdo->prepare("SELECT username, password, nombre_completo, rol FROM usuarios WHERE LOWER(username) = LOWER(?) LIMIT 1");
                $stmt->execute([$user_input]);
                $usuario = $stmt->fetch();
                $password_valid = false;

                if ($usuario) {
                    if (password_verify($pass_input, $usuario['password'])) {
                        $password_valid = true;
                    } elseif (strlen($usuario['password']) < 60 && $usuario['password'] === $pass_input) {
                        // Migración automática de contraseñas en texto plano a hash seguro
                        $password_valid = true;
                        $update_stmt = $pdo->prepare("UPDATE usuarios SET password = ? WHERE LOWER(username) = LOWER(?)");
                        $update_stmt->execute([password_hash($pass_input, PASSWORD_DEFAULT), $user_input]);
                        error_log("Contraseña migrada a hash para el usuario: " . $usuario['username']);
                    }
                }

                if ($password_valid) {
                    session_regenerate_id(true);
                    $_SESSION['analista'] = $usuario['username'];
                    $_SESSION['nombre_completo'] = $usuario['nombre_completo'];
                    $_SESSION['rol'] = $usuario['rol'] ?? 'analista';
                    $_SESSION['intentos'] = 0;
                    $_SESSION['last_attempt'] = 0;
                    $_SESSION['last_activity'] = time();
                    bruteforce_clear($pdo, $ip);
                    header("Location: app/control.php");
                    exit;
                } else {
                    $_SESSION['intentos'] = $intentos_sesion + 1;
                    log_security_event($pdo, $user_input, $ip, "Login fallido", "Credenciales invalidas");
                    $_SESSION['last_attempt'] = time();
                    bruteforce_register($pdo, $ip);
                    $intentos_sesion++;
                    $intentos_ip++;
                    $error = "Credenciales inválidas. Intento " . $intentos_sesion . "/$intentos_max";
                    if ($intentos_sesion >= $intentos_max || $intentos_ip >= $intentos_max) {
                        $error = "Acceso bloqueado temporalmente.";
                    }
                }
            } else {
                $error = "Ingrese usuario y contraseña.";
            }
        }
    }
}
?>
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Acceso Seguro | AlarcónSeguridad</title>
    <meta name="theme-color" content="#e77e01">
    <link rel="icon" type="image/png" href="assets/img/alarcon_logo.png">
    <link rel="stylesheet" href="Estilos/style1.css">
    <style>
        body, html { margin: 0; padding: 0; min-height: 100%; background: var(--bg-base); color: var(--text-main); font-family: var(--font-body); overflow-x: hidden; }

        /* ---------- ORBS FLOTANTES DE FONDO ---------- */
        .orb { position: fixed; border-radius: 50%; filter: blur(95px); z-index: 0; pointer-events: none; }
        .orb-1 { width: 520px; height: 520px; background: rgba(231, 126, 1, 0.14); top: -160px; right: -140px; animation: orbFloat 16s ease-in-out infinite alternate; }
        .orb-2 { width: 460px; height: 460px; background: rgba(174, 173, 179, 0.08); bottom: -180px; left: -160px; animation: orbFloat 20s ease-in-out infinite alternate-reverse; }
        .orb-3 { width: 320px; height: 320px; background: rgba(255, 160, 46, 0.07); top: 42%; left: 52%; animation: orbFloat 24s ease-in-out infinite alternate; }
        @keyframes orbFloat {
            0% { transform: translate(0, 0) scale(1); }
            100% { transform: translate(70px, -60px) scale(1.18); }
        }

        /* ---------- REJILLA TÉCNICA ---------- */
        .tech-grid {
            position: fixed; inset: 0; z-index: 1; pointer-events: none; opacity: 0.5;
            background-image:
                linear-gradient(rgba(255, 255, 255, 0.022) 1px, transparent 1px),
                linear-gradient(90deg, rgba(255, 255, 255, 0.022) 1px, transparent 1px);
            background-size: 56px 56px;
            mask-image: radial-gradient(circle at 50% 40%, #000 0%, transparent 75%);
            -webkit-mask-image: radial-gradient(circle at 50% 40%, #000 0%, transparent 75%);
        }

        .login-grid { position: relative; z-index: 10; display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); min-height: 100vh; }

        /* ---------- PANEL IZQUIERDO (MARCA) ---------- */
        .login-brand {
            display: flex; flex-direction: column; justify-content: space-between; gap: 44px;
            padding: clamp(28px, 5vw, 64px);
            border-right: 1px solid var(--border);
            position: relative;
            background: radial-gradient(circle at 18% 18%, rgba(231, 126, 1, 0.075) 0%, transparent 45%);
            overflow: hidden;
        }
        .brand-lockup { display: flex; gap: 26px; align-items: flex-start; animation: riseIn 0.9s cubic-bezier(0.16, 1, 0.3, 1) both; }
        .brand-logo {
            width: 80px; height: 80px; flex-shrink: 0; position: relative;
            border-radius: 50%; border: 2px solid var(--brand-300);
            background: #010101 url('assets/img/alarcon_logo.png') center/contain no-repeat;
            animation: logoBreath 4s ease-in-out infinite;
            box-shadow: inset 0 0 14px rgba(231, 126, 1, 0.25);
            z-index: 1;
        }
        @keyframes logoBreath { 0%, 100% { box-shadow: 0 0 20px var(--brand-glow), inset 0 0 12px rgba(231, 126, 1, 0.25); } 50% { box-shadow: 0 0 48px var(--brand-glow), inset 0 0 20px rgba(231, 126, 1, 0.4); } }

        .brand-kicker { display: block; font-size: 1.1rem; font-weight: 800; letter-spacing: 0.28em; color: var(--brand-300); text-transform: uppercase; margin-bottom: 10px; }
        .brand-badge {
            position: relative; display: inline-block; margin-top: 14px;
            padding: 16px 26px; border-radius: 14px;
            background: linear-gradient(160deg, rgba(255, 255, 255, 0.06), rgba(255, 255, 255, 0.02));
            border: 1px solid var(--border);
            box-shadow: 0 18px 50px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.07);
        }
        .brand-badge::before {
            content: ""; position: absolute; top: -2px; left: 50%; transform: translateX(-50%);
            width: 44px; height: 3px; border-radius: 2px;
            background: var(--brand); box-shadow: 0 0 14px var(--brand-glow);
        }
        .brand-name {
            font-family: var(--font-display);
            font-size: clamp(2.0rem, 4.0vw, 4.8rem);
            font-weight: 710; line-height: 1; margin: 0; color: #c9cbd1;
            letter-spacing: -0.02em;
            text-shadow: 0 0 26px rgba(255, 255, 255, 0.14);
            display: flex; flex-direction: column; align-items: flex-end;
        }
        .brand-name span {
            font-size: 0.35em; font-weight: 600; letter-spacing: 0.05em;
            color: #ffffff; margin-top: 0.35em;
            text-shadow: 0 0 18px rgba(255, 255, 255, 0.12);
        }
        .brand-slogan { color: var(--text-muted); font-size: 0.95rem; line-height: 1.75; max-width: 44ch; margin: 18px 0 0; }

        .brand-seal { display: flex; align-items: center; gap: 16px; animation: riseIn 0.9s 0.2s cubic-bezier(0.16, 1, 0.3, 1) both; }
        .seal-line { width: 56px; height: 2px; flex-shrink: 0; background: linear-gradient(90deg, var(--brand-300), transparent); }
        .seal-text { display: flex; flex-direction: column; gap: 3px; }
        .seal-text strong { font-family: var(--font-display); font-size: 0.78rem; letter-spacing: 0.2em; }
        .seal-text span { font-size: 0.6rem; letter-spacing: 0.24em; color: var(--silver); }

        .trust-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 16px; animation: riseIn 0.9s 0.35s cubic-bezier(0.16, 1, 0.3, 1) both; }
        .trust-list li { display: flex; align-items: center; gap: 12px; font-size: 0.85rem; color: var(--text-muted); font-weight: 600; }
        .trust-list li i {
            font-style: normal; color: var(--brand-300); font-size: 0.6rem;
            display: inline-flex; align-items: center; justify-content: center;
            width: 22px; height: 22px; flex-shrink: 0;
            border: 1px solid rgba(231, 126, 1, 0.3); border-radius: 6px;
            background: var(--brand-soft);
        }

        /* Chips flotantes decorativos */
        .float-chip {
            position: absolute; display: flex; align-items: center; gap: 8px;
            padding: 8px 14px; border-radius: 30px;
            background: rgba(7, 9, 13, 0.8);
            border: 1px solid var(--border);
            backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
            font-size: 0.62rem; font-weight: 800; letter-spacing: 0.14em;
            color: var(--silver); text-transform: uppercase;
            animation: floatY 5.5s ease-in-out infinite;
            z-index: 2; pointer-events: none;
        }
        .float-chip b { color: var(--success); }
        .chip-2 { bottom: 30%; right: 14%; animation-delay: -2.2s; }
        .chip-3 { top: 62%; right: 4%; animation-delay: -3.6s; }
        @keyframes floatY { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-14px); } }

        /* ---------- PANEL DERECHO (FORMULARIO) ---------- */
        .login-panel { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: clamp(24px, 5vw, 64px); position: relative; perspective: 1000px; }
        .login-card {
            position: relative; width: 100%; max-width: 440px;
            background: rgba(8, 10, 14, 0.9);
            backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px);
            border: 1px solid var(--border-strong);
            border-top: 3px solid var(--brand);
            border-radius: var(--r-lg);
            padding: clamp(28px, 4vw, 44px);
            box-shadow: var(--shadow-lift);
            overflow: hidden;
            transform-style: preserve-3d;
            transition: transform 0.25s ease-out, box-shadow 0.3s;
        }
        .login-card:hover { box-shadow: 0 30px 70px rgba(0, 0, 0, 0.6), 0 0 40px rgba(231, 126, 1, 0.07); }
        /* Resplandor que sigue al mouse */
        .login-card::after {
            content: ''; position: absolute; inset: 0; pointer-events: none;
            background: radial-gradient(360px circle at var(--mx, 50%) var(--my, 50%), rgba(231, 126, 1, 0.12), transparent 65%);
            opacity: 0; transition: opacity 0.4s;
        }
        .login-card:hover::after { opacity: 1; }

        .scanline { position: absolute; left: 0; width: 100%; height: 2px; background: linear-gradient(90deg, transparent, var(--brand-300), transparent); opacity: 0.25; animation: scan 5.5s linear infinite; pointer-events: none; }
        @keyframes scan { 0% { top: 0; } 100% { top: 100%; } }

        .pulse-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--brand-300); box-shadow: 0 0 10px var(--brand); animation: blink 1.6s infinite; }
        .login-card-head { margin-bottom: 28px; animation: riseIn 0.7s 0.1s cubic-bezier(0.16, 1, 0.3, 1) both; }
        .login-card-head .badge { margin-bottom: 16px; }
        .login-title { font-family: var(--font-display); font-size: clamp(1.5rem, 3.5vw, 2rem); font-weight: 600; margin: 0; letter-spacing: 0.02em; }
        .login-subtitle { display: block; font-size: 0.62rem; letter-spacing: 0.26em; color: var(--text-muted); font-weight: 700; margin: 8px 0 0; text-transform: uppercase; }

        form { animation: riseIn 0.7s 0.2s cubic-bezier(0.16, 1, 0.3, 1) both; }
        @keyframes riseIn { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }

        .login-field { position: relative; margin-bottom: 30px; }
        .login-field input {
            width: 100%; padding: 12px 42px 10px 0;
            background: transparent; border: none; border-bottom: 1px solid var(--border-strong);
            color: var(--text-main); font-size: 1.05rem;
            font-family: var(--font-body);
            outline: none; border-radius: 0;
            transition: border-color 0.3s;
        }
        .login-field label {
            position: absolute; top: 12px; left: 0;
            font-size: 0.82rem; color: var(--text-muted); font-weight: 600; letter-spacing: 0.06em;
            transition: 0.3s cubic-bezier(0.16, 1, 0.3, 1);
            pointer-events: none;
        }
        .login-field input:focus ~ label,
        .login-field input:valid ~ label { top: -14px; font-size: 0.6rem; letter-spacing: 0.2em; color: var(--brand-300); }
        .input-line { position: absolute; bottom: 0; left: 0; height: 2px; width: 0; background: linear-gradient(90deg, var(--brand-300), var(--brand-600)); transition: 0.45s cubic-bezier(0.16, 1, 0.3, 1); box-shadow: 0 0 12px rgba(231, 126, 1, 0.5); }
        .login-field input:focus ~ .input-line { width: 100%; }

        .eye-btn {
            position: absolute; right: 0; bottom: 9px;
            background: none; border: none; cursor: pointer;
            color: var(--text-muted); padding: 4px; opacity: 0.65;
            transition: color 0.25s, opacity 0.25s, transform 0.25s;
            display: flex;
        }
        .eye-btn:hover { color: var(--brand-300); opacity: 1; transform: scale(1.1); }

        .hp-field { position: absolute !important; left: -9999px !important; top: auto; width: 1px; height: 1px; opacity: 0; }

        /* Botón con barrido de brillo */
        .btn-shine { position: relative; overflow: hidden; }
        .btn-shine::before {
            content: ''; position: absolute; top: 0; left: -90%;
            width: 45%; height: 100%;
            background: linear-gradient(100deg, transparent, rgba(255, 255, 255, 0.55), transparent);
            transform: skewX(-20deg);
            animation: shine 3.4s ease-in-out infinite;
        }
        @keyframes shine { 0%, 60% { left: -90%; } 90%, 100% { left: 140%; } }

        .login-meta {
            margin-top: 26px; padding-top: 18px; border-top: 1px solid var(--border);
            display: flex; justify-content: center; align-items: center; gap: 12px;
            font-size: 0.55rem; letter-spacing: 0.2em; color: var(--text-muted);
            text-transform: uppercase; font-weight: 700;
            animation: riseIn 0.7s 0.3s cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .login-meta b { color: var(--success); font-weight: 800; }
        .meta-sep { opacity: 0.3; }
        .sys-author { position: fixed; bottom: 12px; right: 16px; font-size: 0.5rem; letter-spacing: 0.22em; opacity: 0.22; color: var(--text-main); z-index: 30; }

        /* ---------- RESPONSIVE ---------- */
        @media (max-width: 900px) {
            .login-grid { grid-template-columns: 1fr; }
            .login-brand {
                border-right: none; border-bottom: 1px solid var(--border);
                padding: 26px 20px 18px; gap: 18px;
                text-align: center; align-items: center;
            }
            .brand-lockup { flex-direction: column; align-items: center; gap: 14px; }
            .brand-logo { width: 64px; height: 64px; }
            .brand-name { font-size: 2.6rem; }
            .brand-badge { padding: 12px 18px; }
            .brand-slogan { margin-inline: auto; font-size: 0.85rem; }
            .trust-list { display: none; }
            .brand-seal { display: none; }
            .float-chip { display: none; }
            .login-panel { padding: 32px 16px 56px; }
            .login-card { max-width: 100%; }
        }
        @media (max-width: 480px) {
            .login-card { padding: 26px 18px; }
            .brand-name { font-size: 2.1rem; }
            .brand-badge { padding: 10px 14px; margin-top: 10px; }
            .brand-kicker { letter-spacing: 0.18em; }
            .login-meta { flex-wrap: wrap; gap: 8px; }
        }
    </style>
</head>
<body>
    <div class="noise-overlay"></div>
    <div class="ambient-mesh"></div>
    <div class="orb orb-1"></div>
    <div class="orb orb-2"></div>
    <div class="orb orb-3"></div>
    <div class="tech-grid"></div>

    <div class="login-grid">
        <section class="login-brand">
            <div class="brand-lockup">
                <div class="brand-logo"></div>
                <div>
                    <span class="brand-kicker">Sistema de Control de Acceso</span>
                    <div class="brand-badge">
                        <h1 class="brand-name">ALARCÓN<span>SEGURIDAD</span></h1>
                    </div>
                    <p class="brand-slogan">Seguridad y vigilancia para tus invitados. Plataforma de registro y monitoreo en tiempo real.</p>
                </div>
            </div>

            <div class="brand-seal">
                <span class="seal-line"></span>
                <div class="seal-text">
                    <strong>ESTACIÓN CENTRAL</strong>
                    <span>MONITOREO 24/7 · RED PRIVADA</span>
                </div>
            </div>

            <ul class="trust-list">
                <li><i>◆</i> Sesiones cifradas y protegidas</li>
                <li><i>◆</i> Sincronización en vivo multi-pantalla</li>
                <li><i>◆</i> Acceso restringido por roles</li>
                <li><i>◆</i> Protección contra ataques de fuerza bruta</li>
            </ul>

            <div class="float-chip chip-2">📡 SINCRONIZADO <b>99.9%</b></div>
            <div class="float-chip chip-3">🔒 CIFRADO TLS</div>
        </section>

        <main class="login-panel" id="login-panel">
            <div class="login-card" id="login-card">
                <div class="scanline"></div>
                <div class="login-card-head">
                    <span class="badge badge-brand"><i class="pulse-dot"></i> Acceso restringido</span>
                    <h2 class="login-title">AUTENTICACIÓN</h2>
                    <span class="login-subtitle">Sesión encriptada · Panel de operaciones</span>
                </div>

                <?php if ($error): ?>
                    <div class="alert alert-err" style="animation:none;"><?php echo htmlspecialchars($error, ENT_QUOTES, 'UTF-8'); ?></div>
                <?php endif; ?>

                <form method="POST" autocomplete="off">
                    <?php echo csrf_field(); ?>
                    <input type="text" name="website" value="" class="hp-field" tabindex="-1" autocomplete="off" aria-hidden="true">
                    <div class="login-field">
                        <input type="text" name="username" id="login-user" required autocomplete="username" autofocus>
                        <label for="login-user">ID ANALISTA</label>
                        <div class="input-line"></div>
                    </div>
                    <div class="login-field">
                        <input type="password" name="password" id="login-pass" required autocomplete="current-password">
                        <label for="login-pass">CLAVE DE ACCESO</label>
                        <button type="button" class="eye-btn" id="toggle-pass" aria-label="Mostrar contraseña" tabindex="-1">
                            <svg id="eye-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                                <circle cx="12" cy="12" r="3"></circle>
                            </svg>
                        </button>
                        <div class="input-line"></div>
                    </div>
                    <button type="submit" class="btn btn-brand btn-block btn-lg btn-shine">
                        <span>INICIAR PANEL</span>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"></path></svg>
                    </button>
                </form>

                <div class="login-meta">
                    <span>CONEXIÓN <b>HTTPS</b></span>
                    <span class="meta-sep">|</span>
                    <span>PROTECCIÓN <b>BRUTE-FORCE</b></span>
                </div>
            </div>
            <div class="sys-author">AUTHOR: LUIS MELENDEZ</div>
        </main>
    </div>

    <script>
        (function () {
            // ---- Mostrar / ocultar contraseña ----
            const pass = document.getElementById('login-pass');
            const toggle = document.getElementById('toggle-pass');
            if (pass && toggle) {
                toggle.addEventListener('click', () => {
                    const show = pass.type === 'password';
                    pass.type = show ? 'text' : 'password';
                    toggle.querySelector('svg').innerHTML = show
                        ? '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>'
                        : '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>';
                });
            }

            // ---- Tilt 3D interactivo con el mouse (solo punteros finos) ----
            const card = document.getElementById('login-card');
            const panel = document.getElementById('login-panel');
            if (card && panel && window.matchMedia('(hover: hover)').matches) {
                let raf = null;
                panel.addEventListener('mousemove', (e) => {
                    if (raf) return;
                    raf = requestAnimationFrame(() => {
                        raf = null;
                        const r = card.getBoundingClientRect();
                        const x = (e.clientX - r.left) / r.width - 0.5;
                        const y = (e.clientY - r.top) / r.height - 0.5;
                        card.style.transform = 'perspective(900px) rotateX(' + (-y * 5).toFixed(2) + 'deg) rotateY(' + (x * 5).toFixed(2) + 'deg)';
                        card.style.setProperty('--mx', ((x + 0.5) * 100) + '%');
                        card.style.setProperty('--my', ((y + 0.5) * 100) + '%');
                    });
                });
                panel.addEventListener('mouseleave', () => {
                    card.style.transform = '';
                });
            }

            // ---- Parpadeo del cursor de escritura en el subtítulo ----
            const subtitle = document.querySelector('.login-subtitle');
            if (subtitle) {
                const span = document.createElement('span');
                span.style.cssText = 'display:inline-block;width:8px;height:14px;background:var(--brand-300);margin-left:6px;vertical-align:middle;animation:blink 1s steps(1) infinite;';
                subtitle.appendChild(span);
            }
        })();
    </script>
</body>
</html>
