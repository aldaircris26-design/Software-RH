import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { validar, MENSAJES } from '../services/sesiones.service.js';

const SECRET = () => process.env.JWT_SECRET || 'cambia-este-secreto';

// El token lleva el id de la sesión (sid); la sesión real vive en la tabla "sesiones"
export function firmarToken(usuario, sesion) {
  return jwt.sign({ ...usuario, sid: sesion.id_sesion }, SECRET(), {
    expiresIn: Math.max(1, Math.floor((new Date(sesion.expira_en) - Date.now()) / 1000)),
  });
}

const rechazar = (res, motivo) =>
  res.status(401).json({ error: MENSAJES[motivo] ?? 'Vuelve a iniciar sesión', codigo: `SESION_${motivo}` });

// Verifica el token, que la sesión siga activa y carga las empresas del usuario
export async function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) return res.status(401).json({ error: 'Inicia sesión para continuar', codigo: 'SIN_SESION' });

  let payload;
  try {
    payload = jwt.verify(token, SECRET());
  } catch {
    return rechazar(res, 'EXPIRADA');
  }
  if (!payload.sid) return rechazar(res, 'EXPIRADA'); // tokens anteriores a las sesiones

  try {
    const estado = await validar(payload.sid);
    if (!estado.ok) return rechazar(res, estado.motivo);

    let empresas = null; // null = todas (SUPER_ADMIN)
    if (payload.rol !== 'SUPER_ADMIN') {
      // Empresas asignadas (varias para un contador) más la empresa propia del usuario
      const { rows } = await pool.query(`
        SELECT id_empresa FROM usuarios_empresas WHERE id_usuario = $1
        UNION
        SELECT id_empresa FROM usuarios WHERE id_usuario = $1 AND id_empresa IS NOT NULL`,
        [payload.id_usuario]);
      empresas = rows.map((r) => r.id_empresa);
    }
    req.user = { ...payload, empresas };
    next();
  } catch (e) {
    next(e);
  }
}

export const permitir = (...roles) => (req, res, next) =>
  roles.includes(req.user.rol)
    ? next()
    : res.status(403).json({ error: 'Tu rol no tiene permiso para esta acción' });

// Empresas visibles para el usuario (null = todas). Se usa en los WHERE: ($n::int[] IS NULL OR x = ANY($n))
export const alcance = (req) => req.user.empresas;

export function exigirEmpresa(req, idEmpresa) {
  const lista = req.user.empresas;
  if (lista && !lista.includes(Number(idEmpresa))) {
    throw Object.assign(new Error('No tienes acceso a esa empresa'), { status: 403 });
  }
}

export const STAFF = ['SUPER_ADMIN', 'CONTADOR', 'ADMIN_EMPRESA'];
export const NOMINA = ['SUPER_ADMIN', 'CONTADOR'];
