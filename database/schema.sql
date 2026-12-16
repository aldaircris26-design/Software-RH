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
-- 2. CATÁLOGOS BASE (los datos de prueba están en database/datos_demo.sql
--    y solo se cargan con DATOS_DEMO=true en el .env)
-- -----------------------------------------------------------------------------
INSERT INTO conceptos_nomina (codigo, nombre, tipo) VALUES
('P001', 'Sueldo Base', 'PERCEPCION'),
('P002', 'Bono de Puntualidad', 'PERCEPCION'),
('D001', 'Retención ISR', 'DEDUCCION'),
('D002', 'Cuota IMSS Empleado', 'DEDUCCION')
ON CONFLICT (codigo) DO NOTHING;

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
  ADD COLUMN IF NOT EXISTS ultimo_acceso TIMESTAMP,
  ADD COLUMN IF NOT EXISTS creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
-- =============================================================
-- 004: Inventario con responsables (control de mercancía)
-- =============================================================

-- Rol de almacén: solo ve inventario, nunca sueldos ni expedientes
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conname = 'usuarios_rol_check'
                     AND pg_get_constraintdef(oid) LIKE '%ALMACEN%') THEN
        ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_rol_check;
        ALTER TABLE usuarios ADD CONSTRAINT usuarios_rol_check
            CHECK (rol IN ('SUPER_ADMIN', 'ADMIN_EMPRESA', 'CONTADOR', 'EMPLEADO', 'ALMACEN'));
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS almacenes (
    id_almacen  SERIAL PRIMARY KEY,
    id_empresa  INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    id_sucursal INT REFERENCES sucursales(id_sucursal) ON DELETE SET NULL,
    nombre      VARCHAR(100) NOT NULL,
    activo      BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uk_almacen_nombre UNIQUE (id_empresa, nombre)
);

CREATE TABLE IF NOT EXISTS productos (
    id_producto   SERIAL PRIMARY KEY,
    id_empresa    INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    sku           VARCHAR(40) NOT NULL,
    codigo_barras VARCHAR(40),
    nombre        VARCHAR(150) NOT NULL,
    categoria     VARCHAR(60),
    unidad        VARCHAR(20) NOT NULL DEFAULT 'PZA',
    costo         NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (costo >= 0),
    precio_venta  NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (precio_venta >= 0),
    stock_minimo  NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
    alto_riesgo   BOOLEAN NOT NULL DEFAULT FALSE, -- se propone en cada conteo de turno
    activo        BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_producto_sku UNIQUE (id_empresa, sku)
);
CREATE INDEX IF NOT EXISTS ix_productos_barras ON productos (id_empresa, codigo_barras);

CREATE TABLE IF NOT EXISTS existencias (
    id_almacen     INT NOT NULL REFERENCES almacenes(id_almacen) ON DELETE CASCADE,
    id_producto    INT NOT NULL REFERENCES productos(id_producto) ON DELETE CASCADE,
    cantidad       NUMERIC(12, 2) NOT NULL DEFAULT 0,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_almacen, id_producto)
);

