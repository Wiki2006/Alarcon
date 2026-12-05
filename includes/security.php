<?php
/**
 * SEGURIDAD — ALARCÓN SEGURIDAD
 * Sesión segura, tokens CSRF, headers de seguridad,
 * protección anti brute-force por IP y política de contraseñas.
 */

define('SESSION_TIMEOUT_MIN', 60);

/**
 * 2FA desactivado por solicitud del usuario.
 */
if (!defined('ADMIN_2FA_REQUIRED')) {
    define('ADMIN_2FA_REQUIRED', false);
}

/**
 * Inicia la sesión con cookies seguras (HttpOnly, SameSite, Secure si HTTPS).
 */
function secure_session_start(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) return;

    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'secure'   => is_https(),
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_name('ALARCONSID');
    session_start();
}

/**
 * Detecta si la conexión actual usa HTTPS.
 */
function is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (int)($_SERVER['SERVER_PORT'] ?? 0) === 443;
}

/**
 * Emite los headers de seguridad en las páginas HTML.
 */
function security_headers(): void
{
    if (headers_sent()) return;

    header('X-Frame-Options: DENY');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(self), microphone=(), geolocation=()');
    header('Cross-Origin-Opener-Policy: same-origin');
    header("Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none';");

    if (is_https()) {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    }
}

/**
 * Genera (o reutiliza) el token CSRF de la sesión.
 */
function csrf_token(): string
{
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

/**
 * Devuelve el campo oculto del formulario con el token CSRF.
 */
function csrf_field(): string
{
    return '<input type="hidden" name="csrf_token" value="'
        . htmlspecialchars(csrf_token(), ENT_QUOTES, 'UTF-8') . '">';
}

/**
 * Verifica el token CSRF recibido (POST o GET).
 */
function csrf_verify(?string $token = null): bool
{
    $t = $token ?? ($_POST['csrf_token'] ?? ($_GET['csrf_token'] ?? ''));
    return !empty($_SESSION['csrf_token'])
        && is_string($t)
        && hash_equals($_SESSION['csrf_token'], $t);
}

/**
 * Expira la sesión tras un periodo de inactividad.
 */
function enforce_session_timeout(int $minutes = SESSION_TIMEOUT_MIN): void
{
    if (!isset($_SESSION['last_activity'])) {
        $_SESSION['last_activity'] = time();
        return;
    }
    if (time() - $_SESSION['last_activity'] > $minutes * 60) {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
        }
        session_destroy();
        header('Location: ../index.php');
        exit;
    }
    $_SESSION['last_activity'] = time();
}

/* ============================================================
   ANTI BRUTE-FORCE POR IP (tabla PostgreSQL)
   ============================================================ */

function attempts_ensure_table(PDO $pdo): bool
{
    static $ready = null;
    if ($ready !== null) return $ready;
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS login_attempts (
            ip TEXT PRIMARY KEY,
            intentos INT NOT NULL DEFAULT 0,
            ultimo BIGINT NOT NULL DEFAULT 0
        )");
        $ready = true;
    } catch (Exception $e) {
        error_log('Login attempts table: ' . $e->getMessage());
        $ready = false;
    }
    return $ready;
}

/**
 * Devuelve ['intentos' => n, 'ultimo' => ts] del IP dentro de la ventana,
 * o ['intentos' => 0, 'ultimo' => 0] si no hay registro/ventana vencida.
 * Devuelve null si la tabla no está disponible (se cae al límite por sesión).
 */
function bruteforce_get(PDO $pdo, string $ip, int $window = 30): ?array
{
    if (!attempts_ensure_table($pdo)) return null;
    try {
        $stmt = $pdo->prepare("SELECT intentos, ultimo FROM login_attempts WHERE ip = ?");
        $stmt->execute([$ip]);
        $r = $stmt->fetch();
        if (!$r) return ['intentos' => 0, 'ultimo' => 0];
        if (time() - (int)$r['ultimo'] > $window) return ['intentos' => 0, 'ultimo' => 0];
        return ['intentos' => (int)$r['intentos'], 'ultimo' => (int)$r['ultimo']];
    } catch (Exception $e) {
        error_log('Bruteforce get: ' . $e->getMessage());
        return null;
    }
}

