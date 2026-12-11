import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { firmarToken, requireAuth } from '../middlewares/auth.js';
import * as sesiones from '../services/sesiones.service.js';
import { validarPassword } from '../services/usuarios.service.js';
import { h, errorHttp } from '../utils.js';

const router = Router();

const infoSesion = (s) => ({
  id_sesion: s.id_sesion,
  inactividad_min: sesiones.config().inactividadMin,
  expira_en: s.expira_en,
});

// Intentos fallidos por correo+IP (en memoria): frena ataques de fuerza bruta
const intentos = new Map();
const MAX_INTENTOS = 5;
const BLOQUEO_MS = 5 * 60 * 1000;

function revisarBloqueo(clave) {
  const r = intentos.get(clave);
  if (r && r.hasta > Date.now()) {
    const min = Math.ceil((r.hasta - Date.now()) / 60000);
    throw errorHttp(429, `Demasiados intentos fallidos. Espera ${min} minuto(s) e intenta de nuevo.`);
  }
}
function registrarFallo(clave) {
  const r = intentos.get(clave) ?? { n: 0, hasta: 0 };
  r.n += 1;
  if (r.n >= MAX_INTENTOS) { r.hasta = Date.now() + BLOQUEO_MS; r.n = 0; }
  intentos.set(clave, r);
}

router.post('/login', h(async (req, res) => {
  const correo = String(req.body.correo ?? '').trim().toLowerCase();
  const password = String(req.body.password ?? '');
  const clave = `${correo}|${req.ip}`;
  revisarBloqueo(clave);

  const { rows: [u] } = await pool.query(`
    SELECT u.*, e.nombres, e.primer_apellido
    FROM usuarios u LEFT JOIN empleados e ON e.id_empleado = u.id_empleado
    WHERE LOWER(u.correo) = $1`, [correo]);

  // Compatibilidad: si una contraseña quedó guardada sin cifrar, se acepta una vez y se cifra
  const guardada = u?.password_hash ?? '';
  const cifrada = guardada.startsWith('$2');
  const valida = Boolean(u) && (cifrada ? await bcrypt.compare(password, guardada) : password === guardada && guardada !== '');
  if (!valida) {
    registrarFallo(clave);
    throw errorHttp(401, 'Correo o contraseña incorrectos');
  }
  intentos.delete(clave);
  if (!cifrada) {
    await pool.query('UPDATE usuarios SET password_hash = $2 WHERE id_usuario = $1',
      [u.id_usuario, await bcrypt.hash(password, 12)]);
  }
  if (!u.activo) throw errorHttp(403, 'Esta cuenta está desactivada. Contacta al administrador.');

  const { sesion, reemplazo } = await sesiones.abrir(u.id_usuario, {
    ip: req.ip?.replace('::ffff:', ''),
    navegador: req.headers['user-agent'],
  });

  const usuario = {
    id_usuario: u.id_usuario,
    correo: u.correo,
    rol: u.rol,
    id_empleado: u.id_empleado,
    nombre: u.nombres ? `${u.nombres} ${u.primer_apellido}` : (u.nombre || u.correo.split('@')[0]),
  };
  res.json({
    token: firmarToken(usuario, sesion),
    usuario: { ...usuario, debe_cambiar_password: u.debe_cambiar_password },
    sesion: infoSesion(sesion),
    aviso: reemplazo ? 'Se cerró tu sesión anterior en otro navegador o dispositivo.' : null,
  });
}));

router.post('/logout', requireAuth, h(async (req, res) => {
  await sesiones.cerrar(req.user.sid, 'LOGOUT');
  res.status(204).end();
}));

router.get('/me', requireAuth, h(async (req, res) => {
  const [{ rows: empresas }, { rows: [s] }, { rows: [cuenta] }] = await Promise.all([
    pool.query(`SELECT id_empresa, nombre_comercial FROM empresas
                WHERE ($1::int[] IS NULL OR id_empresa = ANY($1)) ORDER BY nombre_comercial`, [req.user.empresas]),
    pool.query('SELECT * FROM sesiones WHERE id_sesion = $1', [req.user.sid]),
    pool.query(`SELECT u.correo, u.rol, u.nombre, u.creado_en, u.ultimo_acceso, u.password_actualizada_en,
                       u.debe_cambiar_password, e.id_empleado, e.numero_empleado, e.nombres, e.primer_apellido,
                       e.segundo_apellido, p.titulo_puesto AS puesto, em.nombre_comercial AS empresa
                FROM usuarios u
                LEFT JOIN empleados e ON e.id_empleado = u.id_empleado
                LEFT JOIN puestos p ON p.id_puesto = e.id_puesto
                LEFT JOIN empresas em ON em.id_empresa = COALESCE(e.id_empresa, u.id_empresa)
                WHERE u.id_usuario = $1`, [req.user.id_usuario]),
  ]);
  res.json({ ...req.user, empresas_detalle: empresas, sesion: infoSesion(s), cuenta });
}));

// Cambiar la contraseña propia (pide la actual)
router.post('/cambiar-password', requireAuth, h(async (req, res) => {
  const { actual, nueva } = req.body;
  const { rows: [u] } = await pool.query('SELECT password_hash, correo FROM usuarios WHERE id_usuario = $1', [req.user.id_usuario]);
  if (!u || !(await bcrypt.compare(String(actual ?? ''), u.password_hash))) {
    throw errorHttp(400, 'La contraseña actual no es correcta');
  }
  const problema = validarPassword(nueva, u.correo);
  if (problema) throw errorHttp(400, problema);
  if (await bcrypt.compare(nueva, u.password_hash)) throw errorHttp(400, 'La nueva contraseña debe ser distinta a la actual');

  await pool.query(`
    UPDATE usuarios SET password_hash = $2, password_actualizada_en = CURRENT_TIMESTAMP, debe_cambiar_password = FALSE
    WHERE id_usuario = $1`, [req.user.id_usuario, await bcrypt.hash(nueva, 12)]);
  res.json({ ok: true });
}));

export default router;
