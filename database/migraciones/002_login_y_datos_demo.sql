-- =============================================================
-- 002: Usuarios de prueba con contraseña conocida + datos demo
--      para asistencias, permisos y auditoría de nómina.
-- Contraseña de TODAS las cuentas de prueba: Demo2026!
-- =============================================================
BEGIN;

-- 1. Contraseña conocida para los usuarios existentes
UPDATE usuarios
SET password_hash = '$2b$10$R0HGE5BX12F2xIE1yt3TfunymYcUPYfr9nvf/AxO61weeyREVlZr.';

-- 2. Usuario dueño del despacho (ve todas las empresas)
INSERT INTO usuarios (id_empresa, id_empleado, correo, password_hash, rol)
VALUES (NULL, NULL, 'despacho@nominadespacho.mx',
        '$2b$10$R0HGE5BX12F2xIE1yt3TfunymYcUPYfr9nvf/AxO61weeyREVlZr.', 'SUPER_ADMIN')
ON CONFLICT (correo) DO NOTHING;

-- 3. La contadora (Sofía) atiende a las dos empresas
INSERT INTO usuarios_empresas (id_usuario, id_empresa)
SELECT u.id_usuario, e.id_empresa
FROM usuarios u CROSS JOIN empresas e
WHERE u.rol = 'CONTADOR'
ON CONFLICT DO NOTHING;

-- 4. Asistencias de los días hábiles del 2 al 15 de octubre
--    Mariana (2) llega tarde los lunes y miércoles; Alejandro (3) falta el día 8.
INSERT INTO asistencias (id_empleado, fecha, hora_entrada, hora_salida, estatus, origen)
SELECT e.id,
       d::date,
       CASE WHEN e.id = 3 AND d::date = '2026-10-08' THEN NULL
            WHEN e.id = 2 AND EXTRACT(ISODOW FROM d) IN (1, 3) THEN TIME '09:18'
            ELSE TIME '08:55' + (e.id * INTERVAL '2 minutes') END,
       CASE WHEN e.id = 3 AND d::date = '2026-10-08' THEN NULL
            ELSE TIME '18:00' + (e.id * INTERVAL '3 minutes') END,
       CASE WHEN e.id = 3 AND d::date = '2026-10-08' THEN 'FALTA'
            WHEN e.id = 2 AND EXTRACT(ISODOW FROM d) IN (1, 3) THEN 'RETARDO'
            ELSE 'ASISTENCIA' END,
       'RELOJ'
FROM generate_series('2026-10-02'::date, '2026-10-15'::date, INTERVAL '1 day') d
CROSS JOIN (VALUES (1), (2), (3)) AS e(id)
WHERE EXTRACT(ISODOW FROM d) < 6
ON CONFLICT (id_empleado, fecha) DO NOTHING;

-- 5. Solicitudes pendientes para la bandeja de aprobación
INSERT INTO solicitudes_permisos (id_empleado, tipo, fecha_inicio, fecha_fin, estado_aprobacion)
SELECT 3, 'VACACIONES', '2026-12-21', '2026-12-31', 'PENDIENTE'
WHERE NOT EXISTS (SELECT 1 FROM solicitudes_permisos WHERE id_empleado = 3 AND fecha_inicio = '2026-12-21');
INSERT INTO solicitudes_permisos (id_empleado, tipo, fecha_inicio, fecha_fin, estado_aprobacion)
SELECT 2, 'PERMISO_GOCE', '2026-11-03', '2026-11-03', 'PENDIENTE'
WHERE NOT EXISTS (SELECT 1 FROM solicitudes_permisos WHERE id_empleado = 2 AND fecha_inicio = '2026-11-03');

-- 6. Quincena anterior (ya pagada) para tener historial de comparación
INSERT INTO nominas_cabecera (id_empresa, periodo_nombre, tipo_periodo, fecha_inicio, fecha_fin, fecha_pago, estatus)
SELECT v.id_empresa, 'Segunda Quincena Septiembre 2026', 'QUINCENAL', '2026-09-16', '2026-09-30', '2026-09-30', 'PAGADA'
FROM (VALUES (1), (2)) AS v(id_empresa)
WHERE NOT EXISTS (SELECT 1 FROM nominas_cabecera n
                  WHERE n.id_empresa = v.id_empresa AND n.fecha_inicio = '2026-09-16');

-- Detalle de la quincena anterior (códigos de concepto en lugar de ids)
INSERT INTO nominas_detalles (id_nomina, id_empleado, id_concepto, monto)
SELECT n.id_nomina, d.id_empleado, c.id_concepto, d.monto
FROM (VALUES
        (1, 1, 'P001', 14000.00), (1, 1, 'P002', 1000.00), (1, 1, 'D001', 2180.00), (1, 1, 'D002', 420.00),
        (1, 2, 'P001',  9000.00), (1, 2, 'D001', 1120.00), (1, 2, 'D002', 270.00),
        (2, 3, 'P001', 17500.00), (2, 3, 'D001', 2150.00), (2, 3, 'D002', 525.00),
        (2, 4, 'P001', 11000.00), (2, 4, 'D001', 1350.00), (2, 4, 'D002', 330.00)
     ) AS d(id_empresa, id_empleado, codigo, monto)
JOIN nominas_cabecera n ON n.id_empresa = d.id_empresa AND n.fecha_inicio = '2026-09-16'
JOIN conceptos_nomina c ON c.codigo = d.codigo
ON CONFLICT (id_nomina, id_empleado, id_concepto) DO NOTHING;

-- 7. Completar la quincena actual (1a de octubre) con casos que la auditoría debe detectar:
--    - Mariana cobra Bono de Puntualidad pero tiene retardos      -> BONO_CON_RETARDOS
--    - Sofía cobra nómina con el contrato vencido                 -> CONTRATO_VENCIDO
--    - Alejandro: ISR de 3,100 contra 2,150 la quincena anterior  -> MONTO_ATIPICO
--    - Alejandro faltó el día 8 y cobra sueldo completo           -> OTRO (falta sin descuento)
INSERT INTO nominas_detalles (id_nomina, id_empleado, id_concepto, monto)
SELECT n.id_nomina, d.id_empleado, c.id_concepto, d.monto
FROM (VALUES
        (1, 2, 'P001',  9000.00), (1, 2, 'P002', 600.00), (1, 2, 'D001', 1150.00), (1, 2, 'D002', 270.00),
        (2, 4, 'P001', 11000.00), (2, 4, 'D001', 1350.00), (2, 4, 'D002', 330.00)
     ) AS d(id_empresa, id_empleado, codigo, monto)
JOIN nominas_cabecera n ON n.id_empresa = d.id_empresa AND n.fecha_inicio = '2026-10-01'
JOIN conceptos_nomina c ON c.codigo = d.codigo
ON CONFLICT (id_nomina, id_empleado, id_concepto) DO NOTHING;

-- 8. Las alertas se ligan opcionalmente al concepto que las originó
ALTER TABLE alertas_ia ADD COLUMN IF NOT EXISTS origen VARCHAR(10) NOT NULL DEFAULT 'REGLA'
    CHECK (origen IN ('REGLA', 'IA'));

COMMIT;