function bruteforce_register(PDO $pdo, string $ip): void
{
    if (!attempts_ensure_table($pdo)) return;
    try {
        $now = time();
        $stmt = $pdo->prepare("INSERT INTO login_attempts (ip, intentos, ultimo)
            VALUES (?, 1, ?)
            ON CONFLICT (ip) DO UPDATE
            SET intentos = login_attempts.intentos + 1, ultimo = ?");
        $stmt->execute([$ip, $now, $now]);
    } catch (Exception $e) {
        error_log('Bruteforce register: ' . $e->getMessage());
    }
}

function bruteforce_clear(PDO $pdo, string $ip): void
{
    if (!attempts_ensure_table($pdo)) return;
    try {
        $stmt = $pdo->prepare("DELETE FROM login_attempts WHERE ip = ?");
        $stmt->execute([$ip]);
    } catch (Exception $e) {
        error_log('Bruteforce clear: ' . $e->getMessage());
    }
}

/* ============================================================
   POLÍTICA DE CONTRASEÑAS
   ============================================================ */

/**
 * Valida la fortaleza de una contraseña.
 * Devuelve true si es válida o un mensaje de error en caso contrario.
 */
function validar_password(string $pass)
{
    if (strlen($pass) < 8) {
        return "La contraseña debe tener al menos 8 caracteres.";
    }
    if (!preg_match('/[a-zA-Z]/', $pass)) {
        return "La contraseña debe incluir letras.";
    }
    if (!preg_match('/[0-9]/', $pass)) {
        return "La contraseña debe incluir al menos un número.";
    }
    return true;
}

/**
 * Registra eventos de seguridad en la base de datos.
 */
function log_security_event(PDO $pdo, string $username, string $ip, string $evento, string $detalle = ''): void {
    try {
        $pdo->prepare("INSERT INTO security_events (username, ip, evento, detalle) VALUES (?, ?, ?, ?)")
            ->execute([$username, $ip, $evento, mb_substr($detalle, 0, 500)]);
    } catch (Throwable $e) {
        error_log('Security event log failed: ' . $e->getMessage());
    }
}

/**
 * Crea una alerta de seguridad (dedupe basico dentro de la ultima hora).
 */
function security_alert_create(PDO $pdo, string $nivel, string $titulo, string $mensaje): void {
    try {
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM security_alerts WHERE titulo = ? AND fecha >= (CURRENT_TIMESTAMP - INTERVAL '1 hour') AND leido = FALSE");
        $stmt->execute([$titulo]);
        if ((int)$stmt->fetchColumn() > 0) {
            return;
        }
        $pdo->prepare("INSERT INTO security_alerts (nivel, titulo, mensaje) VALUES (?, ?, ?)")
            ->execute([$nivel, $titulo, mb_substr($mensaje, 0, 1000)]);
        $webhook = getenv('NOTIFY_WEBHOOK_URL');
        if (is_string($webhook) && $webhook !== '') {
            $ch = curl_init($webhook);
            if ($ch !== false) {
                curl_setopt($ch, CURLOPT_POST, true);
                curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode(['nivel'=>$nivel,'titulo'=>$titulo,'mensaje'=>$mensaje,'fecha'=>date('c')]));
                curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
                curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
                curl_setopt($ch, CURLOPT_TIMEOUT, 3);
                @curl_exec($ch);
                curl_close($ch);
            }
        }
    } catch (Throwable $e) {
        error_log('Security alert create failed: ' . $e->getMessage());
    }
}

/**
 * Evalua umbrales basicos y genera alertas si corresponde.
 */
function security_alerts_evaluate(PDO $pdo): void {
    try {
        $failed = (int)$pdo->query("SELECT COUNT(*) FROM security_events WHERE evento ILIKE '%fallido%' AND fecha >= (CURRENT_TIMESTAMP - INTERVAL '30 minutes')")->fetchColumn();
        if ($failed >= 5) {
            security_alert_create($pdo, 'warning', 'Multiples logins fallidos', "Se registraron {$failed} logins fallidos en los ultimos 30 minutos.");
        }
        $blocks = (int)$pdo->query("SELECT COUNT(*) FROM security_events WHERE evento ILIKE '%bloqueado%' AND fecha >= (CURRENT_TIMESTAMP - INTERVAL '15 minutes')")->fetchColumn();
        if ($blocks > 0) {
            security_alert_create($pdo, 'danger', 'Bloqueo por fuerza bruta', "Se registraron {$blocks} bloqueos en los ultimos 15 minutos.");
        }
        $mass = (int)$pdo->query("SELECT COUNT(*) FROM security_events WHERE evento ILIKE '%Marcado masivo%' AND fecha >= (CURRENT_TIMESTAMP - INTERVAL '1 hour')")->fetchColumn();
        if ($mass > 0) {
            security_alert_create($pdo, 'danger', 'Marcado masivo sospechoso', "Se supero el limite de marcados por minuto (eventos: {$mass}).");
        }
    } catch (Throwable $e) {
        error_log('Security alert evaluation failed: ' . $e->getMessage());
    }
}

function security_alerts_unread_count(PDO $pdo): int {
    try {
        return (int)$pdo->query("SELECT COUNT(*) FROM security_alerts WHERE leido = FALSE")->fetchColumn();
    } catch (Throwable $e) {
        return 0;
    }
}
