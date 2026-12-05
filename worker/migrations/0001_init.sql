-- ============================================================
-- ALARCÓN SEGURIDAD — Esquema D1 (SQLite)
-- Migrado desde PostgreSQL. Conserva los IDs de asistencias
-- porque el token QR es un HMAC del ID.
-- ============================================================

PRAGMA foreign_keys = ON;

-- 1. ASISTENCIAS -------------------------------------------------
CREATE TABLE IF NOT EXISTS asistencias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    cedula TEXT DEFAULT '',
    estado TEXT DEFAULT '' CHECK (estado IN ('SI', '')),
    analista TEXT DEFAULT '',
    tipo TEXT DEFAULT '',
    mesa TEXT DEFAULT '',
    empresa TEXT DEFAULT '',
    observacion TEXT DEFAULT '',
    condicion TEXT DEFAULT '',
    extra TEXT DEFAULT '',
    -- Fechas en hora local del sistema (APP_TIMEZONE) para que coincidan
    -- con lo que ve el operador. sync_epoch se usa para el polling incremental.
    fecha_registro TEXT DEFAULT (datetime('now')),
    fecha_actualizacion TEXT DEFAULT (datetime('now')),
    sync_epoch INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_asistencias_estado ON asistencias (estado);
CREATE INDEX IF NOT EXISTS idx_asistencias_tipo ON asistencias (tipo);
CREATE INDEX IF NOT EXISTS idx_asistencias_cedula ON asistencias (cedula);
CREATE INDEX IF NOT EXISTS idx_asistencias_empresa ON asistencias (empresa);
CREATE INDEX IF NOT EXISTS idx_asistencias_analista ON asistencias (analista);
CREATE INDEX IF NOT EXISTS idx_asistencias_mesa ON asistencias (mesa);
CREATE INDEX IF NOT EXISTS idx_asistencias_condicion ON asistencias (condicion);
CREATE INDEX IF NOT EXISTS idx_asistencias_tipo_estado ON asistencias (tipo, estado);
CREATE INDEX IF NOT EXISTS idx_asistencias_fecha_act ON asistencias (fecha_actualizacion);
CREATE INDEX IF NOT EXISTS idx_asistencias_sync ON asistencias (sync_epoch);
CREATE INDEX IF NOT EXISTS idx_asistencias_cedula_tipo ON asistencias (cedula, tipo);

