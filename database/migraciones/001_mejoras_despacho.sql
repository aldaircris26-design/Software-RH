-- =============================================================
-- 001: Cambios para el modelo de despacho contable + IA
-- =============================================================
BEGIN;

-- 1. Sucursal de cada empleado
ALTER TABLE empleados
    ADD COLUMN id_sucursal INT REFERENCES sucursales(id_sucursal) ON DELETE SET NULL;

UPDATE empleados SET id_sucursal = 1 WHERE id_empleado = 1;       -- Carlos   -> Matriz Morelia
UPDATE empleados SET id_sucursal = 2 WHERE id_empleado = 2;       -- Mariana  -> Sede Uruapan
UPDATE empleados SET id_sucursal = 3 WHERE id_empleado IN (3, 4); -- TecnoMorelia -> Oficinas Centro

-- 2. Un usuario (contador del despacho) puede atender varias empresas
CREATE TABLE usuarios_empresas (
    id_usuario INT NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
    id_empresa INT NOT NULL REFERENCES empresas(id_empresa) ON DELETE CASCADE,
    PRIMARY KEY (id_usuario, id_empresa)
);

-- El SUPER_ADMIN del despacho no pertenece a una sola empresa
ALTER TABLE usuarios ALTER COLUMN id_empresa DROP NOT NULL;

-- Copiar las asignaciones actuales
INSERT INTO usuarios_empresas (id_usuario, id_empresa)
SELECT id_usuario, id_empresa FROM usuarios WHERE id_empresa IS NOT NULL;

-- 3. Evitar conceptos duplicados en una nómina
ALTER TABLE nominas_detalles
    ADD CONSTRAINT uk_nomina_empleado_concepto UNIQUE (id_nomina, id_empleado, id_concepto);

-- 4. Origen del registro de asistencia (registro electrónico 2027)
ALTER TABLE asistencias
    ADD COLUMN origen VARCHAR(10) NOT NULL DEFAULT 'MANUAL'
        CHECK (origen IN ('RELOJ', 'APP', 'MANUAL')),
    ADD COLUMN registrado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- 5. Alertas generadas por la IA
CREATE TABLE alertas_ia (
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

-- 6. Vista: contrato vigente (el más reciente) de cada empleado
CREATE VIEW v_contrato_actual AS
SELECT DISTINCT ON (c.id_empleado)
       c.*,
       (c.fecha_fin IS NOT NULL AND c.fecha_fin < CURRENT_DATE) AS vencido
FROM contratos c
ORDER BY c.id_empleado, c.fecha_inicio DESC;

COMMIT;
