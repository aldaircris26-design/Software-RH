-- =============================================================
-- 003: Control de sesiones
--   - Cada inicio de sesión queda registrado.
--   - Un usuario solo puede tener UNA sesión activa.
--   - La sesión se cierra por inactividad o al llegar a su duración máxima.
-- =============================================================
BEGIN;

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

-- Garantía en la base de datos: máximo UNA sesión activa por usuario
CREATE UNIQUE INDEX IF NOT EXISTS uk_una_sesion_activa
    ON sesiones (id_usuario) WHERE activa;

CREATE INDEX IF NOT EXISTS ix_sesiones_usuario ON sesiones (id_usuario, creada_en DESC);

-- Para poder desactivar una cuenta sin borrarla
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ultimo_acceso TIMESTAMP;

COMMIT;
