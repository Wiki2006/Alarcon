<?php
// ============================================
// ALARCÓN SEGURIDAD — Conexión a Base de Datos
// Las credenciales se leen de .env (variables de entorno).
// Optimizado para alto rendimiento y baja latencia.
// ============================================

/**
 * Carga un archivo .env simple en las variables de entorno.
 * No requiere librerías externas (composer).
 */
function cargarEnv(string $ruta): void
{
    if (!file_exists($ruta) || !is_readable($ruta)) {
        return;
    }

    $lineas = file($ruta, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lineas as $linea) {
        $linea = trim($linea);
        if ($linea === '' || str_starts_with($linea, '#')) {
            continue;
        }
        if (!str_contains($linea, '=')) {
            continue;
        }

        [$clave, $valor] = explode('=', $linea, 2);
        $clave = trim($clave);
        $valor = trim($valor);

        // Quitar comillas rodeando el valor si las tiene
        $valor = trim($valor, '"\'');

        if (function_exists('putenv')) {
            putenv("$clave=$valor");
        }
        $_ENV[$clave] = $valor;
        $_SERVER[$clave] = $valor;
    }
}

// Cargar .env desde la raíz del proyecto (un nivel arriba de Conexion/)
$raiz = dirname(__DIR__);
cargarEnv("$raiz/.env");

$host = getenv('DB_HOST') ?: '127.0.0.1';
$port = getenv('DB_PORT') ?: '5432';
$db   = getenv('DB_NAME') ?: 'alarcon_db';
$user = getenv('DB_USER') ?: 'postgres';
$pass = getenv('DB_PASS');

if ($pass === null || $pass === '') {
    die('Error de configuración: faltan credenciales de la base de datos en el archivo .env.');
}

try {
    $dsn = "pgsql:host=$host;port=$port;dbname=$db";
    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false, // Prepared statements nativos seguros y rápidos
    ]);
} catch (PDOException $e) {
    // Si se accede en desarrollo local o por CLI, mostrar detalle para resolverlo fácilmente
    $esLocal = (php_sapi_name() === 'cli')
        || in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1', 'localhost'], true)
        || (getenv('APP_DEBUG') === 'true');

    if ($esLocal) {
        $msg = $e->getMessage();
        die("<h3>Error de conexión a la base de datos</h3>"
            . "<p><strong>Detalle:</strong> " . htmlspecialchars($msg, ENT_QUOTES, 'UTF-8') . "</p>"
            . "<p>Verifica que el servicio de PostgreSQL esté activo y las credenciales en <code>.env</code> sean correctas.</p>"
            . "<p><a href='/Registro/database/instalar_db.php'>👉 Clic aquí para diagnosticar / instalar la base de datos</a></p>");
    }

    die('Error de conexión a la base de datos. Revisa la configuración del servidor.');
}
?>
