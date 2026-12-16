import { extraerDocumento } from '../ia/documentos.js';
import { createHash, randomBytes } from 'node:crypto';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { pool } from '../config/db.js';
import { errorHttp } from '../utils.js';
import { periodosPago, DOCUMENTOS, documentos } from './rh.service.js';
import { importeConLetra } from './recibos.service.js';

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const hora = (t) => String(t).slice(0, 5);
const hoyMx = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Mexico_City' }));
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ---------- Horario ----------
export async function horario(idEmpleado) {
  const { rows } = await pool.query('SELECT dia_semana, entrada, salida FROM horarios_empleado WHERE id_empleado = $1 ORDER BY dia_semana', [idEmpleado]);
  const semana = DIAS.map((nombre, dia) => {
    const r = rows.find((x) => x.dia_semana === dia);
    return { dia, nombre, entrada: r ? hora(r.entrada) : null, salida: r ? hora(r.salida) : null, descanso: !r };
  });
  const hoy = hoyMx().getDay();
  const descansos = semana.filter((d) => d.descanso).map((d) => d.nombre);
  // Próximo día de descanso a partir de mañana
  let proximoDescanso = null;
  for (let i = 1; i <= 7 && rows.length; i += 1) { const d = semana[(hoy + i) % 7]; if (d.descanso) { proximoDescanso = { ...d, en_dias: i }; break; } }
  return { definido: rows.length > 0, hoy: semana[hoy], semana, descansos, proximo_descanso: proximoDescanso };
}

export async function guardarHorario(idEmpleado, dias) {
  if (!Array.isArray(dias)) throw errorHttp(400, 'Horario inválido');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM horarios_empleado WHERE id_empleado = $1', [idEmpleado]);
    for (const d of dias) {
      if (d.descanso || !d.entrada || !d.salida) continue;
      if (!/^\d{2}:\d{2}$/.test(d.entrada) || !/^\d{2}:\d{2}$/.test(d.salida)) throw errorHttp(400, `Hora inválida el ${DIAS[d.dia]}`);
      await client.query('INSERT INTO horarios_empleado (id_empleado, dia_semana, entrada, salida) VALUES ($1, $2, $3, $4)', [idEmpleado, d.dia, d.entrada, d.salida]);
    }
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  return horario(idEmpleado);
}

// ---------- Incidencias del periodo de pago actual ----------
export async function incidenciasPeriodo(idEmpleado) {
  const { rows: [e] } = await pool.query(`
    SELECT em.periodicidad_pago, em.dia_pago, em.fecha_base_pago, em.dias_corte FROM empleados e
    JOIN empresas em ON em.id_empresa = e.id_empresa WHERE e.id_empleado = $1`, [idEmpleado]);
  if (!e) throw errorHttp(404, 'Empleado no encontrado');
  const h = hoyMx(); h.setHours(12, 0, 0, 0);
  const [p] = periodosPago(e, h, 1);
  const { rows: [c] } = await pool.query(`
    SELECT COUNT(*) FILTER (WHERE estatus = 'ASISTENCIA')::int AS asistencias,
           COUNT(*) FILTER (WHERE estatus = 'RETARDO')::int AS retardos,
           COUNT(*) FILTER (WHERE estatus = 'FALTA')::int AS faltas,
           COUNT(*) FILTER (WHERE estatus IN ('VACACIONES', 'INCAPACIDAD', 'PERMISO_GOCE'))::int AS justificadas,
           COUNT(*) FILTER (WHERE estatus = 'PERMISO_SIN_GOCE')::int AS sin_goce
    FROM asistencias WHERE id_empleado = $1 AND fecha BETWEEN $2 AND LEAST($3::date, CURRENT_DATE)`, [idEmpleado, p.inicio, p.fin]);
  // El bono de puntualidad se pierde con cualquier retardo o falta del periodo
  return { inicio: p.inicio, fin: p.fin, ...c, bono_puntualidad: c.retardos === 0 && c.faltas === 0 };
}