CREATE TABLE IF NOT EXISTS conteos_inventario (
    id_conteo            SERIAL PRIMARY KEY,
    id_empresa           INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    id_almacen           INT NOT NULL REFERENCES almacenes(id_almacen) ON DELETE CASCADE,
    fecha                DATE NOT NULL,
    turno                VARCHAR(12) NOT NULL CHECK (turno IN ('MATUTINO', 'VESPERTINO', 'NOCTURNO')),
    id_empleado_contador INT REFERENCES empleados(id_empleado) ON DELETE SET NULL,
    id_usuario           INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
    estado               VARCHAR(10) NOT NULL DEFAULT 'ABIERTO' CHECK (estado IN ('ABIERTO', 'CERRADO')),
    notas                TEXT,
    creado_en            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    cerrado_en           TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_conteos_almacen ON conteos_inventario (id_almacen, fecha DESC);

-- "esperado" se llena hasta cerrar el conteo: quien cuenta nunca lo ve (conteo ciego)
CREATE TABLE IF NOT EXISTS conteos_detalle (
    id_conteo      INT NOT NULL REFERENCES conteos_inventario(id_conteo) ON DELETE CASCADE,
    id_producto    INT NOT NULL REFERENCES productos(id_producto) ON DELETE CASCADE,
    contado        NUMERIC(12, 2),
    esperado       NUMERIC(12, 2),
    costo_unitario NUMERIC(12, 2),
    PRIMARY KEY (id_conteo, id_producto)
);

CREATE TABLE IF NOT EXISTS movimientos_inventario (
    id_movimiento           BIGSERIAL PRIMARY KEY,
    id_empresa              INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    id_almacen              INT NOT NULL REFERENCES almacenes(id_almacen) ON DELETE CASCADE,
    id_producto             INT NOT NULL REFERENCES productos(id_producto) ON DELETE CASCADE,
    tipo                    VARCHAR(20) NOT NULL CHECK (tipo IN ('ENTRADA', 'VENTA', 'SALIDA', 'MERMA', 'AJUSTE',
                                'TRASPASO_SALIDA', 'TRASPASO_ENTRADA', 'FALTANTE', 'SOBRANTE')),
    signo                   SMALLINT NOT NULL CHECK (signo IN (1, -1)),
    cantidad                NUMERIC(12, 2) NOT NULL CHECK (cantidad > 0),
    costo_unitario          NUMERIC(12, 2) NOT NULL DEFAULT 0,
    existencia_resultante   NUMERIC(12, 2) NOT NULL,
    id_empleado_responsable INT REFERENCES empleados(id_empleado) ON DELETE SET NULL,
    id_usuario              INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
    id_conteo               INT REFERENCES conteos_inventario(id_conteo) ON DELETE SET NULL,
    motivo                  TEXT,
    referencia              VARCHAR(80),
    evidencia_url           TEXT,
    origen                  VARCHAR(12) NOT NULL DEFAULT 'MANUAL' CHECK (origen IN ('MANUAL', 'IMPORTADO', 'CONTEO')),
    fecha_hora              TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_mov_producto ON movimientos_inventario (id_producto, fecha_hora DESC);
CREATE INDEX IF NOT EXISTS ix_mov_almacen ON movimientos_inventario (id_almacen, fecha_hora DESC);
CREATE INDEX IF NOT EXISTS ix_mov_tipo ON movimientos_inventario (id_empresa, tipo, fecha_hora DESC);

-- Los movimientos no se editan ni se borran: un error se corrige con otro movimiento (AJUSTE)
CREATE OR REPLACE FUNCTION fn_movimientos_inmutables() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Los movimientos de inventario no se pueden modificar ni borrar; registra un ajuste';
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'tr_movimientos_inmutables') THEN
        CREATE TRIGGER tr_movimientos_inmutables
            BEFORE UPDATE OR DELETE ON movimientos_inventario
            FOR EACH ROW EXECUTE FUNCTION fn_movimientos_inmutables();
    END IF;
END $$;

-- =============================================================
-- 005: Recursos Humanos (calendario de pago, préstamos, documentos, bajas)
-- =============================================================

-- Cómo y cuándo paga cada empresa
ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS periodicidad_pago VARCHAR(12) NOT NULL DEFAULT 'QUINCENAL',
  ADD COLUMN IF NOT EXISTS dia_pago SMALLINT NOT NULL DEFAULT 5,          -- semanal/catorcenal: 1 = lunes … 7 = domingo
  ADD COLUMN IF NOT EXISTS fecha_base_pago DATE,                         -- catorcenal: un día de pago conocido
  ADD COLUMN IF NOT EXISTS dias_corte SMALLINT NOT NULL DEFAULT 2;        -- días hábiles antes del pago para cerrar incidencias
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_empresas_periodicidad') THEN
        ALTER TABLE empresas ADD CONSTRAINT ck_empresas_periodicidad
            CHECK (periodicidad_pago IN ('SEMANAL', 'CATORCENAL', 'QUINCENAL'));
    END IF;
END $$;

-- Nóminas extraordinarias (aguinaldo, finiquitos)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'nominas_cabecera_tipo_periodo_check'
                   AND pg_get_constraintdef(oid) LIKE '%EXTRAORDINARIA%') THEN
        ALTER TABLE nominas_cabecera DROP CONSTRAINT IF EXISTS nominas_cabecera_tipo_periodo_check;
        ALTER TABLE nominas_cabecera ADD CONSTRAINT nominas_cabecera_tipo_periodo_check
            CHECK (tipo_periodo IN ('SEMANAL', 'CATORCENAL', 'QUINCENAL', 'MENSUAL', 'EXTRAORDINARIA'));
    END IF;
