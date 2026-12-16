import { createHash, randomBytes } from 'node:crypto';
import { pool } from '../config/db.js';
import { errorHttp } from '../utils.js';
import { DOCUMENTOS } from './rh.service.js';
import { leerDatos } from './portal.service.js';
import * as empleados from './empleados.service.js';
import * as usuarios from './usuarios.service.js';

/*
 * Alta de nuevos ingresos con enlace de bienvenida: RH genera un enlace de un solo uso, la persona
 * contratada (sin cuenta) captura sus datos y sube sus documentos, y RH revisa y activa al empleado.
 */
const DIAS_VIGENCIA = 7;
const hash = (t) => createHash('sha256').update(t).digest('hex');
const nuevoToken = () => randomBytes(24).toString('base64url');

const REGLAS = {
  nombres: [/^.{2,80}$/, 'Escribe tu nombre'],
  primer_apellido: [/^.{2,60}$/, 'Escribe tu primer apellido'],
  curp: [/^[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$/, 'La CURP debe tener 18 caracteres con formato válido'],
  rfc: [/^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/, 'El RFC debe tener 13 caracteres'],
  nss: [/^\d{11}$/, 'El NSS debe tener 11 dígitos'],
  telefono: [/^[\d\s+()-]{10,20}$/, 'Escribe un teléfono de 10 dígitos'],
  domicilio: [/^.{8,250}$/, 'Escribe tu domicilio completo'],
  codigo_postal: [/^\d{5}$/, 'El código postal lleva 5 dígitos'],
  contacto_emergencia_nombre: [/^.{3,120}$/, 'Escribe a quién avisar en caso de emergencia'],
  contacto_emergencia_telefono: [/^[\d\s+()-]{10,20}$/, 'Escribe el teléfono de emergencia'],
};
const OPCIONALES = ['segundo_apellido', 'contacto_emergencia_parentesco', 'correo_personal'];

async function porToken(token) {
  if (!/^[\w-]{20,64}$/.test(token ?? '')) throw errorHttp(404, 'El enlace no es válido');
  const { rows: [i] } = await pool.query(`
    SELECT i.*, em.nombre_comercial AS empresa, p.titulo_puesto AS puesto, s.nombre AS sucursal
    FROM invitaciones_ingreso i JOIN empresas em ON em.id_empresa = i.id_empresa
    LEFT JOIN puestos p ON p.id_puesto = i.id_puesto LEFT JOIN sucursales s ON s.id_sucursal = i.id_sucursal
    WHERE i.token_hash = $1`, [hash(token)]);
  if (!i) throw errorHttp(404, 'El enlace no es válido o ya fue reemplazado por uno nuevo');
  return i;
}

async function docsDe(idInvitacion) {
  const { rows } = await pool.query(`SELECT tipo, archivo_nombre, datos_extraidos, subido_en FROM invitaciones_documentos
    WHERE id_invitacion = $1`, [idInvitacion]);
  return Object.entries(DOCUMENTOS).map(([tipo, nombre]) => {
    const d = rows.find((r) => r.tipo === tipo);
    return { tipo, nombre, subido: Boolean(d), archivo_nombre: d?.archivo_nombre ?? null, subido_en: d?.subido_en ?? null, datos_leidos: d?.datos_extraidos?.datos ?? null };
  });
}

// ---------- Lado público (la persona contratada, con el enlace) ----------
function abierta(i) {
  if (i.estado === 'ENVIADA' || i.estado === 'ACTIVADA') throw errorHttp(409, 'Ya enviaste tu información. Recursos Humanos te contactará.');
  if (i.estado === 'CANCELADA') throw errorHttp(410, 'Este enlace se canceló. Pide uno nuevo a Recursos Humanos.');
  if (new Date(i.expira_en) < new Date()) throw errorHttp(410, 'El enlace venció. Pide uno nuevo a Recursos Humanos.');
}

export async function verPublico(token) {
  const i = await porToken(token);
  const vencida = i.estado === 'ABIERTA' && new Date(i.expira_en) < new Date();
  return {
    empresa: i.empresa, puesto: i.puesto, sucursal: i.sucursal, nombre: i.nombre,
    estado: vencida ? 'VENCIDA' : i.estado, expira_en: i.expira_en, enviado_en: i.enviado_en,
    datos: i.estado === 'ABIERTA' ? (i.datos ?? {}) : null,
    documentos: i.estado === 'ABIERTA' ? await docsDe(i.id_invitacion) : null,
  };
}

export async function subirPublico(token, tipo, archivo) {
  const i = await porToken(token);
  abierta(i);
  if (!DOCUMENTOS[tipo]) throw errorHttp(400, 'Documento no válido');
  const leidos = await leerDatos(tipo, archivo);
  await pool.query(`
    INSERT INTO invitaciones_documentos (id_invitacion, tipo, archivo_nombre, archivo_mime, archivo, datos_extraidos)
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (id_invitacion, tipo) DO UPDATE SET archivo_nombre = EXCLUDED.archivo_nombre, archivo_mime = EXCLUDED.archivo_mime,
      archivo = EXCLUDED.archivo, datos_extraidos = EXCLUDED.datos_extraidos, subido_en = CURRENT_TIMESTAMP`,
  [i.id_invitacion, tipo, archivo.originalname.slice(0, 160), archivo.mimetype, archivo.buffer, leidos]);
  return { documentos: await docsDe(i.id_invitacion), datos_leidos: leidos?.datos ?? null };
}

export async function quitarPublico(token, tipo) {
  const i = await porToken(token);
  abierta(i);
  await pool.query('DELETE FROM invitaciones_documentos WHERE id_invitacion = $1 AND tipo = $2', [i.id_invitacion, tipo]);
  return { documentos: await docsDe(i.id_invitacion) };
}

// Envío final: después ya no se puede modificar (el enlace es de un solo uso)
export async function enviarPublico(token, entrada) {
  const i = await porToken(token);
  abierta(i);
  const datos = {};
  const errores = [];
  for (const [k, [re, msg]] of Object.entries(REGLAS)) {
    let v = String(entrada?.[k] ?? '').trim().replace(/\s+/g, ' ');
    if (['curp', 'rfc'].includes(k)) v = v.toUpperCase();
    if (k === 'nss' || k === 'codigo_postal') v = v.replace(/\D/g, '');
    if (!re.test(v)) errores.push(msg); else datos[k] = v;
  }
  for (const k of OPCIONALES) {
    const v = String(entrada?.[k] ?? '').trim().slice(0, 160);
    if (v) datos[k] = v;
  }
  if (datos.correo_personal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.correo_personal)) errores.push('El correo no es válido');
  if (datos.curp && datos.rfc && datos.curp.slice(0, 10) !== datos.rfc.slice(0, 10)) errores.push('Los primeros 10 caracteres de la CURP y del RFC deben coincidir');
  if (errores.length) throw Object.assign(errorHttp(400, errores.join('. ')), { errores });
  const { rows: [dup] } = await pool.query('SELECT 1 FROM empleados WHERE UPPER(curp) = $1 OR UPPER(rfc) = $2 OR nss = $3 LIMIT 1', [datos.curp, datos.rfc, datos.nss]);
  if (dup) throw errorHttp(409, 'Esa CURP, RFC o NSS ya está registrada. Comunícate con Recursos Humanos.');
  if (entrada?.aviso_privacidad !== true) throw errorHttp(400, 'Acepta el aviso de privacidad para enviar tus datos');
  await pool.query(`UPDATE invitaciones_ingreso SET datos = $2, estado = 'ENVIADA', enviado_en = CURRENT_TIMESTAMP WHERE id_invitacion = $1`,
    [i.id_invitacion, datos]);
  return { ok: true };
}

