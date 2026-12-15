import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { cerrarDeUsuario } from './sesiones.service.js';

export const ROLES = ['SUPER_ADMIN', 'CONTADOR', 'ADMIN_EMPRESA', 'ALMACEN', 'EMPLEADO'];

// Reglas de contraseña: mínimo 10, con mayúscula, minúscula, número y que no contenga el correo
export function validarPassword(pass, correo = '') {
  const p = String(pass ?? '');
  if (p.length < 10) return 'La contraseña debe tener al menos 10 caracteres';
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) {
    return 'La contraseña debe incluir mayúsculas, minúsculas y números';
  }
  const usuario = correo.split('@')[0].toLowerCase();
  if (usuario.length >= 4 && p.toLowerCase().includes(usuario)) return 'La contraseña no puede contener tu correo';
  return null;
}

// Contraseña temporal legible (sin 0/O ni 1/l para evitar confusiones)
export function generarTemporal() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const numeros = '23456789';
  const todo = letras + numeros;
  let p = letras[crypto.randomInt(26)] + letras[26 + crypto.randomInt(23)] + numeros[crypto.randomInt(8)];
  while (p.length < 12) p += todo[crypto.randomInt(todo.length)];
  return [...p].sort(() => crypto.randomInt(3) - 1).join('');
}

export async function crear({ correo, rol, nombre, id_empleado, empresas = [] }) {
  const temporal = generarTemporal();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let idEmpresa = empresas[0] ?? null;
    if (id_empleado) {
      const { rows: [e] } = await client.query('SELECT id_empresa FROM empleados WHERE id_empleado = $1', [id_empleado]);
      if (!e) throw Object.assign(new Error('El empleado no existe'), { status: 400 });
      idEmpresa = e.id_empresa;
      if (!empresas.length) empresas = [e.id_empresa];
    }
    const { rows: [u] } = await client.query(`
      INSERT INTO usuarios (id_empresa, id_empleado, correo, password_hash, rol, nombre, debe_cambiar_password)
      VALUES ($1, $2, LOWER($3), $4, $5, $6, TRUE)
      RETURNING id_usuario, correo, rol`,
      [rol === 'SUPER_ADMIN' ? null : idEmpresa, id_empleado || null, correo.trim(), await bcrypt.hash(temporal, 12), rol, nombre || null]);
    if (rol !== 'SUPER_ADMIN') {
      for (const id of empresas) {
        await client.query('INSERT INTO usuarios_empresas (id_usuario, id_empresa) VALUES ($1, $2) ON CONFLICT DO NOTHING', [u.id_usuario, id]);
      }
    }
    await client.query('COMMIT');
    return { ...u, password_temporal: temporal };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function actualizar(idUsuario, { rol, nombre, empresas }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [u] } = await client.query(`
      UPDATE usuarios SET rol = COALESCE($2, rol), nombre = COALESCE($3, nombre)
      WHERE id_usuario = $1 RETURNING id_usuario, rol`, [idUsuario, rol || null, nombre ?? null]);
    if (!u) return null;
    if (Array.isArray(empresas)) {
      await client.query('DELETE FROM usuarios_empresas WHERE id_usuario = $1', [idUsuario]);
      if (u.rol !== 'SUPER_ADMIN') {
        for (const id of empresas) {
          await client.query('INSERT INTO usuarios_empresas (id_usuario, id_empresa) VALUES ($1, $2)', [idUsuario, id]);
        }
        await client.query('UPDATE usuarios SET id_empresa = $2 WHERE id_usuario = $1', [idUsuario, empresas[0] ?? null]);
      }
    }
    await client.query('COMMIT');
    // Si cambió su rol o sus empresas, que vuelva a entrar con los permisos nuevos
    await cerrarDeUsuario(idUsuario, 'ADMIN');
    return u;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function restablecer(idUsuario) {
  const temporal = generarTemporal();
  const { rows: [u] } = await pool.query(`
    UPDATE usuarios SET password_hash = $2, debe_cambiar_password = TRUE, password_actualizada_en = CURRENT_TIMESTAMP
    WHERE id_usuario = $1 RETURNING id_usuario, correo`, [idUsuario, await bcrypt.hash(temporal, 12)]);
  if (!u) return null;
  await cerrarDeUsuario(idUsuario, 'ADMIN');
  return { ...u, password_temporal: temporal };
}

export async function empleadosSinCuenta() {
  const { rows } = await pool.query(`
    SELECT e.id_empleado, e.numero_empleado, e.nombres, e.primer_apellido, e.correo_institucional,
           em.nombre_comercial AS empresa
    FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa
    WHERE e.estatus = 'ACTIVO' AND NOT EXISTS (SELECT 1 FROM usuarios u WHERE u.id_empleado = e.id_empleado)
    ORDER BY em.nombre_comercial, e.nombres`);
  return rows;
}