// ---------- Préstamos del propio empleado ----------
export async function misPrestamos(idEmpleado) {
  const { rows } = await pool.query(`
    SELECT p.id_prestamo, p.monto, p.descuento_periodo, p.saldo, p.motivo, p.fecha_otorgado, p.estado,
           COALESCE(SUM(a.monto), 0) AS pagado, COUNT(a.*)::int AS abonos
    FROM prestamos_empleado p LEFT JOIN prestamos_abonos a ON a.id_prestamo = p.id_prestamo
    WHERE p.id_empleado = $1 AND p.estado <> 'CANCELADO'
    GROUP BY p.id_prestamo ORDER BY p.fecha_otorgado DESC`, [idEmpleado]);
  return rows.map((r) => ({ ...r, periodos_restantes: r.estado === 'ACTIVO' ? Math.ceil(Number(r.saldo) / Number(r.descuento_periodo)) : 0 }));
}

// ---------- Datos de contacto (los edita el empleado; RH recibe el aviso) ----------
const CONTACTO = {
  telefono: 'Teléfono', domicilio: 'Domicilio', contacto_emergencia_nombre: 'Contacto de emergencia',
  contacto_emergencia_parentesco: 'Parentesco', contacto_emergencia_telefono: 'Teléfono de emergencia',
};

export async function actualizarContacto(idEmpleado, datos) {
  const { rows: [e] } = await pool.query(`SELECT ${Object.keys(CONTACTO).join(', ')} FROM empleados WHERE id_empleado = $1`, [idEmpleado]);
  if (!e) throw errorHttp(404, 'Empleado no encontrado');
  const nuevos = {}; const cambios = {};
  for (const [campo, nombre] of Object.entries(CONTACTO)) {
    if (!(campo in datos)) continue;
    const v = String(datos[campo] ?? '').trim().slice(0, campo === 'domicilio' ? 250 : campo.endsWith('nombre') ? 120 : 40) || null;
    if (campo.endsWith('telefono') && v && !/^[\d\s+()-]{8,20}$/.test(v)) throw errorHttp(400, `${nombre}: escribe un número válido`);
    if (v !== (e[campo] ?? null)) { nuevos[campo] = v; cambios[nombre] = { antes: e[campo] ?? null, despues: v }; }
  }
  if (!Object.keys(nuevos).length) return { cambios: 0 };
  const sets = Object.keys(nuevos).map((k, i) => `${k} = $${i + 2}`).join(', ');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`UPDATE empleados SET ${sets} WHERE id_empleado = $1`, [idEmpleado, ...Object.values(nuevos)]);
    await client.query('INSERT INTO cambios_datos_empleado (id_empleado, cambios) VALUES ($1, $2)', [idEmpleado, cambios]);
    await client.query('COMMIT');
  } catch (err) { await client.query('ROLLBACK'); throw err; } finally { client.release(); }
  return { cambios: Object.keys(nuevos).length };
}

export async function cambiosPendientes(alcance) {
  const { rows } = await pool.query(`
    SELECT c.id_cambio, c.id_empleado, c.cambios, c.creado_en, CONCAT_WS(' ', e.nombres, e.primer_apellido) AS nombre
    FROM cambios_datos_empleado c JOIN empleados e ON e.id_empleado = c.id_empleado
    WHERE c.revisado_en IS NULL AND ($1::int[] IS NULL OR e.id_empresa = ANY($1)) ORDER BY c.creado_en DESC`, [alcance]);
  return rows;
}

export async function revisarCambio(idCambio, alcance, usuario) {
  const { rows } = await pool.query(`
    UPDATE cambios_datos_empleado c SET revisado_en = CURRENT_TIMESTAMP, id_usuario_reviso = $3
    FROM empleados e WHERE e.id_empleado = c.id_empleado AND c.id_cambio = $1 AND ($2::int[] IS NULL OR e.id_empresa = ANY($2))
    RETURNING c.id_cambio`, [idCambio, alcance, usuario.id_usuario]);
  if (!rows.length) throw errorHttp(404, 'Aviso no encontrado');
  return { ok: true };
}

// ---------- Expediente: el empleado sube el documento que le falta ----------
// Documentos de los que se pueden leer CURP, RFC, NSS o domicilio
export const LEIBLES = ['INE', 'CURP', 'CONSTANCIA_FISCAL', 'NSS', 'COMPROBANTE_DOMICILIO'];

// Lectura del archivo (IA o reglas sobre el PDF); si no se puede, se guarda el documento de todos modos
export async function leerDatos(tipo, archivo) {
  if (!LEIBLES.includes(tipo)) return null;
  try {
    const r = await Promise.race([extraerDocumento(archivo.buffer, archivo.mimetype),
      new Promise((_, mal) => setTimeout(() => mal(new Error('tiempo')), 25000))]);
    const d = r.datos;
    const utiles = Object.fromEntries(['curp', 'rfc', 'nss', 'domicilio', 'codigo_postal', 'nombres', 'primer_apellido', 'segundo_apellido']
      .filter((k) => d[k]).map((k) => [k, d[k]]));
    return Object.keys(utiles).length ? { metodo: r.metodo, datos: utiles, advertencias: r.advertencias ?? [] } : null;
  } catch {
    return null;
  }
}