// ---------- Lado de RH ----------
export async function listar(alcance) {
  const { rows } = await pool.query(`
    SELECT i.id_invitacion, i.nombre, i.correo, i.estado, i.expira_en, i.enviado_en, i.activado_en, i.creado_en, i.id_empleado,
           em.nombre_comercial AS empresa, p.titulo_puesto AS puesto,
           (SELECT COUNT(*) FROM invitaciones_documentos d WHERE d.id_invitacion = i.id_invitacion)::int AS documentos,
           (i.estado = 'ABIERTA' AND i.expira_en < CURRENT_TIMESTAMP) AS vencida
    FROM invitaciones_ingreso i JOIN empresas em ON em.id_empresa = i.id_empresa LEFT JOIN puestos p ON p.id_puesto = i.id_puesto
    WHERE ($1::int[] IS NULL OR i.id_empresa = ANY($1))
    ORDER BY CASE i.estado WHEN 'ENVIADA' THEN 0 WHEN 'ABIERTA' THEN 1 ELSE 2 END, i.creado_en DESC LIMIT 100`, [alcance]);
  return { invitaciones: rows, total_documentos: Object.keys(DOCUMENTOS).length };
}

export async function crear({ id_empresa, id_puesto, id_sucursal, nombre, correo }, usuario) {
  const n = String(nombre ?? '').trim();
  if (n.length < 3) throw errorHttp(400, 'Escribe el nombre de la persona que vas a contratar');
  const c = String(correo ?? '').trim().toLowerCase();
  if (c && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) throw errorHttp(400, 'El correo no es válido');
  if (id_puesto) {
    const { rows: [p] } = await pool.query('SELECT d.id_empresa FROM puestos p JOIN departamentos d USING (id_departamento) WHERE p.id_puesto = $1', [id_puesto]);
    if (p?.id_empresa !== Number(id_empresa)) throw errorHttp(400, 'El puesto no pertenece a esa empresa');
  }
  const token = nuevoToken();
  const { rows: [i] } = await pool.query(`
    INSERT INTO invitaciones_ingreso (token_hash, id_empresa, id_puesto, id_sucursal, nombre, correo, expira_en, creado_por)
    VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP + make_interval(days => $7), $8) RETURNING id_invitacion, expira_en`,
  [hash(token), id_empresa, id_puesto || null, id_sucursal || null, n, c || null, DIAS_VIGENCIA, usuario.id_usuario]);
  return { ...i, token };
}

