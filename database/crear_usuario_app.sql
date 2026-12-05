-- ============================================
-- CREAR USUARIO ADMINISTRADOR - ALARCÓN
-- ============================================
-- Crea el analista LEMM con rol 'admin' en la tabla usuarios.
-- El rol se guarda en la base de datos: es quien decide los permisos.
-- Ejecutar en pgAdmin conectado a la base alarcon_db.
--
-- Credenciales de ingreso al panel:
--   Usuario: LEMM
--   Clave:   Lemm2024
--
-- Otros roles disponibles: 'analista' (marca asistencias) y 'stack' (solo lectura)

INSERT INTO usuarios (username, password, nombre_completo, rol)
VALUES ('LEMM', '$2y$10$yTj.v6NmM5MFhogTmJ.a5Oyv5yvtwDnBIEF/EbyhUHLAb1Qe/gM8S', 'Lemm Melendez', 'admin')
ON CONFLICT (username) DO UPDATE SET
    password = EXCLUDED.password,
    nombre_completo = EXCLUDED.nombre_completo,
    rol = EXCLUDED.rol;