export async function subirDocumento(idEmpleado, tipo, archivo, porEmpleado, usuario) {
  if (!DOCUMENTOS[tipo]) throw errorHttp(400, 'Documento no válido');
  const leidos = await leerDatos(tipo, archivo);
  await pool.query(`
    INSERT INTO documentos_empleado (id_empleado, tipo, id_usuario, archivo_nombre, archivo_mime, archivo, subido_por_empleado, revisado_en, datos_extraidos)
    VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 THEN NULL ELSE CURRENT_TIMESTAMP END, $8)
    ON CONFLICT (id_empleado, tipo) DO UPDATE SET entregado_en = CURRENT_DATE, id_usuario = EXCLUDED.id_usuario,
      archivo_nombre = EXCLUDED.archivo_nombre, archivo_mime = EXCLUDED.archivo_mime, archivo = EXCLUDED.archivo,
      subido_por_empleado = EXCLUDED.subido_por_empleado, revisado_en = EXCLUDED.revisado_en, datos_extraidos = EXCLUDED.datos_extraidos`,
  [idEmpleado, tipo, usuario.id_usuario, archivo.originalname.slice(0, 160), archivo.mimetype, archivo.buffer, porEmpleado, leidos]);
  // Un archivo nuevo deja atrás el rechazo anterior
  await pool.query('DELETE FROM documentos_rechazos WHERE id_empleado = $1 AND tipo = $2', [idEmpleado, tipo]);
  return documentos(idEmpleado);
}

export async function archivoDocumento(idEmpleado, tipo) {
  const { rows: [d] } = await pool.query(`SELECT archivo_nombre, archivo_mime, archivo FROM documentos_empleado
    WHERE id_empleado = $1 AND tipo = $2 AND archivo IS NOT NULL`, [idEmpleado, tipo]);
  return d ?? null;
}

// ---------- Avisos, políticas y reglamento ----------
export async function comunicadosDe(idEmpleado) {
  const { rows } = await pool.query(`
    SELECT c.id_comunicado, c.tipo, c.titulo, c.cuerpo, c.requiere_enterado, c.publicado_en, en.enterado_en
    FROM comunicados c JOIN empleados e ON e.id_empleado = $1
    LEFT JOIN comunicados_enterados en ON en.id_comunicado = c.id_comunicado AND en.id_empleado = e.id_empleado
    WHERE c.activo AND (c.id_empresa IS NULL OR c.id_empresa = e.id_empresa)
    ORDER BY (c.requiere_enterado AND en.enterado_en IS NULL) DESC, c.publicado_en DESC`, [idEmpleado]);
  return rows;
}

export async function enterado(idComunicado, idEmpleado) {
  const { rows: [c] } = await pool.query(`
    SELECT c.id_comunicado FROM comunicados c JOIN empleados e ON e.id_empleado = $2
    WHERE c.id_comunicado = $1 AND c.activo AND (c.id_empresa IS NULL OR c.id_empresa = e.id_empresa)`, [idComunicado, idEmpleado]);
  if (!c) throw errorHttp(404, 'Aviso no encontrado');
  await pool.query('INSERT INTO comunicados_enterados (id_comunicado, id_empleado) VALUES ($1, $2) ON CONFLICT DO NOTHING', [idComunicado, idEmpleado]);
  return { ok: true };
}

export async function comunicados(alcance) {
  const { rows } = await pool.query(`
    SELECT c.*, em.nombre_comercial AS empresa,
           (SELECT COUNT(*) FROM empleados e WHERE e.estatus = 'ACTIVO' AND (c.id_empresa IS NULL OR e.id_empresa = c.id_empresa)
              AND ($1::int[] IS NULL OR e.id_empresa = ANY($1)))::int AS destinatarios,
           (SELECT COUNT(*) FROM comunicados_enterados en JOIN empleados e ON e.id_empleado = en.id_empleado
              WHERE en.id_comunicado = c.id_comunicado AND ($1::int[] IS NULL OR e.id_empresa = ANY($1)))::int AS enterados
    FROM comunicados c LEFT JOIN empresas em ON em.id_empresa = c.id_empresa
    WHERE c.activo AND (c.id_empresa IS NULL OR $1::int[] IS NULL OR c.id_empresa = ANY($1))
    ORDER BY c.publicado_en DESC`, [alcance]);
  return rows;
}

