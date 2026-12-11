import { pool } from '../config/db.js';

// Configuración (se puede cambiar en .env)
export const config = () => ({
  inactividadMin: Number(process.env.SESION_INACTIVIDAD_MIN || 30),
  maxHoras: Number(process.env.SESION_MAX_HORAS || 8),
  // 'reemplazar': el nuevo inicio cierra la sesión anterior
  // 'bloquear'  : no se permite entrar mientras haya otra sesión activa
  modoUnica: process.env.SESION_UNICA === 'bloquear' ? 'bloquear' : 'reemplazar',
});

export const MENSAJES = {
  OTRO_INICIO: 'Tu sesión se cerró porque alguien inició sesión con tu cuenta en otro navegador o dispositivo.',
  INACTIVIDAD: 'Tu sesión se cerró por inactividad.',
  EXPIRADA: 'Tu sesión llegó a su duración máxima. Vuelve a iniciar sesión.',
  ADMIN: 'Un administrador cerró tu sesión.',
  LOGOUT: 'Cerraste sesión.',
};

// Cierra las sesiones que ya vencieron (por tiempo máximo o por inactividad)
async function cerrarVencidas(client, idUsuario) {
  const { inactividadMin } = config();
  await client.query(`
    UPDATE sesiones
    SET activa = FALSE, cerrada_en = CURRENT_TIMESTAMP,
        motivo_cierre = CASE WHEN expira_en < CURRENT_TIMESTAMP THEN 'EXPIRADA' ELSE 'INACTIVIDAD' END
    WHERE id_usuario = $1 AND activa
      AND (expira_en < CURRENT_TIMESTAMP
           OR ultima_actividad < CURRENT_TIMESTAMP - make_interval(mins => $2))`,
    [idUsuario, inactividadMin]);
}

// Cierra en todo el sistema las sesiones vencidas (se corre cada minuto y antes de listar)
export async function cerrarVencidasTodas() {
  const { inactividadMin } = config();
  const { rowCount } = await pool.query(`
    UPDATE sesiones
    SET activa = FALSE,
        cerrada_en = LEAST(expira_en, ultima_actividad + make_interval(mins => $1)),
        motivo_cierre = CASE WHEN expira_en < ultima_actividad + make_interval(mins => $1)
                             THEN 'EXPIRADA' ELSE 'INACTIVIDAD' END
    WHERE activa
      AND (expira_en < CURRENT_TIMESTAMP
           OR ultima_actividad < CURRENT_TIMESTAMP - make_interval(mins => $1))`, [inactividadMin]);
  return rowCount;
}