END $$;

-- Bajas
ALTER TABLE empleados
  ADD COLUMN IF NOT EXISTS fecha_baja DATE,
  ADD COLUMN IF NOT EXISTS motivo_baja VARCHAR(30),
  ADD COLUMN IF NOT EXISTS nota_baja TEXT;

-- Valores oficiales que cambian cada año (no se escriben en el código)
CREATE TABLE IF NOT EXISTS parametros_anuales (
    anio                 INT PRIMARY KEY,
    salario_minimo       NUMERIC(10, 2) NOT NULL,
    salario_minimo_zlfn  NUMERIC(10, 2) NOT NULL
);
INSERT INTO parametros_anuales (anio, salario_minimo, salario_minimo_zlfn) VALUES (2026, 315.04, 440.87)
ON CONFLICT (anio) DO NOTHING;

INSERT INTO conceptos_nomina (codigo, nombre, tipo) VALUES
('P003', 'Horas extra dobles', 'PERCEPCION'),
('P004', 'Horas extra triples', 'PERCEPCION'),
('P005', 'Prima vacacional', 'PERCEPCION'),
('P006', 'Aguinaldo', 'PERCEPCION'),
('D003', 'Descuento por préstamo', 'DEDUCCION')
ON CONFLICT (codigo) DO NOTHING;

-- Préstamos y adelantos al empleado
CREATE TABLE IF NOT EXISTS prestamos_empleado (
    id_prestamo        SERIAL PRIMARY KEY,
    id_empleado        INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    monto              NUMERIC(12, 2) NOT NULL CHECK (monto > 0),
    descuento_periodo  NUMERIC(12, 2) NOT NULL CHECK (descuento_periodo > 0),
    saldo              NUMERIC(12, 2) NOT NULL CHECK (saldo >= 0),
    motivo             TEXT,
    fecha_otorgado     DATE NOT NULL DEFAULT CURRENT_DATE,
    estado             VARCHAR(12) NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO', 'LIQUIDADO', 'CANCELADO')),
    id_usuario         INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
    creado_en          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS prestamos_abonos (
    id_abono     SERIAL PRIMARY KEY,
    id_prestamo  INT NOT NULL REFERENCES prestamos_empleado(id_prestamo) ON DELETE CASCADE,
    id_nomina    INT REFERENCES nominas_cabecera(id_nomina) ON DELETE SET NULL,
    monto        NUMERIC(12, 2) NOT NULL,
    fecha        DATE NOT NULL DEFAULT CURRENT_DATE
);

-- Documentos del expediente que RH marca como entregados
CREATE TABLE IF NOT EXISTS documentos_empleado (
    id_empleado   INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    tipo          VARCHAR(30) NOT NULL,
    entregado_en  DATE NOT NULL DEFAULT CURRENT_DATE,
    id_usuario    INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
    PRIMARY KEY (id_empleado, tipo)
);

-- =============================================================
-- 006: Impuestos (ISR/IMSS), datos fiscales y CFDI de nómina
-- =============================================================

-- Datos fiscales del patrón para el CFDI de nómina
ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS registro_patronal VARCHAR(20),
  ADD COLUMN IF NOT EXISTS codigo_postal VARCHAR(5),
  ADD COLUMN IF NOT EXISTS regimen_fiscal VARCHAR(3) NOT NULL DEFAULT '601';

-- Domicilio fiscal del trabajador (CFDI 4.0 lo exige)
ALTER TABLE empleados ADD COLUMN IF NOT EXISTS codigo_postal VARCHAR(5);

-- UMA y subsidio para el empleo del año
ALTER TABLE parametros_anuales
  ADD COLUMN IF NOT EXISTS uma_diaria NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS subsidio_mensual NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS subsidio_tope_mensual NUMERIC(12, 2);
UPDATE parametros_anuales SET uma_diaria = 117.31, subsidio_mensual = 535.65, subsidio_tope_mensual = 11492.66
WHERE anio = 2026 AND uma_diaria IS NULL;

-- Cómo se calcularon ISR e IMSS de cada recibo (para que el contador lo revise)
CREATE TABLE IF NOT EXISTS nominas_calculo (
    id_nomina    INT NOT NULL REFERENCES nominas_cabecera(id_nomina) ON DELETE CASCADE,
    id_empleado  INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    detalle      JSONB NOT NULL,
    calculado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_nomina, id_empleado)
);