export async function pendientesDeEnterado(idComunicado, alcance) {
  const { rows } = await pool.query(`
    SELECT e.id_empleado, CONCAT_WS(' ', e.nombres, e.primer_apellido) AS nombre, en.enterado_en
    FROM comunicados c JOIN empleados e ON e.estatus = 'ACTIVO' AND (c.id_empresa IS NULL OR e.id_empresa = c.id_empresa)
    LEFT JOIN comunicados_enterados en ON en.id_comunicado = c.id_comunicado AND en.id_empleado = e.id_empleado
    WHERE c.id_comunicado = $1 AND ($2::int[] IS NULL OR e.id_empresa = ANY($2))
    ORDER BY en.enterado_en NULLS FIRST, e.nombres`, [idComunicado, alcance]);
  return rows;
}

export async function publicarComunicado(d, usuario) {
  const titulo = String(d.titulo ?? '').trim(); const cuerpo = String(d.cuerpo ?? '').trim();
  if (titulo.length < 3 || cuerpo.length < 10) throw errorHttp(400, 'Escribe un título y el texto del aviso');
  if (!['REGLAMENTO', 'POLITICA', 'COMUNICADO'].includes(d.tipo)) throw errorHttp(400, 'Tipo de aviso no válido');
  const { rows: [c] } = await pool.query(`
    INSERT INTO comunicados (id_empresa, tipo, titulo, cuerpo, requiere_enterado, id_usuario)
    VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
  [d.id_empresa || null, d.tipo, titulo.slice(0, 150), cuerpo.slice(0, 20000), d.requiere_enterado !== false, usuario.id_usuario]);
  return c;
}

export async function archivarComunicado(id, alcance) {
  const { rows } = await pool.query(`UPDATE comunicados SET activo = FALSE WHERE id_comunicado = $1
    AND (id_empresa IS NULL OR $2::int[] IS NULL OR id_empresa = ANY($2)) RETURNING id_comunicado`, [id, alcance]);
  if (!rows.length) throw errorHttp(404, 'Aviso no encontrado');
  return { ok: true };
}

// ---------- Constancia laboral en PDF ----------
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${Number(d)} de ${MESES[Number(m) - 1]} de ${y}`; };
const pesos = (n) => `$${Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function constancia(idEmpleado, conSueldo, usuario) {
  const { rows: [e] } = await pool.query(`
    SELECT e.*, em.razon_social, em.rfc AS rfc_empresa, em.registro_patronal, em.codigo_postal AS cp_empresa,
           p.titulo_puesto AS puesto, d.nombre AS departamento, c.salario_diario, c.tipo_contrato
    FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa
    JOIN puestos p ON p.id_puesto = e.id_puesto JOIN departamentos d ON d.id_departamento = p.id_departamento
    LEFT JOIN v_contrato_actual c ON c.id_empleado = e.id_empleado WHERE e.id_empleado = $1`, [idEmpleado]);
  if (!e) throw errorHttp(404, 'Empleado no encontrado');
  if (e.estatus !== 'ACTIVO') throw errorHttp(409, 'La constancia laboral solo se emite a personal activo');

  const codigo = randomBytes(5).toString('hex').toUpperCase();
  const { rows: [reg] } = await pool.query(`INSERT INTO constancias_laborales (id_empleado, con_sueldo, codigo, id_usuario)
    VALUES ($1, $2, $3, $4) RETURNING folio, emitida_en`, [idEmpleado, conSueldo, codigo, usuario?.id_usuario ?? null]);
  const nombre = [e.nombres, e.primer_apellido, e.segundo_apellido].filter(Boolean).join(' ');
  const hoy = ymd(hoyMx());
  // Sello digital: huella del contenido; RH puede confirmar folio y código en el sistema
  const sello = createHash('sha256').update([reg.folio, codigo, e.rfc_empresa, e.curp, e.nss, hoy, conSueldo].join('|')).digest('hex');
  const qr = await QRCode.toBuffer(`NEXORA-RH-CONSTANCIA|${reg.folio}|${codigo}|${e.rfc_empresa}|${e.numero_empleado}`, { margin: 0, width: 220 });

  const doc = new PDFDocument({ size: 'LETTER', margins: { top: 60, bottom: 60, left: 70, right: 70 }, info: { Title: `Constancia laboral ${nombre}` } });
  const W = doc.page.width - 140; const verde = '#0b6e52'; const gris = '#5b6068'; const tinta = '#17181b';
  // Membrete
  doc.rect(0, 0, doc.page.width, 8).fill(verde);
  doc.fillColor(tinta).font('Helvetica-Bold').fontSize(15).text(e.razon_social, 70, 50, { width: W });
  doc.font('Helvetica').fontSize(8.5).fillColor(gris)
    .text(`RFC ${e.rfc_empresa}${e.registro_patronal ? ` · Registro patronal IMSS ${e.registro_patronal}` : ''}${e.cp_empresa ? ` · C.P. ${e.cp_empresa}` : ''}`);
  doc.moveTo(70, doc.y + 8).lineTo(70 + W, doc.y + 8).lineWidth(0.8).strokeColor('#d6d9d6').stroke();
  doc.moveDown(2.2);
  doc.font('Helvetica').fontSize(10).fillColor(tinta).text(`Expedida el ${fechaLarga(hoy)}`, { align: 'right' });
  doc.text(`Folio: ${String(reg.folio).padStart(6, '0')}`, { align: 'right' });
  doc.moveDown(2);
  doc.font('Helvetica-Bold').fontSize(13).text('CONSTANCIA LABORAL', { align: 'center' });
  doc.moveDown(0.6);
  doc.font('Helvetica-Bold').fontSize(10.5).text('A QUIEN CORRESPONDA:');
  doc.moveDown(1);
  const parrafo = `Por medio de la presente se hace constar que ${nombre.toUpperCase()}, con CURP ${e.curp} y Número de Seguridad Social ${e.nss}, `
    + `presta sus servicios en esta empresa desde el ${fechaLarga(e.fecha_ingreso)}, con una relación laboral por tiempo ${e.tipo_contrato === 'INDETERMINADO' ? 'indeterminado' : 'determinado'}, `
    + `desempeñando el puesto de ${e.puesto} en el área de ${e.departamento}.`;
  doc.font('Helvetica').fontSize(10.5).text(parrafo, { align: 'justify', lineGap: 4 });
  if (conSueldo && e.salario_diario) {
    const mensual = Number(e.salario_diario) * 30.4;
    doc.moveDown(0.8).text(`Percibe un salario diario de ${pesos(e.salario_diario)}, equivalente a un ingreso mensual bruto aproximado de ${pesos(mensual)} (${importeConLetra(mensual)}), más las prestaciones de ley.`, { align: 'justify', lineGap: 4 });
  }
  doc.moveDown(0.8).text('Se extiende la presente a petición del interesado para los fines legales que a su derecho convengan.', { align: 'justify', lineGap: 4 });
  doc.moveDown(4);
  doc.moveTo(70 + W / 2 - 110, doc.y).lineTo(70 + W / 2 + 110, doc.y).lineWidth(0.8).strokeColor('#555').stroke();
  doc.moveDown(0.4).font('Helvetica-Bold').fontSize(10).text('Recursos Humanos', { align: 'center' });
  doc.font('Helvetica').fontSize(9).fillColor(gris).text(e.razon_social, { align: 'center' });

  // Sello digital y QR al pie
  const pieY = doc.page.height - 165;
  doc.roundedRect(70, pieY, W, 95, 6).lineWidth(0.6).strokeColor('#d6d9d6').stroke();
  doc.image(qr, 80, pieY + 10, { width: 75 });
  doc.font('Helvetica-Bold').fontSize(8).fillColor(tinta).text('Sello digital de verificación', 168, pieY + 12, { width: W - 110 });
  doc.font('Courier').fontSize(7).fillColor(gris).text(sello, 168, pieY + 24, { width: W - 110 });
  doc.font('Helvetica').fontSize(7.5).fillColor(gris).text(
    `Folio ${String(reg.folio).padStart(6, '0')} · Código ${codigo}. Documento generado electrónicamente por Nexora Systems RH; `
    + 'el área de Recursos Humanos puede confirmar su autenticidad con el folio y el código.', 168, pieY + 52, { width: W - 110 });
  doc.end();
  return { doc, nombreArchivo: `constancia-laboral-${e.numero_empleado}.pdf` };
}