-- 2. LOG DE ASISTENCIAS -----------------------------------------
CREATE TABLE IF NOT EXISTS asistencia_log (
    id_log INTEGER PRIMARY KEY AUTOINCREMENT,
    id_persona INTEGER NOT NULL,
    estado_anterior TEXT,
    estado_nuevo TEXT,
    analista TEXT,
    ip_address TEXT DEFAULT '',
    user_agent TEXT DEFAULT '',
    fecha_cambio TEXT DEFAULT (datetime('now')),
    CONSTRAINT fk_asistencia_log FOREIGN KEY (id_persona)
        REFERENCES asistencias(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_asistencia_log_fecha ON asistencia_log (fecha_cambio DESC);
CREATE INDEX IF NOT EXISTS idx_asistencia_log_persona ON asistencia_log (id_persona);
CREATE INDEX IF NOT EXISTS idx_asistencia_log_flujo ON asistencia_log (fecha_cambio, estado_nuevo);

-- 3. USUARIOS ----------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    nombre_completo TEXT DEFAULT '',
    rol TEXT NOT NULL DEFAULT 'analista',
    totp_secret TEXT,
    totp_enabled INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_usuarios_username ON usuarios (lower(username));

-- 4. ANTI FUERZA BRUTA -------------------------------------------
CREATE TABLE IF NOT EXISTS login_attempts (
    ip TEXT PRIMARY KEY,
    intentos INTEGER NOT NULL DEFAULT 0,
    ultimo INTEGER NOT NULL DEFAULT 0
);

-- 5. (Sin trigger) La aplicación fija fecha_actualizacion y sync_epoch
--    explícitamente en cada UPDATE para respetar la zona horaria local.

-- 6. VISTA DE RESUMEN --------------------------------------------
CREATE VIEW IF NOT EXISTS vista_resumen_asistencia AS
SELECT
    tipo,
    COUNT(*) AS total,
    SUM(CASE WHEN estado = 'SI' THEN 1 ELSE 0 END) AS presentes,
    SUM(CASE WHEN estado = '' THEN 1 ELSE 0 END) AS faltantes,
    ROUND(
        (SUM(CASE WHEN estado = 'SI' THEN 1 ELSE 0 END) * 100.0) /
        NULLIF(COUNT(*), 0), 2
    ) AS porcentaje_asistencia
FROM asistencias
GROUP BY tipo
ORDER BY total DESC;

-- 7. EVENTOS DE SEGURIDAD ----------------------------------------
CREATE TABLE IF NOT EXISTS security_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fecha TEXT DEFAULT (datetime('now')),
    username TEXT DEFAULT '',
    ip TEXT DEFAULT '',
    evento TEXT NOT NULL,
    detalle TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_security_events_fecha ON security_events (fecha DESC);

-- 8. ALERTAS DE SEGURIDAD ----------------------------------------
CREATE TABLE IF NOT EXISTS security_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fecha TEXT DEFAULT (datetime('now')),
    nivel TEXT NOT NULL DEFAULT 'info',
    titulo TEXT NOT NULL,
    mensaje TEXT DEFAULT '',
    leido INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_security_alerts_leido ON security_alerts (leido);

-- 9. MANTENIMIENTO -----------------------------------------------
CREATE TABLE IF NOT EXISTS mantenimiento_sistema (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL UNIQUE,
    ultima_ejecucion TEXT,
    proxima_ejecucion TEXT,
    ultimo_resultado TEXT DEFAULT '',
    duracion_ms INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS mantenimiento_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ejecutado_en TEXT DEFAULT (datetime('now')),
    tarea TEXT NOT NULL,
    resultado TEXT DEFAULT '',
    duracion_ms INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_mantenimiento_log_fecha ON mantenimiento_log (ejecutado_en DESC);

INSERT INTO mantenimiento_sistema (nombre) VALUES ('auto_5dias')
    ON CONFLICT (nombre) DO NOTHING;

-- 10. IMPORTACIÓN ASISTIDA (datos temporales entre pasos) --------
-- El Worker es stateless; el archivo cargado se guarda aquí mientras
-- el administrador confirma el mapeo de columnas.
CREATE TABLE IF NOT EXISTS import_sessions (
    token TEXT PRIMARY KEY,
    usuario TEXT DEFAULT '',
    formato TEXT DEFAULT 'xlsx',
    nombre_archivo TEXT DEFAULT '',
    hojas TEXT DEFAULT '[]',
    creado TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_import_sessions_creado ON import_sessions (creado);

CREATE TABLE IF NOT EXISTS import_rows (
    token TEXT NOT NULL,
    hoja INTEGER NOT NULL,
    fila INTEGER NOT NULL,
    datos TEXT NOT NULL,
    PRIMARY KEY (token, hoja, fila)
);

CREATE TABLE IF NOT EXISTS import_reports (
    token TEXT PRIMARY KEY,
    usuario TEXT DEFAULT '',
    reporte TEXT NOT NULL,
    creado TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_import_reports_creado ON import_reports (creado);

-- 11. USUARIO ADMIN INICIAL --------------------------------------
-- Usuario: LEMM  ·  Clave: Lemm2024  (bcrypt compatible con PHP)
INSERT INTO usuarios (username, password, nombre_completo, rol)
VALUES ('LEMM', '$2y$10$yTj.v6NmM5MFhogTmJ.a5Oyv5yvtwDnBIEF/EbyhUHLAb1Qe/gM8S', 'Lemm Melendez', 'admin')
ON CONFLICT (username) DO NOTHING;