-- CFDI de nómina (en la demo el timbre es simulado y no tiene validez fiscal)
CREATE TABLE IF NOT EXISTS cfdi_nomina (
    id_cfdi        SERIAL PRIMARY KEY,
    id_nomina      INT NOT NULL REFERENCES nominas_cabecera(id_nomina) ON DELETE CASCADE,
    id_empleado    INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    uuid           UUID NOT NULL UNIQUE,
    serie_folio    VARCHAR(40) NOT NULL,
    total          NUMERIC(12, 2) NOT NULL,
    xml            TEXT NOT NULL,
    simulado       BOOLEAN NOT NULL DEFAULT TRUE,
    estado         VARCHAR(12) NOT NULL DEFAULT 'TIMBRADO' CHECK (estado IN ('TIMBRADO', 'CANCELADO')),
    timbrado_en    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    id_usuario     INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
    CONSTRAINT uk_cfdi_recibo UNIQUE (id_nomina, id_empleado)
);

-- =============================================================
-- 007: Permisos con motivo, evidencia y decisión de goce; fotos de empleados
-- =============================================================

-- El empleado pide "PERMISO"; RH lo resuelve como PERMISO_GOCE o PERMISO_SIN_GOCE al aprobarlo
DO $$ BEGIN
  ALTER TABLE solicitudes_permisos DROP CONSTRAINT IF EXISTS solicitudes_permisos_tipo_check;
  ALTER TABLE solicitudes_permisos ADD CONSTRAINT solicitudes_permisos_tipo_check
    CHECK (tipo IN ('VACACIONES', 'INCAPACIDAD', 'PERMISO', 'PERMISO_GOCE', 'PERMISO_SIN_GOCE'));
END $$;

ALTER TABLE solicitudes_permisos
  ADD COLUMN IF NOT EXISTS motivo VARCHAR(200),
  ADD COLUMN IF NOT EXISTS comentario_admin VARCHAR(300),
  ADD COLUMN IF NOT EXISTS creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS resuelto_en TIMESTAMP,
  ADD COLUMN IF NOT EXISTS id_usuario_resolvio INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL;