export async function abrir(idUsuario, { ip, navegador }) {
  const { maxHoras, modoUnica } = config();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Bloquea al usuario para que dos inicios simultáneos no choquen
    await client.query('SELECT 1 FROM usuarios WHERE id_usuario = $1 FOR UPDATE', [idUsuario]);
    await cerrarVencidas(client, idUsuario);

    const { rows: [activa] } = await client.query(
      'SELECT * FROM sesiones WHERE id_usuario = $1 AND activa', [idUsuario]);
    if (activa) {
      if (modoUnica === 'bloquear') {
        throw Object.assign(new Error(
          `Ya hay una sesión activa con esta cuenta (desde ${activa.ip ?? 'otro equipo'}). ` +
          'Ciérrala ahí o espera a que expire por inactividad.'), { status: 409, codigo: 'SESION_ACTIVA' });
      }
      await client.query(`
        UPDATE sesiones SET activa = FALSE, cerrada_en = CURRENT_TIMESTAMP, motivo_cierre = 'OTRO_INICIO'
        WHERE id_sesion = $1`, [activa.id_sesion]);
    }

    const { rows: [nueva] } = await client.query(`
      INSERT INTO sesiones (id_usuario, expira_en, ip, navegador)
      VALUES ($1, CURRENT_TIMESTAMP + make_interval(hours => $2), $3, $4)
      RETURNING *`, [idUsuario, maxHoras, ip, navegador?.slice(0, 255)]);
    await client.query('UPDATE usuarios SET ultimo_acceso = CURRENT_TIMESTAMP WHERE id_usuario = $1', [idUsuario]);
    await client.query('COMMIT');
    return { sesion: nueva, reemplazo: Boolean(activa) };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

/*
 * Valida la sesión en cada petición. Devuelve { ok: true } o { ok: false, motivo }.
 * Si sigue vigente, registra la actividad (como máximo una vez cada 30 s).
 */
export async function validar(idSesion) {
  const { inactividadMin } = config();
  const { rows: [s] } = await pool.query(`
    SELECT s.*, u.activo AS usuario_activo,
           s.expira_en < CURRENT_TIMESTAMP AS vencida,
           s.ultima_actividad < CURRENT_TIMESTAMP - make_interval(mins => $2) AS inactiva
    FROM sesiones s JOIN usuarios u ON u.id_usuario = s.id_usuario
    WHERE s.id_sesion = $1`, [idSesion, inactividadMin]);

  if (!s) return { ok: false, motivo: 'EXPIRADA' };
  if (!s.activa) return { ok: false, motivo: s.motivo_cierre ?? 'EXPIRADA' };

  const motivo = !s.usuario_activo ? 'ADMIN' : s.vencida ? 'EXPIRADA' : s.inactiva ? 'INACTIVIDAD' : null;
  if (motivo) {
    await cerrar(idSesion, motivo);
    return { ok: false, motivo };
  }

  await pool.query(`
    UPDATE sesiones SET ultima_actividad = CURRENT_TIMESTAMP
    WHERE id_sesion = $1 AND ultima_actividad < CURRENT_TIMESTAMP - INTERVAL '30 seconds'`, [idSesion]);
  return { ok: true, sesion: s };
}

export async function cerrar(idSesion, motivo) {
  const { rowCount } = await pool.query(`
    UPDATE sesiones SET activa = FALSE, cerrada_en = CURRENT_TIMESTAMP, motivo_cierre = $2
    WHERE id_sesion = $1 AND activa`, [idSesion, motivo]);
  return rowCount;
}

export async function cerrarDeUsuario(idUsuario, motivo) {
  await pool.query(`
    UPDATE sesiones SET activa = FALSE, cerrada_en = CURRENT_TIMESTAMP, motivo_cierre = $2
    WHERE id_usuario = $1 AND activa`, [idUsuario, motivo]);
}

// Usuarios con el estado de su sesión actual (para el administrador)
export async function usuariosConSesion() {
  const { inactividadMin } = config();
  await cerrarVencidasTodas();
  const { rows } = await pool.query(`
    SELECT u.id_usuario, u.correo, u.rol, u.activo, u.ultimo_acceso,
           COALESCE(e.nombres || ' ' || e.primer_apellido, u.nombre, split_part(u.correo, '@', 1)) AS nombre,
           u.debe_cambiar_password, u.creado_en, u.id_empleado,
           (SELECT COALESCE(json_agg(ue.id_empresa ORDER BY ue.id_empresa), '[]'::json)
            FROM usuarios_empresas ue WHERE ue.id_usuario = u.id_usuario) AS ids_empresas,
           (SELECT string_agg(em.nombre_comercial, ' · ' ORDER BY em.nombre_comercial)
            FROM usuarios_empresas ue JOIN empresas em ON em.id_empresa = ue.id_empresa
            WHERE ue.id_usuario = u.id_usuario) AS empresas,
           s.id_sesion, s.creada_en, s.ultima_actividad, s.expira_en, s.ip, s.navegador,
           (s.ultima_actividad + make_interval(mins => $1)) AS cierra_por_inactividad
    FROM usuarios u
    LEFT JOIN empleados e ON e.id_empleado = u.id_empleado
    LEFT JOIN sesiones s ON s.id_usuario = u.id_usuario AND s.activa
         AND s.expira_en > CURRENT_TIMESTAMP
         AND s.ultima_actividad > CURRENT_TIMESTAMP - make_interval(mins => $1)
    ORDER BY (s.id_sesion IS NULL), u.rol, u.correo`, [inactividadMin]);
  return rows;
}

export async function historial(limite = 50) {
  await cerrarVencidasTodas();
  const { rows } = await pool.query(`
    SELECT s.id_sesion, s.creada_en, s.cerrada_en, s.ultima_actividad, s.ip, s.navegador,
           s.activa, s.motivo_cierre, u.correo, u.rol
    FROM sesiones s JOIN usuarios u ON u.id_usuario = s.id_usuario
    ORDER BY s.creada_en DESC LIMIT $1`, [limite]);
  return rows;
}

export async function cambiarActivo(idUsuario, activo) {
  const { rows } = await pool.query(
    'UPDATE usuarios SET activo = $2 WHERE id_usuario = $1 RETURNING id_usuario, correo, activo',
    [idUsuario, activo]);
  if (rows[0] && !activo) await cerrarDeUsuario(idUsuario, 'ADMIN');
  return rows[0];
}
