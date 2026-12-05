-- ============================================
-- TABLA DE ASISTENCIAS - ALARCÓN SEGURIDAD
-- ============================================
-- Esta tabla almacena todos los registros de asistencia
-- migrados desde el archivo CSV para mejor rendimiento

CREATE TABLE IF NOT EXISTS asistencias (
    id INT PRIMARY KEY,
    nombre VARCHAR(255) NOT NULL,
    cedula VARCHAR(50) DEFAULT '',
    estado ENUM('SI', '') DEFAULT '',
    analista VARCHAR(100) DEFAULT '',
    tipo VARCHAR(100) DEFAULT '',
    mesa VARCHAR(50) DEFAULT '',
    empresa VARCHAR(255) DEFAULT '',
    observacion VARCHAR(500) DEFAULT '',
    condicion VARCHAR(100) DEFAULT '',
    extra TEXT,
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    -- Índices para consultas rápidas
    INDEX idx_estado (estado),
    INDEX idx_tipo (tipo),
    INDEX idx_cedula (cedula),
    INDEX idx_analista (analista),
    INDEX idx_mesa (mesa),
    INDEX idx_condicion (condicion)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Migración: agrega columnas en bases ya creadas
ALTER TABLE asistencias ADD COLUMN IF NOT EXISTS mesa VARCHAR(50) DEFAULT '';
ALTER TABLE asistencias ADD COLUMN IF NOT EXISTS empresa VARCHAR(255) DEFAULT '';
ALTER TABLE asistencias ADD COLUMN IF NOT EXISTS observacion VARCHAR(500) DEFAULT '';
ALTER TABLE asistencias ADD COLUMN IF NOT EXISTS condicion VARCHAR(100) DEFAULT '';
ALTER TABLE asistencias ADD COLUMN IF NOT EXISTS extra TEXT;

-- ============================================
-- TABLA DE LOG DE ASISTENCIAS (OPCIONAL)
-- ============================================
-- Registra cada cambio de estado para auditoría

CREATE TABLE IF NOT EXISTS asistencia_log (
    id_log INT AUTO_INCREMENT PRIMARY KEY,
    id_persona INT NOT NULL,
    estado_anterior VARCHAR(10),
    estado_nuevo VARCHAR(10),
    analista VARCHAR(100),
    fecha_cambio TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (id_persona) REFERENCES asistencias(id) ON DELETE CASCADE,
    INDEX idx_fecha (fecha_cambio),
    INDEX idx_persona (id_persona)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- VISTA DE RESUMEN DE ASISTENCIA
-- ============================================

CREATE OR REPLACE VIEW vista_resumen_asistencia AS
SELECT 
    tipo,
    COUNT(*) as total,
    SUM(CASE WHEN estado = 'SI' THEN 1 ELSE 0 END) as presentes,
    SUM(CASE WHEN estado = '' THEN 1 ELSE 0 END) as faltantes,
    ROUND((SUM(CASE WHEN estado = 'SI' THEN 1 ELSE 0 END) / COUNT(*)) * 100, 2) as porcentaje_asistencia
FROM asistencias
GROUP BY tipo
ORDER BY total DESC;

-- ============================================
-- PROCEDIMIENTO ALMACENADO: ACTUALIZAR ASISTENCIA
-- ============================================

DELIMITER //
CREATE PROCEDURE sp_actualizar_asistencia(
    IN p_id INT,
    IN p_accion VARCHAR(10),
    IN p_analista VARCHAR(100)
)
BEGIN
    DECLARE v_estado_anterior VARCHAR(10);
    DECLARE v_estado_nuevo VARCHAR(10);
    
    -- Obtener estado anterior
    SELECT estado INTO v_estado_anterior FROM asistencias WHERE id = p_id;
    
    -- Determinar nuevo estado
    IF p_accion = 'entrar' THEN
        SET v_estado_nuevo = 'SI';
    ELSE
        SET v_estado_nuevo = '';
    END IF;
    
    -- Actualizar registro
    UPDATE asistencias 
    SET estado = v_estado_nuevo, 
        analista = p_analista 
    WHERE id = p_id;
    
    -- Registrar en log
    INSERT INTO asistencia_log (id_persona, estado_anterior, estado_nuevo, analista)
    VALUES (p_id, v_estado_anterior, v_estado_nuevo, p_analista);
END//
DELIMITER ;