-- Justificante opcional (receta, constancia, citatorio…), guardado en la base de datos
CREATE TABLE IF NOT EXISTS permisos_evidencias (
    id_solicitud INT PRIMARY KEY REFERENCES solicitudes_permisos(id_solicitud) ON DELETE CASCADE,
    nombre       VARCHAR(160) NOT NULL,
    mime         VARCHAR(80) NOT NULL,
    contenido    BYTEA NOT NULL,
    subido_en    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Los días de permiso aprobados quedan en asistencias; los sin goce se descuentan en nómina
DO $$ BEGIN
  ALTER TABLE asistencias DROP CONSTRAINT IF EXISTS asistencias_estatus_check;
  ALTER TABLE asistencias ADD CONSTRAINT asistencias_estatus_check
    CHECK (estatus IN ('ASISTENCIA', 'FALTA', 'RETARDO', 'INCAPACIDAD', 'VACACIONES', 'PERMISO_GOCE', 'PERMISO_SIN_GOCE'));
END $$;

-- Foto de perfil del empleado
CREATE TABLE IF NOT EXISTS empleados_fotos (
    id_empleado    INT PRIMARY KEY REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    mime           VARCHAR(40) NOT NULL,
    contenido      BYTEA NOT NULL,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =============================================================
-- 008: Portal del empleado: horarios, contacto, expediente digital, avisos y constancias
-- =============================================================

-- El empleado puede cancelar una solicitud mientras siga pendiente
DO $$ BEGIN
  ALTER TABLE solicitudes_permisos DROP CONSTRAINT IF EXISTS solicitudes_permisos_estado_aprobacion_check;
  ALTER TABLE solicitudes_permisos ADD CONSTRAINT solicitudes_permisos_estado_aprobacion_check
    CHECK (estado_aprobacion IN ('PENDIENTE', 'APROBADO', 'RECHAZADO', 'CANCELADO'));
END $$;

-- Datos de contacto que el propio empleado puede actualizar (RH recibe aviso del cambio)
ALTER TABLE empleados
  ADD COLUMN IF NOT EXISTS telefono VARCHAR(20),
  ADD COLUMN IF NOT EXISTS domicilio VARCHAR(250),
  ADD COLUMN IF NOT EXISTS contacto_emergencia_nombre VARCHAR(120),
  ADD COLUMN IF NOT EXISTS contacto_emergencia_parentesco VARCHAR(40),
  ADD COLUMN IF NOT EXISTS contacto_emergencia_telefono VARCHAR(20);

CREATE TABLE IF NOT EXISTS cambios_datos_empleado (
    id_cambio      SERIAL PRIMARY KEY,
    id_empleado    INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    cambios        JSONB NOT NULL,
    creado_en      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revisado_en    TIMESTAMP,
    id_usuario_reviso INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL
);

-- Archivo del documento del expediente (el empleado puede subir el que le falta)
ALTER TABLE documentos_empleado
  ADD COLUMN IF NOT EXISTS archivo_nombre VARCHAR(160),
  ADD COLUMN IF NOT EXISTS archivo_mime VARCHAR(80),
  ADD COLUMN IF NOT EXISTS archivo BYTEA,
  ADD COLUMN IF NOT EXISTS subido_por_empleado BOOLEAN NOT NULL DEFAULT FALSE;

-- Horario semanal (0 = domingo … 6 = sábado). Un día sin renglón es día de descanso.
CREATE TABLE IF NOT EXISTS horarios_empleado (
    id_empleado  INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    dia_semana   SMALLINT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
    entrada      TIME NOT NULL,
    salida       TIME NOT NULL,
    PRIMARY KEY (id_empleado, dia_semana)
);

-- Avisos, políticas y reglamento con acuse de "Enterado"
CREATE TABLE IF NOT EXISTS comunicados (
    id_comunicado      SERIAL PRIMARY KEY,
    id_empresa         INT REFERENCES empresas(id_empresa) ON DELETE CASCADE, -- NULL = todas las empresas
    tipo               VARCHAR(12) NOT NULL CHECK (tipo IN ('REGLAMENTO', 'POLITICA', 'COMUNICADO')),
    titulo             VARCHAR(150) NOT NULL,
    cuerpo             TEXT NOT NULL,
    requiere_enterado  BOOLEAN NOT NULL DEFAULT TRUE,
    activo             BOOLEAN NOT NULL DEFAULT TRUE,
    publicado_en       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    id_usuario         INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS comunicados_enterados (
    id_comunicado  INT NOT NULL REFERENCES comunicados(id_comunicado) ON DELETE CASCADE,
    id_empleado    INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    enterado_en    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_comunicado, id_empleado)
);

-- Constancias laborales emitidas (folio y código de verificación)
CREATE TABLE IF NOT EXISTS constancias_laborales (
    folio        SERIAL PRIMARY KEY,
    id_empleado  INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    con_sueldo   BOOLEAN NOT NULL,
    codigo       VARCHAR(20) NOT NULL,
    emitida_en   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    id_usuario   INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL
);

-- =============================================================
-- 009: Cuotas patronales del IMSS, fondo de retiro (SAR) e INFONAVIT
-- =============================================================
-- Prima de riesgo de trabajo de cada empresa (% sobre el SBC); 0.54355 es la prima media de la clase I
ALTER TABLE empresas ADD COLUMN IF NOT EXISTS prima_riesgo_trabajo NUMERIC(8, 5) NOT NULL DEFAULT 0.54355;

-- Unidad Mixta INFONAVIT: base de los créditos denominados en veces salario mínimo (VSM)
ALTER TABLE parametros_anuales ADD COLUMN IF NOT EXISTS umi_diaria NUMERIC(10, 2);
UPDATE parametros_anuales SET umi_diaria = 100.81 WHERE anio = 2026 AND umi_diaria IS NULL;

-- Créditos INFONAVIT: el patrón descuenta la amortización según el aviso de retención
CREATE TABLE IF NOT EXISTS creditos_infonavit (
    id_credito      SERIAL PRIMARY KEY,
    id_empleado     INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    numero_credito  VARCHAR(10) NOT NULL,
    tipo_descuento  VARCHAR(12) NOT NULL CHECK (tipo_descuento IN ('PORCENTAJE', 'CUOTA_FIJA', 'VSM')),
    valor           NUMERIC(12, 4) NOT NULL CHECK (valor > 0),
    fecha_inicio    DATE NOT NULL,
    fecha_fin       DATE,
    activo          BOOLEAN NOT NULL DEFAULT TRUE,
    id_usuario      INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
    registrado_en   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_credito_infonavit_activo ON creditos_infonavit (id_empleado) WHERE activo;

INSERT INTO conceptos_nomina (codigo, nombre, tipo) VALUES ('D004', 'Crédito INFONAVIT', 'DEDUCCION')
ON CONFLICT (codigo) DO NOTHING;

-- =============================================================
-- 010: Revisión de documentos que sube el empleado
-- =============================================================
-- Un documento subido por el empleado queda "en revisión" hasta que RH lo valida
ALTER TABLE documentos_empleado ADD COLUMN IF NOT EXISTS revisado_en TIMESTAMP;
CREATE TABLE IF NOT EXISTS documentos_rechazos (
    id_rechazo   SERIAL PRIMARY KEY,
    id_empleado  INT NOT NULL REFERENCES empleados(id_empleado) ON DELETE CASCADE,
    tipo         VARCHAR(30) NOT NULL,
    motivo       VARCHAR(300) NOT NULL,
    id_usuario   INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
    creado_en    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_documentos_rechazos ON documentos_rechazos (id_empleado, tipo);

-- =============================================================
-- 011: Datos leídos de los documentos y alta de nuevos ingresos con enlace de bienvenida
-- =============================================================
-- CURP, RFC, NSS y domicilio que se leyeron del archivo (RH decide si los pasa a la ficha)
ALTER TABLE documentos_empleado ADD COLUMN IF NOT EXISTS datos_extraidos JSONB;

-- Enlace de un solo uso para que la persona contratada mande sus datos y documentos sin tener cuenta
CREATE TABLE IF NOT EXISTS invitaciones_ingreso (
    id_invitacion  SERIAL PRIMARY KEY,
    token_hash     CHAR(64) NOT NULL UNIQUE,
    id_empresa     INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    id_puesto      INT REFERENCES puestos(id_puesto) ON DELETE SET NULL,
    id_sucursal    INT REFERENCES sucursales(id_sucursal) ON DELETE SET NULL,
    nombre         VARCHAR(120) NOT NULL,
    correo         VARCHAR(160),
    estado         VARCHAR(12) NOT NULL DEFAULT 'ABIERTA' CHECK (estado IN ('ABIERTA', 'ENVIADA', 'ACTIVADA', 'CANCELADA')),
    datos          JSONB,
    expira_en      TIMESTAMP NOT NULL,
    enviado_en     TIMESTAMP,
    activado_en    TIMESTAMP,
    id_empleado    INT REFERENCES empleados(id_empleado) ON DELETE SET NULL,
    creado_por     INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
    creado_en      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS invitaciones_documentos (
    id_invitacion   INT NOT NULL REFERENCES invitaciones_ingreso(id_invitacion) ON DELETE CASCADE,
    tipo            VARCHAR(30) NOT NULL,
    archivo_nombre  VARCHAR(160) NOT NULL,
    archivo_mime    VARCHAR(80) NOT NULL,
    archivo         BYTEA NOT NULL,
    datos_extraidos JSONB,
    subido_en       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_invitacion, tipo)
);
