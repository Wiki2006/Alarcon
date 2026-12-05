-- ============================================================
-- ALARCÓN SEGURIDAD — Tabla anti fuerza bruta
-- Se crea automáticamente la primera vez si no existe.
-- Registra intentos fallidos de login por dirección IP.
-- ============================================================

CREATE TABLE IF NOT EXISTS login_attempts (
    ip TEXT PRIMARY KEY,
    intentos INT NOT NULL DEFAULT 0,
    ultimo BIGINT NOT NULL DEFAULT 0
);
