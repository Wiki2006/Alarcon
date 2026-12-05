<?php
/**
 * AUTENTICACIÓN — ALARCÓN SEGURIDAD
 * Protege las páginas internas: requiere sesión activa,
 * aplica timeout de inactividad y valida el cierre de sesión.
 */

require_once __DIR__ . '/security.php';
secure_session_start();

if (isset($_GET['logout'])) {
    // Cierre de sesión protegido con token CSRF
    $tk = $_GET['csrf'] ?? '';
    if (!empty($_SESSION['csrf_token']) && hash_equals($_SESSION['csrf_token'], $tk)) {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
        }
        session_destroy();
    }
    header("Location: ../index.php");
    exit;
}

if (!isset($_SESSION['analista'])) {
    header("Location: ../index.php");
    exit;
}

enforce_session_timeout(SESSION_TIMEOUT_MIN);