async function cargar(id, alcance) {
  const { rows: [i] } = await pool.query(`
    SELECT i.*, em.nombre_comercial AS empresa, p.titulo_puesto AS puesto, p.salario_base_mensual, s.nombre AS sucursal
    FROM invitaciones_ingreso i JOIN empresas em ON em.id_empresa = i.id_empresa
    LEFT JOIN puestos p ON p.id_puesto = i.id_puesto LEFT JOIN sucursales s ON s.id_sucursal = i.id_sucursal
    WHERE i.id_invitacion = $1 AND ($2::int[] IS NULL OR i.id_empresa = ANY($2))`, [id, alcance]);
  if (!i) throw errorHttp(404, 'Invitación no encontrada');
  return i;
}

export async function detalle(id, alcance) {
  const i = await cargar(id, alcance);
  const { rows: [sig] } = await pool.query(`
    SELECT numero_empleado FROM empleados WHERE id_empresa = $1 ORDER BY id_empleado DESC LIMIT 1`, [i.id_empresa]);
  // Número sugerido: el siguiente del último que dio de alta la empresa (VV-016 → VV-017)
  const sugerido = sig?.numero_empleado?.replace(/(\d+)(?!.*\d)/, (m) => String(Number(m) + 1).padStart(m.length, '0')) ?? '';
  const { token_hash: _t, ...resto } = i;
  return { ...resto, documentos: await docsDe(i.id_invitacion), numero_sugerido: sugerido };
}

export async function archivo(id, tipo, alcance) {
  const i = await cargar(id, alcance);
  const { rows: [d] } = await pool.query('SELECT archivo_nombre, archivo_mime, archivo FROM invitaciones_documentos WHERE id_invitacion = $1 AND tipo = $2', [i.id_invitacion, tipo]);
  if (!d) throw errorHttp(404, 'Ese documento no se subió');
  return d;
}

// Enlace nuevo: invalida el anterior y da otros 7 días (por si se perdió o venció)
export async function renovar(id, alcance) {
  const i = await cargar(id, alcance);
  if (i.estado !== 'ABIERTA') throw errorHttp(409, 'Solo se renueva el enlace de una invitación que no se ha enviado');
  const token = nuevoToken();
  const { rows: [r] } = await pool.query(`UPDATE invitaciones_ingreso SET token_hash = $2, expira_en = CURRENT_TIMESTAMP + make_interval(days => $3)
    WHERE id_invitacion = $1 RETURNING id_invitacion, expira_en`, [id, hash(token), DIAS_VIGENCIA]);
  return { ...r, token };
}

export async function cancelar(id, alcance) {
  const i = await cargar(id, alcance);
  if (i.estado === 'ACTIVADA') throw errorHttp(409, 'Esa persona ya es empleado');
  await pool.query("UPDATE invitaciones_ingreso SET estado = 'CANCELADA' WHERE id_invitacion = $1", [id]);
  return { ok: true };
}

// Devuelve la invitación a la persona para que corrija algo (vuelve a quedar abierta con un enlace nuevo)
export async function devolver(id, alcance) {
  const i = await cargar(id, alcance);
  if (i.estado !== 'ENVIADA') throw errorHttp(409, 'Solo se puede devolver una invitación enviada');
  const token = nuevoToken();
  await pool.query(`UPDATE invitaciones_ingreso SET estado = 'ABIERTA', enviado_en = NULL, token_hash = $2,
    expira_en = CURRENT_TIMESTAMP + make_interval(days => $3) WHERE id_invitacion = $1`, [id, hash(token), DIAS_VIGENCIA]);
  return { token };
}

