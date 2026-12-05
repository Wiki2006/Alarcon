-- ============================================================
-- LIMPIAR ASISTENCIAS (equivalente a TRUNCATE ... CASCADE)
-- Conserva usuarios y configuración de mantenimiento.
-- ============================================================
PRAGMA foreign_keys = ON;
DELETE FROM asistencia_log;
DELETE FROM asistencias;
DELETE FROM sqlite_sequence WHERE name IN ('asistencias', 'asistencia_log');
