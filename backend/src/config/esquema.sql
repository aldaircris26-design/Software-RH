-- =============================================================
-- Esquema que el backend asegura cada vez que arranca.
-- Todo es idempotente: si algo ya existe, no se toca.
-- Sirve para que la base local y la de producción queden iguales
-- aunque no se hayan corrido todas las migraciones a mano.
-- =============================================================

-- 001 · Sucursal de cada empleado
ALTER TABLE empleados ADD COLUMN IF NOT EXISTS id_sucursal INT REFERENCES sucursales(id_sucursal) ON DELETE SET NULL;

-- 001 · Un usuario puede atender varias empresas
CREATE TABLE IF NOT EXISTS usuarios_empresas (
    id_usuario INT NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
    id_empresa INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    PRIMARY KEY (id_usuario, id_empresa)
);
ALTER TABLE usuarios ALTER COLUMN id_empresa DROP NOT NULL;
INSERT INTO usuarios_empresas (id_usuario, id_empresa)
SELECT id_usuario, id_empresa FROM usuarios WHERE id_empresa IS NOT NULL
ON CONFLICT DO NOTHING;

-- 001 · Origen del registro de asistencia (registro electrónico 2027)
ALTER TABLE asistencias ADD COLUMN IF NOT EXISTS origen VARCHAR(10) NOT NULL DEFAULT 'MANUAL';
ALTER TABLE asistencias ADD COLUMN IF NOT EXISTS registrado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- 001 · Contrato vigente de cada empleado
CREATE OR REPLACE VIEW v_contrato_actual AS
SELECT DISTINCT ON (c.id_empleado)
       c.*,
       (c.fecha_fin IS NOT NULL AND c.fecha_fin < CURRENT_DATE) AS vencido
FROM contratos c
ORDER BY c.id_empleado, c.fecha_inicio DESC;

-- 001 · Sin conceptos duplicados por empleado en una nómina (solo si no hay duplicados previos)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uk_nomina_empleado_concepto') THEN
    IF EXISTS (SELECT 1 FROM nominas_detalles GROUP BY id_nomina, id_empleado, id_concepto HAVING COUNT(*) > 1) THEN
      RAISE NOTICE 'Hay conceptos duplicados en nominas_detalles; no se agregó la restricción única';
    ELSE
      ALTER TABLE nominas_detalles ADD CONSTRAINT uk_nomina_empleado_concepto UNIQUE (id_nomina, id_empleado, id_concepto);
    END IF;
  END IF;
END $$;

-- 003 · Sesiones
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
    motivo_cierre    VARCHAR(20)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_una_sesion_activa ON sesiones (id_usuario) WHERE activa;
CREATE INDEX IF NOT EXISTS ix_sesiones_usuario ON sesiones (id_usuario, creada_en DESC);

-- 003/004 · Datos de la cuenta
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ultimo_acceso TIMESTAMP;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS nombre VARCHAR(120);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS password_actualizada_en TIMESTAMP;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS debe_cambiar_password BOOLEAN NOT NULL DEFAULT FALSE;

-- 004 · Historial de respaldos
CREATE TABLE IF NOT EXISTS respaldos (
    id_respaldo      SERIAL PRIMARY KEY,
    creado_en        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    id_usuario       INT REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
    archivo          VARCHAR(150) NOT NULL,
    tamano_bytes     BIGINT,
    tablas           INT,
    registros        INT,
    colecciones      INT,
    documentos       INT,
    duracion_ms      INT,
    estado           VARCHAR(10) NOT NULL CHECK (estado IN ('OK', 'ERROR')),
    error            TEXT
);

-- Control de pasos que solo deben correr una vez
CREATE TABLE IF NOT EXISTS migraciones_app (
    nombre      VARCHAR(80) PRIMARY KEY,
    aplicada_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