// Activar: crea el empleado con su contrato, pasa los documentos a su expediente y, si se pide, su cuenta del portal
export async function activar(id, d, alcance, usuario) {
  const i = await cargar(id, alcance);
  if (i.estado !== 'ENVIADA') throw errorHttp(409, i.estado === 'ACTIVADA' ? 'Esta persona ya fue activada' : 'La persona todavía no envía sus datos');
  const p = i.datos;
  const errores = [];
  if (!d.numero_empleado) errores.push('Indica el número de empleado');
  if (!d.fecha_ingreso) errores.push('Indica la fecha de ingreso');
  if (!(d.id_puesto || i.id_puesto)) errores.push('Elige el puesto');
  const c = d.contrato ?? {};
  if (!['INDETERMINADO', 'DETERMINADO', 'PRUEBA'].includes(c.tipo_contrato)) errores.push('Elige el tipo de contrato');
  if (!(Number(c.salario_diario) > 0)) errores.push('El salario diario debe ser mayor a 0');
  if (Number(c.salario_diario_integrado) < Number(c.salario_diario)) errores.push('El SDI no puede ser menor al salario diario');
  if (c.tipo_contrato && c.tipo_contrato !== 'INDETERMINADO' && !c.fecha_fin) errores.push('Los contratos determinados o de prueba necesitan fecha de fin');
  const correoInst = String(d.correo_institucional ?? i.correo ?? p.correo_personal ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoInst)) errores.push('Indica un correo válido para el empleado');
  if (errores.length) throw Object.assign(errorHttp(400, errores.join('. ')), { errores });

  let empleado;
  try {
    empleado = await empleados.crear({
      id_empresa: i.id_empresa, id_sucursal: d.id_sucursal || i.id_sucursal, id_puesto: d.id_puesto || i.id_puesto,
      numero_empleado: d.numero_empleado, nombres: p.nombres, primer_apellido: p.primer_apellido, segundo_apellido: p.segundo_apellido,
      curp: p.curp, rfc: p.rfc, nss: p.nss, correo_institucional: correoInst, fecha_ingreso: d.fecha_ingreso, codigo_postal: p.codigo_postal,
      contrato: c,
    });
  } catch (e) {
    if (e.code === '23505') throw errorHttp(409, 'Ya existe un empleado con ese número, CURP, RFC, NSS o correo');
    throw e;
  }
  const client = await pool.connect();
  let cuenta = null;
  try {
    await client.query('BEGIN');
    await client.query(`UPDATE empleados SET telefono = $2, domicilio = $3, contacto_emergencia_nombre = $4,
      contacto_emergencia_parentesco = $5, contacto_emergencia_telefono = $6 WHERE id_empleado = $1`,
    [empleado.id_empleado, p.telefono, p.domicilio, p.contacto_emergencia_nombre, p.contacto_emergencia_parentesco ?? null, p.contacto_emergencia_telefono]);
    // Los documentos que RH ya revisó aquí entran validados al expediente
    await client.query(`
      INSERT INTO documentos_empleado (id_empleado, tipo, id_usuario, archivo_nombre, archivo_mime, archivo, subido_por_empleado, revisado_en, datos_extraidos)
      SELECT $2, tipo, $3, archivo_nombre, archivo_mime, archivo, TRUE, CURRENT_TIMESTAMP, datos_extraidos
      FROM invitaciones_documentos WHERE id_invitacion = $1 ON CONFLICT DO NOTHING`, [i.id_invitacion, empleado.id_empleado, usuario.id_usuario]);
    await client.query(`UPDATE invitaciones_ingreso SET estado = 'ACTIVADA', activado_en = CURRENT_TIMESTAMP, id_empleado = $2 WHERE id_invitacion = $1`,
      [i.id_invitacion, empleado.id_empleado]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
  if (d.crear_cuenta) {
    try {
      cuenta = await usuarios.crear({ correo: correoInst, rol: 'EMPLEADO', nombre: [p.nombres, p.primer_apellido].join(' '), id_empleado: empleado.id_empleado, empresas: [i.id_empresa] });
    } catch (e) {
      cuenta = { error: e.message };
    }
  }
  return { id_empleado: empleado.id_empleado, cuenta: cuenta && !cuenta.error ? { correo: cuenta.correo, password_temporal: cuenta.password_temporal } : cuenta };
}
