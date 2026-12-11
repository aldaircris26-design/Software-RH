-- =============================================================================
-- PROYECTO: Plataforma de RRHH y Nómina Multi-Empresa
-- MOTOR: PostgreSQL
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ESTRUCTURA DE TABLAS (DDL)
-- -----------------------------------------------------------------------------

-- Módulo 1: Multi-Empresa y Estructura Organizacional
CREATE TABLE IF NOT EXISTS empresas (
    id_empresa SERIAL PRIMARY KEY,
    rfc VARCHAR(13) UNIQUE NOT NULL,
    razon_social VARCHAR(150) NOT NULL,
    nombre_comercial VARCHAR(100) NOT NULL,
    fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    activo BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS sucursales (
    id_sucursal SERIAL PRIMARY KEY,
    id_empresa INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    nombre VARCHAR(100) NOT NULL,
    direccion TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS departamentos (
    id_departamento SERIAL PRIMARY KEY,
    id_empresa INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    nombre VARCHAR(100) NOT NULL
);

CREATE TABLE IF NOT EXISTS puestos (
    id_puesto SERIAL PRIMARY KEY,
    id_departamento INT NOT NULL REFERENCES departamentos(id_departamento) ON DELETE CASCADE,
    titulo_puesto VARCHAR(100) NOT NULL,
    salario_base_mensual NUMERIC(12, 2) NOT NULL CHECK (salario_base_mensual > 0)
);

-- Módulo 2: Empleados y Contratación
CREATE TABLE IF NOT EXISTS empleados (
    id_empleado SERIAL PRIMARY KEY,
    id_empresa INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    id_puesto INT NOT NULL REFERENCES puestos(id_puesto) ON DELETE RESTRICT,
    numero_empleado VARCHAR(20) NOT NULL,
    nombres VARCHAR(100) NOT NULL,
    primer_apellido VARCHAR(100) NOT NULL,
    segundo_apellido VARCHAR(100),
    curp VARCHAR(18) UNIQUE NOT NULL,
    rfc VARCHAR(13) UNIQUE NOT NULL,
    nss VARCHAR(11) UNIQUE NOT NULL,
    correo_institucional VARCHAR(120) UNIQUE NOT NULL,
    fecha_ingreso DATE NOT NULL,
    estatus VARCHAR(20) NOT NULL DEFAULT 'ACTIVO' CHECK (estatus IN ('ACTIVO', 'INACTIVO', 'LICENCIA', 'BAJA')),
    CONSTRAINT uk_empresa_num_empleado UNIQUE (id_empresa, numero_empleado)
);

CREATE TABLE IF NOT EXISTS contratos (
    id_contrato SERIAL PRIMARY KEY,
    id_empleado INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    tipo_contrato VARCHAR(50) NOT NULL CHECK (tipo_contrato IN ('INDETERMINADO', 'DETERMINADO', 'PRUEBA')),
    fecha_inicio DATE NOT NULL,
    fecha_fin DATE,
    salario_diario NUMERIC(10, 2) NOT NULL CHECK (salario_diario > 0),
    salario_diario_integrado NUMERIC(10, 2) NOT NULL CHECK (salario_diario_integrado >= salario_diario)
);

-- Módulo 3: Control Operativo y Asistencias
CREATE TABLE IF NOT EXISTS asistencias (
    id_asistencia SERIAL PRIMARY KEY,
    id_empleado INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    fecha DATE NOT NULL,
    hora_entrada TIME,
    hora_salida TIME,
    estatus VARCHAR(20) NOT NULL CHECK (estatus IN ('ASISTENCIA', 'FALTA', 'RETARDO', 'INCAPACIDAD', 'VACACIONES')),
    CONSTRAINT uk_empleado_fecha_asistencia UNIQUE (id_empleado, fecha)
);

CREATE TABLE IF NOT EXISTS solicitudes_permisos (
    id_solicitud SERIAL PRIMARY KEY,
    id_empleado INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    tipo VARCHAR(30) NOT NULL CHECK (tipo IN ('VACACIONES', 'INCAPACIDAD', 'PERMISO_GOCE', 'PERMISO_SIN_GOCE')),
    fecha_inicio DATE NOT NULL,
    fecha_fin DATE NOT NULL,
    estado_aprobacion VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado_aprobacion IN ('PENDIENTE', 'APROBADO', 'RECHAZADO')),
    CHECK (fecha_fin >= fecha_inicio)
);

-- Módulo 4: Cálculo y Pago de Nómina
CREATE TABLE IF NOT EXISTS conceptos_nomina (
    id_concepto SERIAL PRIMARY KEY,
    codigo VARCHAR(10) UNIQUE NOT NULL,
    nombre VARCHAR(100) NOT NULL,
    tipo VARCHAR(15) NOT NULL CHECK (tipo IN ('PERCEPCION', 'DEDUCCION'))
);

CREATE TABLE IF NOT EXISTS nominas_cabecera (
    id_nomina SERIAL PRIMARY KEY,
    id_empresa INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    periodo_nombre VARCHAR(100) NOT NULL,
    tipo_periodo VARCHAR(20) NOT NULL CHECK (tipo_periodo IN ('SEMANAL', 'CATORCENAL', 'QUINCENAL', 'MENSUAL')),
    fecha_inicio DATE NOT NULL,
    fecha_fin DATE NOT NULL,
    fecha_pago DATE NOT NULL,
    estatus VARCHAR(20) NOT NULL DEFAULT 'BORRADOR' CHECK (estatus IN ('BORRADOR', 'CALCULADA', 'PAGADA', 'CANCELADA')),
    CHECK (fecha_fin >= fecha_inicio)
);

CREATE TABLE IF NOT EXISTS nominas_detalles (
    id_detalle SERIAL PRIMARY KEY,
    id_nomina INT NOT NULL REFERENCES nominas_cabecera(id_nomina) ON DELETE CASCADE,
    id_empleado INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    id_concepto INT NOT NULL REFERENCES conceptos_nomina(id_concepto) ON DELETE RESTRICT,
    monto NUMERIC(10, 2) NOT NULL CHECK (monto >= 0)
);

-- Módulo 5: Usuarios y Seguridad
CREATE TABLE IF NOT EXISTS usuarios (
    id_usuario SERIAL PRIMARY KEY,
    id_empresa INT REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    id_empleado INT REFERENCES empleados(id_empleado) ON DELETE SET NULL,
    correo VARCHAR(120) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    rol VARCHAR(25) NOT NULL CHECK (rol IN ('SUPER_ADMIN', 'ADMIN_EMPRESA', 'CONTADOR', 'EMPLEADO'))
);

-- -----------------------------------------------------------------------------
-- 2. INSERCIÓN DE DATOS DE PRUEBA (DML IDEMPOTENTE)
-- -----------------------------------------------------------------------------

-- 1. Empresas
INSERT INTO empresas (rfc, razon_social, nombre_comercial) VALUES
('NEX080415ABC', 'Nexos Agroforestal S.A. de C.V.', 'Nexos Agro'),
('TEC120901XYZ', 'Tecnología e Innovación Morelia S. de R.L.', 'TecnoMorelia')
ON CONFLICT (rfc) DO NOTHING;

-- 2. Sucursales
INSERT INTO sucursales (id_empresa, nombre, direccion)
SELECT v.id_empresa, v.nombre, v.direccion
FROM (VALUES
    (1, 'Matriz Morelia', 'Av. Camelinas #1234, Col. Las Américas, Morelia, Michoacán'),
    (1, 'Sede Uruapan', 'Av. Latinoamericana #500, Uruapan, Michoacán'),
    (2, 'Oficinas Centro', 'Calle Madero Poniente #850, Col. Centro, Morelia, Michoacán')
) AS v(id_empresa, nombre, direccion)
WHERE NOT EXISTS (SELECT 1 FROM sucursales s WHERE s.id_empresa = v.id_empresa AND s.nombre = v.nombre);

-- 3. Departamentos
INSERT INTO departamentos (id_empresa, nombre)
SELECT v.id_empresa, v.nombre
FROM (VALUES
    (1, 'Recursos Humanos'),
    (1, 'Operaciones Agrícolas'),
    (2, 'Desarrollo de Software'),
    (2, 'Contabilidad y Finanzas')
) AS v(id_empresa, nombre)
WHERE NOT EXISTS (SELECT 1 FROM departamentos d WHERE d.id_empresa = v.id_empresa AND d.nombre = v.nombre);

-- 4. Puestos
INSERT INTO puestos (id_departamento, titulo_puesto, salario_base_mensual)
SELECT v.id_departamento, v.titulo_puesto, v.salario_base_mensual
FROM (VALUES
    (1, 'Gerente de Recursos Humanos', 28000.00),
    (2, 'Supervisora de Campo', 18000.00),
    (3, 'Desarrollador Full Stack Senior', 35000.00),
    (4, 'Analista Contable', 22000.00)
) AS v(id_departamento, titulo_puesto, salario_base_mensual)
WHERE NOT EXISTS (SELECT 1 FROM puestos p WHERE p.id_departamento = v.id_departamento AND p.titulo_puesto = v.titulo_puesto);

-- 5. Empleados
INSERT INTO empleados (id_empresa, id_puesto, numero_empleado, nombres, primer_apellido, segundo_apellido, curp, rfc, nss, correo_institucional, fecha_ingreso) VALUES
(1, 1, 'EMP-001', 'Carlos', 'Gómez', 'Hernández', 'GOHC850110HMCGR01', 'GOHC850110AB1', '12345678901', 'carlos.gomez@nexosagro.com', '2023-01-15'),
(1, 2, 'EMP-002', 'Mariana', 'López', 'Ruiz', 'LORM920520MMCNZ02', 'LORM920520CD2', '98765432109', 'mariana.lopez@nexosagro.com', '2023-06-01'),
(2, 3, 'EMP-001', 'Alejandro', 'Martínez', 'Torres', 'MATA901105HMCGR03', 'MATA901105EF3', '45678901234', 'alejandro.martinez@tecnomorelia.com', '2022-03-10'),
(2, 4, 'EMP-002', 'Sofía', 'Ramírez', 'Díaz', 'RADS950812MMCNZ04', 'RADS950812GH4', '65432109876', 'sofia.ramirez@tecnomorelia.com', '2024-02-01')
ON CONFLICT (curp) DO NOTHING;

-- 6. Contratos
INSERT INTO contratos (id_empleado, tipo_contrato, fecha_inicio, fecha_fin, salario_diario, salario_diario_integrado)
SELECT v.id_empleado, v.tipo_contrato, v.fecha_inicio::date, v.fecha_fin::date, v.salario_diario, v.salario_diario_integrado
FROM (VALUES
    (1, 'INDETERMINADO', '2023-01-15', NULL, 933.33, 975.50),
    (2, 'INDETERMINADO', '2023-06-01', NULL, 600.00, 627.12),
    (3, 'INDETERMINADO', '2022-03-10', NULL, 1166.66, 1219.38),
    (4, 'PRUEBA', '2024-02-01', '2024-05-01', 733.33, 766.48)
) AS v(id_empleado, tipo_contrato, fecha_inicio, fecha_fin, salario_diario, salario_diario_integrado)
WHERE NOT EXISTS (SELECT 1 FROM contratos c WHERE c.id_empleado = v.id_empleado AND c.fecha_inicio = v.fecha_inicio::date);

-- 7. Asistencias
INSERT INTO asistencias (id_empleado, fecha, hora_entrada, hora_salida, estatus) VALUES
(1, '2026-10-01', '08:58:00', '18:02:00', 'ASISTENCIA'),
(2, '2026-10-01', '09:12:00', '18:00:00', 'RETARDO'),
(3, '2026-10-01', '09:00:00', '18:05:00', 'ASISTENCIA'),
(4, '2026-10-01', NULL, NULL, 'INCAPACIDAD')
ON CONFLICT (id_empleado, fecha) DO NOTHING;

-- 8. Solicitudes de Permisos
INSERT INTO solicitudes_permisos (id_empleado, tipo, fecha_inicio, fecha_fin, estado_aprobacion)
SELECT v.id_empleado, v.tipo, v.fecha_inicio::date, v.fecha_fin::date, v.estado_aprobacion
FROM (VALUES
    (1, 'VACACIONES', '2026-11-01', '2026-11-05', 'APROBADO'),
    (4, 'INCAPACIDAD', '2026-10-01', '2026-10-03', 'APROBADO')
) AS v(id_empleado, tipo, fecha_inicio, fecha_fin, estado_aprobacion)
WHERE NOT EXISTS (SELECT 1 FROM solicitudes_permisos sp WHERE sp.id_empleado = v.id_empleado AND sp.fecha_inicio = v.fecha_inicio::date);

-- 9. Conceptos de Nómina
INSERT INTO conceptos_nomina (codigo, nombre, tipo) VALUES
('P001', 'Sueldo Base', 'PERCEPCION'),
('P002', 'Bono de Puntualidad', 'PERCEPCION'),
('D001', 'Retención ISR', 'DEDUCCION'),
('D002', 'Cuota IMSS Empleado', 'DEDUCCION')
ON CONFLICT (codigo) DO NOTHING;

-- 10. Nóminas Cabecera
INSERT INTO nominas_cabecera (id_empresa, periodo_nombre, tipo_periodo, fecha_inicio, fecha_fin, fecha_pago, estatus)
SELECT v.id_empresa, v.periodo_nombre, v.tipo_periodo, v.fecha_inicio::date, v.fecha_fin::date, v.fecha_pago::date, v.estatus
FROM (VALUES
    (1, 'Primera Quincena Octubre 2026', 'QUINCENAL', '2026-10-01', '2026-10-15', '2026-10-15', 'CALCULADA'),
    (2, 'Primera Quincena Octubre 2026', 'QUINCENAL', '2026-10-01', '2026-10-15', '2026-10-15', 'CALCULADA')
) AS v(id_empresa, periodo_nombre, tipo_periodo, fecha_inicio, fecha_fin, fecha_pago, estatus)
WHERE NOT EXISTS (SELECT 1 FROM nominas_cabecera nc WHERE nc.id_empresa = v.id_empresa AND nc.fecha_inicio = v.fecha_inicio::date);

-- 11. Usuarios del Sistema
INSERT INTO usuarios (id_empresa, id_empleado, correo, password_hash, rol) VALUES
(1, 1, 'admin.rh@nexosagro.com', '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQOEg6Lruj3vjPGga31lW', 'ADMIN_EMPRESA'),
(1, 2, 'mariana.lopez@nexosagro.com', '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQOEg6Lruj3vjPGga31lW', 'EMPLEADO'),
(2, 4, 'sofia.ramirez@tecnomorelia.com', '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36WQOEg6Lruj3vjPGga31lW', 'CONTADOR')
ON CONFLICT (correo) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. TABLAS CONSOLIDADAS DESDE MONGODB (JSONB) Y CONTROL
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS bitacora_auditoria (
  id SERIAL PRIMARY KEY,
  id_empresa INTEGER NOT NULL,
  id_nomina INTEGER,
  revisada BOOLEAN DEFAULT FALSE,
  datos_auditoria JSONB NOT NULL,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bitacora_nomina_revisada ON bitacora_auditoria (id_nomina, revisada);
CREATE INDEX IF NOT EXISTS idx_bitacora_empresa_revisada ON bitacora_auditoria (id_empresa, revisada);

CREATE TABLE IF NOT EXISTS expedientes_digitales (
  id SERIAL PRIMARY KEY,
  id_empresa INTEGER NOT NULL,
  id_empleado INTEGER NOT NULL,
  datos_documento JSONB NOT NULL,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS evaluaciones_desempeno (
  id SERIAL PRIMARY KEY,
  id_empresa INTEGER NOT NULL,
  id_empleado INTEGER NOT NULL,
  datos_evaluacion JSONB NOT NULL,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_expedientes_empleado ON expedientes_digitales (id_empresa, id_empleado);
CREATE INDEX IF NOT EXISTS idx_evaluaciones_empleado ON evaluaciones_desempeno (id_empresa, id_empleado);

CREATE TABLE IF NOT EXISTS migraciones_app (
  nombre VARCHAR(120) PRIMARY KEY,
  aplicada_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS respaldos (
  id_respaldo SERIAL PRIMARY KEY,
  id_usuario INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  archivo VARCHAR(255) NOT NULL,
  tamano_bytes BIGINT,
  tablas INT,
  registros INT,
  colecciones INT DEFAULT 0,
  documentos INT DEFAULT 0,
  duracion_ms INT,
  estado VARCHAR(20) NOT NULL,
  error TEXT,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =============================================================
-- 001: Cambios para el modelo de despacho contable + IA
-- =============================================================
ALTER TABLE empleados
    ADD COLUMN IF NOT EXISTS id_sucursal INT REFERENCES sucursales(id_sucursal) ON DELETE SET NULL;

UPDATE empleados SET id_sucursal = 1 WHERE id_empleado = 1 AND id_sucursal IS NULL;
UPDATE empleados SET id_sucursal = 2 WHERE id_empleado = 2 AND id_sucursal IS NULL;
UPDATE empleados SET id_sucursal = 3 WHERE id_empleado IN (3, 4) AND id_sucursal IS NULL;

CREATE TABLE IF NOT EXISTS usuarios_empresas (
    id_usuario INT NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
    id_empresa INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    PRIMARY KEY (id_usuario, id_empresa)
);

ALTER TABLE usuarios ALTER COLUMN id_empresa DROP NOT NULL;

INSERT INTO usuarios_empresas (id_usuario, id_empresa)
SELECT id_usuario, id_empresa FROM usuarios WHERE id_empresa IS NOT NULL
ON CONFLICT DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uk_nomina_empleado_concepto') THEN
        ALTER TABLE nominas_detalles
            ADD CONSTRAINT uk_nomina_empleado_concepto UNIQUE (id_nomina, id_empleado, id_concepto);
    END IF;
END $$;

ALTER TABLE asistencias
    ADD COLUMN IF NOT EXISTS origen VARCHAR(10) NOT NULL DEFAULT 'MANUAL'
        CHECK (origen IN ('RELOJ', 'APP', 'MANUAL')),
    ADD COLUMN IF NOT EXISTS registrado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE IF NOT EXISTS alertas_ia (
    id_alerta SERIAL PRIMARY KEY,
    id_empresa INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    id_nomina INT REFERENCES nominas_cabecera(id_nomina) ON DELETE CASCADE,
    id_empleado INT REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    tipo VARCHAR(30) NOT NULL CHECK (tipo IN ('MONTO_ATIPICO', 'BONO_CON_RETARDOS',
                                               'CONTRATO_VENCIDO', 'DUPLICADO', 'OTRO')),
    severidad VARCHAR(10) NOT NULL CHECK (severidad IN ('BAJA', 'MEDIA', 'ALTA')),
    descripcion TEXT NOT NULL,
    revisada BOOLEAN NOT NULL DEFAULT FALSE,
    fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE OR REPLACE VIEW v_contrato_actual AS
SELECT DISTINCT ON (c.id_empleado)
       c.*,
       (c.fecha_fin IS NOT NULL AND c.fecha_fin < CURRENT_DATE) AS vencido
FROM contratos c
ORDER BY c.id_empleado, c.fecha_inicio DESC;

-- =============================================================
-- 002: Usuarios de prueba con contraseña conocida + datos demo
-- =============================================================
INSERT INTO usuarios (id_empresa, id_empleado, correo, password_hash, rol)
VALUES (NULL, NULL, 'despacho@nominadespacho.mx',
        '$2b$10$R0HGE5BX12F2xIE1yt3TfunymYcUPYfr9nvf/AxO61weeyREVlZr.', 'SUPER_ADMIN')
ON CONFLICT (correo) DO NOTHING;

INSERT INTO usuarios_empresas (id_usuario, id_empresa)
SELECT u.id_usuario, e.id_empresa
FROM usuarios u CROSS JOIN empresas e
WHERE u.rol = 'CONTADOR'
ON CONFLICT DO NOTHING;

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

INSERT INTO solicitudes_permisos (id_empleado, tipo, fecha_inicio, fecha_fin, estado_aprobacion)
SELECT 3, 'VACACIONES', '2026-12-21', '2026-12-31', 'PENDIENTE'
WHERE NOT EXISTS (SELECT 1 FROM solicitudes_permisos WHERE id_empleado = 3 AND fecha_inicio = '2026-12-21');

INSERT INTO solicitudes_permisos (id_empleado, tipo, fecha_inicio, fecha_fin, estado_aprobacion)
SELECT 2, 'PERMISO_GOCE', '2026-11-03', '2026-11-03', 'PENDIENTE'
WHERE NOT EXISTS (SELECT 1 FROM solicitudes_permisos WHERE id_empleado = 2 AND fecha_inicio = '2026-11-03');

INSERT INTO nominas_cabecera (id_empresa, periodo_nombre, tipo_periodo, fecha_inicio, fecha_fin, fecha_pago, estatus)
SELECT v.id_empresa, 'Segunda Quincena Septiembre 2026', 'QUINCENAL', '2026-09-16', '2026-09-30', '2026-09-30', 'PAGADA'
FROM (VALUES (1), (2)) AS v(id_empresa)
WHERE NOT EXISTS (SELECT 1 FROM nominas_cabecera n
                  WHERE n.id_empresa = v.id_empresa AND n.fecha_inicio = '2026-09-16');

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

INSERT INTO nominas_detalles (id_nomina, id_empleado, id_concepto, monto)
SELECT n.id_nomina, d.id_empleado, c.id_concepto, d.monto
FROM (VALUES
        (1, 1, 'P001', 14000.00), (1, 1, 'P002', 1000.00), (1, 1, 'D001', 2200.50), (1, 1, 'D002', 420.00),
        (2, 3, 'P001', 17500.00), (2, 3, 'D001', 3100.00), (2, 3, 'D002', 525.00),
        (1, 2, 'P001',  9000.00), (1, 2, 'P002',  600.00), (1, 2, 'D001', 1150.00), (1, 2, 'D002', 270.00),
        (2, 4, 'P001', 11000.00), (2, 4, 'D001', 1350.00), (2, 4, 'D002', 330.00)
     ) AS d(id_empresa, id_empleado, codigo, monto)
JOIN nominas_cabecera n ON n.id_empresa = d.id_empresa AND n.fecha_inicio = '2026-10-01'
JOIN conceptos_nomina c ON c.codigo = d.codigo
ON CONFLICT (id_nomina, id_empleado, id_concepto) DO NOTHING;

ALTER TABLE alertas_ia ADD COLUMN IF NOT EXISTS origen VARCHAR(10) NOT NULL DEFAULT 'REGLA'
    CHECK (origen IN ('REGLA', 'IA'));

-- =============================================================
-- 003: Control de sesiones y columnas adicionales de usuarios
-- =============================================================
CREATE TABLE IF NOT EXISTS sesiones (
    id_sesion        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_usuario       INT NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
    creada_en        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ultima_actividad TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expira_en        TIMESTAMP NOT NULL,
    ip               VARCHAR(45),
    navegador        VARCHAR(255),
    activa           BOOLEAN NOT NULL DEFAULT TRUE,
    cerrada_en       TIMESTAMP,
    motivo_cierre    VARCHAR(20) CHECK (motivo_cierre IN
                     ('LOGOUT', 'INACTIVIDAD', 'EXPIRADA', 'OTRO_INICIO', 'ADMIN'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_una_sesion_activa
    ON sesiones (id_usuario) WHERE activa;

CREATE INDEX IF NOT EXISTS ix_sesiones_usuario ON sesiones (id_usuario, creada_en DESC);

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS nombre VARCHAR(150),
  ADD COLUMN IF NOT EXISTS password_actualizada_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS debe_cambiar_password BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS ultimo_acceso TIMESTAMP;