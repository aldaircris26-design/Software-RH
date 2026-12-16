import { pool } from '../config/db.js';
import { calcularImpuestos } from './impuestos.service.js';
import { errorHttp } from '../utils.js';
import { diasPorAntiguedad, saldoVacaciones } from './permisos.service.js';

/*
 * Recursos Humanos: calendario de pagos, aguinaldo, horas extra, préstamos,
 * documentos del expediente, avisos, bajas e indicadores.
 * Los cálculos siguen la Ley Federal del Trabajo, pero son estimaciones de apoyo:
 * lo fiscal (ISR, IMSS) lo confirma el contador.
 */

export const DOCUMENTOS = {
  INE: 'Identificación oficial (INE)',
  CURP: 'CURP',
  ACTA_NACIMIENTO: 'Acta de nacimiento',
  COMPROBANTE_DOMICILIO: 'Comprobante de domicilio',
  CONSTANCIA_FISCAL: 'Constancia de situación fiscal',
  NSS: 'Número de Seguridad Social (constancia IMSS)',
  CONTRATO_FIRMADO: 'Contrato firmado',
};

// ---------- Fechas ----------
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const aFecha = (iso) => new Date(`${String(iso).slice(0, 10)}T12:00:00`);
const sumar = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const hoy = () => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; };

// N-ésimo lunes del mes (para los descansos que la LFT mueve a lunes)
function lunesNumero(anio, mes, n) {
  const d = new Date(anio, mes, 1, 12);
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  d.setDate(d.getDate() + (n - 1) * 7);
  return ymd(d);
}

// Días de descanso obligatorio (art. 74 LFT)
export function festivos(anio) {
  const f = [`${anio}-01-01`, lunesNumero(anio, 1, 1), lunesNumero(anio, 2, 3), `${anio}-05-01`, `${anio}-09-16`,
    lunesNumero(anio, 10, 3), `${anio}-12-25`];
  if ((anio - 2024) % 6 === 0) f.push(`${anio}-10-01`); // cambio del Poder Ejecutivo federal
  return new Set(f);
}
const esHabil = (d) => d.getDay() !== 0 && d.getDay() !== 6 && !festivos(d.getFullYear()).has(ymd(d));
const habilAnterior = (d) => { let x = new Date(d); while (!esHabil(x)) x = sumar(x, -1); return x; };
const restarHabiles = (d, n) => { let x = new Date(d); let k = n; while (k > 0) { x = sumar(x, -1); if (esHabil(x)) k -= 1; } return x; };

// Periodos de pago de una empresa a partir de una fecha
export function periodosPago(empresa, desde = hoy(), cantidad = 6) {
  const lista = [];
  const tipo = empresa.periodicidad_pago ?? 'QUINCENAL';
  if (tipo === 'QUINCENAL') {
    let y = desde.getFullYear(); let m = desde.getMonth(); let primera = desde.getDate() <= 15;
    while (lista.length < cantidad) {
      const ini = new Date(y, m, primera ? 1 : 16, 12);
      const fin = primera ? new Date(y, m, 15, 12) : new Date(y, m + 1, 0, 12);
      lista.push({ inicio: ini, fin, oficial: fin });
      if (!primera) { m += 1; if (m > 11) { m = 0; y += 1; } }
      primera = !primera;
    }
  } else {
    const paso = tipo === 'SEMANAL' ? 7 : 14;
    const dia = Number(empresa.dia_pago) || 5; // ISO: 1 lunes … 7 domingo
    let pago;
    if (tipo === 'CATORCENAL' && empresa.fecha_base_pago) {
      pago = aFecha(empresa.fecha_base_pago);
      while (pago < desde) pago = sumar(pago, 14);
      while (sumar(pago, -14) >= desde) pago = sumar(pago, -14);
    } else {
      pago = new Date(desde);
      while (((pago.getDay() + 6) % 7) + 1 !== dia) pago = sumar(pago, 1);
    }
    while (lista.length < cantidad) {
      lista.push({ inicio: sumar(pago, -(paso - 1)), fin: pago, oficial: pago });
      pago = sumar(pago, paso);
    }
  }
  return lista.map((p) => {
    const pagoReal = habilAnterior(p.oficial);
    return {
      inicio: ymd(p.inicio), fin: ymd(p.fin), fecha_pago: ymd(pagoReal),
      movido: ymd(pagoReal) !== ymd(p.oficial),
      corte: ymd(restarHabiles(pagoReal, Number(empresa.dias_corte ?? 2))),
    };
  });
}

async function empresasDe(alcance) {
  const { rows } = await pool.query(`SELECT * FROM empresas WHERE ($1::int[] IS NULL OR id_empresa = ANY($1)) ORDER BY nombre_comercial`, [alcance]);
  return rows;
}

// Calendario de pagos por empresa, con el estado de la nómina de cada periodo
export async function calendario(alcance) {
  const empresas = await empresasDe(alcance);
  const salida = [];
  for (const e of empresas) {
    const periodos = periodosPago(e, sumar(hoy(), -20), 6);
    const { rows: nominas } = await pool.query(`
      SELECT id_nomina, fecha_inicio, fecha_fin, fecha_pago, estatus FROM nominas_cabecera
      WHERE id_empresa = $1 AND tipo_periodo <> 'EXTRAORDINARIA' AND estatus <> 'CANCELADA'`, [e.id_empresa]);
    salida.push({
      id_empresa: e.id_empresa, empresa: e.nombre_comercial, periodicidad_pago: e.periodicidad_pago,
      dia_pago: e.dia_pago, fecha_base_pago: e.fecha_base_pago, dias_corte: e.dias_corte,
      periodos: periodos.map((p) => ({
        ...p,
        nomina: nominas.find((n) => n.fecha_fin >= p.inicio && n.fecha_inicio <= p.fin) ?? null,
      })),
    });
  }
  return salida;
}

export async function configurarPago(idEmpresa, d) {
  const tipo = String(d.periodicidad_pago ?? '').toUpperCase();
  if (!['SEMANAL', 'CATORCENAL', 'QUINCENAL'].includes(tipo)) throw errorHttp(400, 'Periodicidad no válida');
  const dia = Number(d.dia_pago) || 5;
  if (dia < 1 || dia > 7) throw errorHttp(400, 'Día de pago no válido');
  const corte = Math.min(Math.max(Number(d.dias_corte ?? 2), 0), 10);
  const { rows: [e] } = await pool.query(`
    UPDATE empresas SET periodicidad_pago = $2, dia_pago = $3, fecha_base_pago = $4, dias_corte = $5
    WHERE id_empresa = $1 RETURNING *`, [idEmpresa, tipo, dia, d.fecha_base_pago || null, corte]);
  return e;
}

// ---------- Aguinaldo (art. 87 LFT: 15 días, antes del 20 de diciembre) ----------
export async function aguinaldo(alcance, anio = hoy().getFullYear()) {
  const inicio = `${anio}-01-01`; const fin = `${anio}-12-31`;
  const { rows } = await pool.query(`
    SELECT e.id_empleado, e.id_empresa, em.nombre_comercial AS empresa, e.numero_empleado,
           CONCAT_WS(' ', e.nombres, e.primer_apellido, e.segundo_apellido) AS nombre, e.fecha_ingreso,
           c.salario_diario,
           ($3::date - GREATEST(e.fecha_ingreso, $2::date) + 1) AS dias_en_anio
    FROM empleados e
    JOIN empresas em ON em.id_empresa = e.id_empresa
    LEFT JOIN v_contrato_actual c ON c.id_empleado = e.id_empleado
    WHERE e.estatus = 'ACTIVO' AND e.fecha_ingreso <= $3 AND ($1::int[] IS NULL OR e.id_empresa = ANY($1))
    ORDER BY em.nombre_comercial, e.numero_empleado`, [alcance, inicio, fin]);
  const { rows: pagadas } = await pool.query(`
    SELECT id_empresa, id_nomina, estatus FROM nominas_cabecera
    WHERE tipo_periodo = 'EXTRAORDINARIA' AND periodo_nombre = $1 AND estatus <> 'CANCELADA'`, [`Aguinaldo ${anio}`]);
  const empleados = rows.map((r) => {
    const dias = Math.min(Number(r.dias_en_anio), 365);
    const diasAguinaldo = Math.round((15 * dias / 365) * 100) / 100;
    return { ...r, dias_trabajados: dias, dias_aguinaldo: diasAguinaldo,
      monto: Math.round(diasAguinaldo * Number(r.salario_diario || 0) * 100) / 100 };
  });
  return {
    anio,
    fecha_limite: `${anio}-12-20`,
    total: Math.round(empleados.reduce((t, e) => t + e.monto, 0) * 100) / 100,
    empleados,
    nominas: pagadas,
  };
}

export async function generarNominaAguinaldo(idEmpresa, alcance, anio = hoy().getFullYear()) {
  const datos = await aguinaldo([idEmpresa], anio);
  if (alcance && !alcance.includes(idEmpresa)) throw errorHttp(403, 'No tienes acceso a esa empresa');
  if (datos.nominas.some((n) => n.id_empresa === idEmpresa)) throw errorHttp(409, `Ya existe la nómina de aguinaldo ${anio} de esta empresa`);
  const lista = datos.empleados.filter((e) => e.id_empresa === idEmpresa && e.monto > 0);
  if (!lista.length) throw errorHttp(400, 'No hay empleados activos con salario para calcular aguinaldo');
  const pago = ymd(habilAnterior(aFecha(`${anio}-12-19`)));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [n] } = await client.query(`
      INSERT INTO nominas_cabecera (id_empresa, periodo_nombre, tipo_periodo, fecha_inicio, fecha_fin, fecha_pago, estatus)
      VALUES ($1, $2, 'EXTRAORDINARIA', $3, $4, $5, 'CALCULADA') RETURNING *`,
    [idEmpresa, `Aguinaldo ${anio}`, `${anio}-01-01`, `${anio}-12-31`, pago]);
    for (const e of lista) {
      await client.query(`INSERT INTO nominas_detalles (id_nomina, id_empleado, id_concepto, monto)
        SELECT $1, $2, id_concepto, $3 FROM conceptos_nomina WHERE codigo = 'P006'`, [n.id_nomina, e.id_empleado, e.monto]);
    }
    await calcularImpuestos(client, n);
    await client.query('COMMIT');
    return { ...n, empleados: lista.length };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// ---------- Horas extra (art. 67 y 68 LFT) ----------
// Se cuentan en bloques de media hora por encima de 8 h efectivas (se descuenta 1 h de comida
// en turnos de más de 8.5 h). Por semana, las primeras 9 horas se pagan dobles y las demás triples.
const horas = (t) => { if (!t) return null; const [h, m] = String(t).split(':').map(Number); return h + m / 60; };
export async function horasExtra(client, idEmpresa, inicio, fin) {
  const { rows } = await client.query(`
    SELECT a.id_empleado, a.fecha, a.hora_entrada, a.hora_salida, c.salario_diario
    FROM asistencias a JOIN empleados e ON e.id_empleado = a.id_empleado
    JOIN v_contrato_actual c ON c.id_empleado = e.id_empleado
    WHERE e.id_empresa = $1 AND a.fecha BETWEEN $2 AND $3 AND a.estatus IN ('ASISTENCIA', 'RETARDO')
      AND a.hora_entrada IS NOT NULL AND a.hora_salida IS NOT NULL`, [idEmpresa, inicio, fin]);
  const porSemana = new Map();
  for (const r of rows) {
    let duracion = horas(r.hora_salida) - horas(r.hora_entrada);
    if (duracion < 0) duracion += 24;
    const efectivas = duracion > 8.5 ? duracion - 1 : duracion;
    const extra = Math.floor(Math.max(0, efectivas - 8) * 2) / 2;
    if (!extra) continue;
    const d = aFecha(r.fecha); const lunes = ymd(sumar(d, -((d.getDay() + 6) % 7)));
    const k = `${r.id_empleado}|${lunes}`;
    porSemana.set(k, { id_empleado: r.id_empleado, sd: Number(r.salario_diario), horas: (porSemana.get(k)?.horas ?? 0) + extra });
  }
  const porEmpleado = new Map();
  for (const s of porSemana.values()) {
    const x = porEmpleado.get(s.id_empleado) ?? { id_empleado: s.id_empleado, dobles: 0, triples: 0, monto_dobles: 0, monto_triples: 0 };
    const dobles = Math.min(s.horas, 9); const triples = Math.max(s.horas - 9, 0);
    const hora = s.sd / 8;
    x.dobles += dobles; x.triples += triples;
    x.monto_dobles += dobles * hora * 2; x.monto_triples += triples * hora * 3;
    porEmpleado.set(s.id_empleado, x);
  }
  return [...porEmpleado.values()];
}

// Prima vacacional de las vacaciones aprobadas que caen en el periodo (25 % del salario de esos días)
export async function primasVacacionales(client, idEmpresa, inicio, fin) {
  const { rows } = await client.query(`
    SELECT s.id_empleado, s.fecha_inicio, s.fecha_fin, c.salario_diario
    FROM solicitudes_permisos s JOIN empleados e ON e.id_empleado = s.id_empleado
    JOIN v_contrato_actual c ON c.id_empleado = e.id_empleado
    WHERE e.id_empresa = $1 AND s.tipo = 'VACACIONES' AND s.estado_aprobacion = 'APROBADO'
      AND s.fecha_inicio <= $3 AND s.fecha_fin >= $2`, [idEmpresa, inicio, fin]);
  const mapa = new Map();
  for (const r of rows) {
    let dias = 0;
    for (let d = aFecha(r.fecha_inicio > inicio ? r.fecha_inicio : inicio); ymd(d) <= (r.fecha_fin < fin ? r.fecha_fin : fin); d = sumar(d, 1)) {
      if (d.getDay() !== 0 && d.getDay() !== 6) dias += 1;
    }
    mapa.set(r.id_empleado, (mapa.get(r.id_empleado) ?? 0) + dias * Number(r.salario_diario) * 0.25);
  }
  return mapa;
}

// ---------- Préstamos ----------
export async function salarioMinimo(anio = hoy().getFullYear()) {
  const { rows: [p] } = await pool.query('SELECT * FROM parametros_anuales WHERE anio <= $1 ORDER BY anio DESC LIMIT 1', [anio]);
  return Number(p?.salario_minimo ?? 0);
}

// Descuento del periodo respetando el tope legal (art. 110 fr. I: hasta 30 % del excedente del salario mínimo)
export async function descuentosPrestamo(client, idEmpresa, diasPeriodo) {
  const sm = await salarioMinimo();
  const { rows } = await client.query(`
    SELECT p.id_empleado, SUM(LEAST(p.descuento_periodo, p.saldo)) AS pedido, MAX(c.salario_diario) AS sd
    FROM prestamos_empleado p JOIN empleados e ON e.id_empleado = p.id_empleado
    JOIN v_contrato_actual c ON c.id_empleado = e.id_empleado
    WHERE e.id_empresa = $1 AND p.estado = 'ACTIVO' AND e.estatus = 'ACTIVO'
    GROUP BY p.id_empleado`, [idEmpresa]);
  return rows.map((r) => {
    const tope = Math.max(0, (Number(r.sd) - sm) * diasPeriodo * 0.3);
    return { id_empleado: r.id_empleado, monto: Math.round(Math.min(Number(r.pedido), tope) * 100) / 100, tope };
  }).filter((r) => r.monto > 0);
}

// Al pagar la nómina, los descuentos se abonan a los préstamos (el más antiguo primero)
export async function aplicarAbonos(client, idNomina) {
  const { rows } = await client.query(`
    SELECT d.id_empleado, d.monto FROM nominas_detalles d JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
    WHERE d.id_nomina = $1 AND c.codigo = 'D003'`, [idNomina]);
  for (const r of rows) {
    let resta = Number(r.monto);
    const { rows: prestamos } = await client.query(`SELECT * FROM prestamos_empleado WHERE id_empleado = $1 AND estado = 'ACTIVO'
      ORDER BY fecha_otorgado, id_prestamo FOR UPDATE`, [r.id_empleado]);
    for (const p of prestamos) {
      if (resta <= 0) break;
      const abono = Math.min(resta, Number(p.saldo));
      resta -= abono;
      await client.query('INSERT INTO prestamos_abonos (id_prestamo, id_nomina, monto) VALUES ($1, $2, $3)', [p.id_prestamo, idNomina, abono]);
      await client.query(`UPDATE prestamos_empleado SET saldo = saldo - $2,
        estado = CASE WHEN saldo - $2 <= 0 THEN 'LIQUIDADO' ELSE estado END WHERE id_prestamo = $1`, [p.id_prestamo, abono]);
    }
  }
}

export async function prestamos(alcance) {
  const { rows } = await pool.query(`
    SELECT p.*, e.id_empresa, em.nombre_comercial AS empresa, e.numero_empleado,
           CONCAT_WS(' ', e.nombres, e.primer_apellido) AS nombre,
           (SELECT COUNT(*)::int FROM prestamos_abonos a WHERE a.id_prestamo = p.id_prestamo) AS abonos
    FROM prestamos_empleado p JOIN empleados e ON e.id_empleado = p.id_empleado
    JOIN empresas em ON em.id_empresa = e.id_empresa
    WHERE ($1::int[] IS NULL OR e.id_empresa = ANY($1))
    ORDER BY (p.estado = 'ACTIVO') DESC, p.fecha_otorgado DESC`, [alcance]);
  return rows;
}

export async function crearPrestamo(d, usuario) {
  const monto = Number(d.monto); const desc = Number(d.descuento_periodo);
  if (!(monto > 0) || !(desc > 0)) throw errorHttp(400, 'Indica el monto y cuánto se descuenta por periodo');
  if (desc > monto) throw errorHttp(400, 'El descuento por periodo no puede ser mayor al préstamo');
  const { rows: [p] } = await pool.query(`
    INSERT INTO prestamos_empleado (id_empleado, monto, descuento_periodo, saldo, motivo, fecha_otorgado, id_usuario)
    VALUES ($1, $2, $3, $2, $4, COALESCE($5::date, CURRENT_DATE), $6) RETURNING *`,
  [d.id_empleado, monto, desc, d.motivo || null, d.fecha_otorgado || null, usuario.id_usuario]);
  return p;
}

export async function cancelarPrestamo(id, alcance) {
  const { rows: [p] } = await pool.query(`
    UPDATE prestamos_empleado p SET estado = 'CANCELADO' FROM empleados e
    WHERE p.id_prestamo = $1 AND e.id_empleado = p.id_empleado AND p.estado = 'ACTIVO'
      AND ($2::int[] IS NULL OR e.id_empresa = ANY($2)) RETURNING p.*`, [id, alcance]);
  if (!p) throw errorHttp(404, 'Préstamo no encontrado o ya cerrado');
  return p;
}

// ---------- Documentos del expediente ----------
export async function documentos(idEmpleado) {
  const [{ rows }, { rows: rechazos }] = await Promise.all([
    pool.query(`SELECT tipo, entregado_en, archivo_nombre, subido_por_empleado, revisado_en, datos_extraidos, archivo IS NOT NULL AS tiene_archivo
      FROM documentos_empleado WHERE id_empleado = $1`, [idEmpleado]),
    pool.query(`SELECT DISTINCT ON (tipo) tipo, motivo, creado_en FROM documentos_rechazos WHERE id_empleado = $1
      ORDER BY tipo, creado_en DESC`, [idEmpleado]),
  ]);
  return Object.entries(DOCUMENTOS).map(([tipo, nombre]) => {
    const d = rows.find((r) => r.tipo === tipo);
    const r = !d ? rechazos.find((x) => x.tipo === tipo) : null;
    return { tipo, nombre, entregado_en: d?.entregado_en ?? null, tiene_archivo: d?.tiene_archivo ?? false,
      archivo_nombre: d?.archivo_nombre ?? null, subido_por_empleado: d?.subido_por_empleado ?? false,
      en_revision: Boolean(d?.subido_por_empleado && !d?.revisado_en),
      datos_leidos: d?.datos_extraidos?.datos ?? null,
      rechazo: r ? { motivo: r.motivo, fecha: r.creado_en } : null };
  });
}

// RH valida o rechaza un documento que subió el empleado; si lo rechaza, vuelve a quedar pendiente con el motivo
export async function revisarDocumento(idEmpleado, tipo, aprobar, motivo, usuario) {
  if (!DOCUMENTOS[tipo]) throw errorHttp(400, 'Documento no válido');
  if (aprobar) {
    const { rowCount } = await pool.query(`UPDATE documentos_empleado SET revisado_en = CURRENT_TIMESTAMP, id_usuario = $3
      WHERE id_empleado = $1 AND tipo = $2`, [idEmpleado, tipo, usuario.id_usuario]);
    if (!rowCount) throw errorHttp(404, 'Ese documento no se ha entregado');
  } else {
    if (String(motivo ?? '').trim().length < 3) throw errorHttp(400, 'Escribe por qué se rechaza, para que el empleado lo corrija');
    const { rowCount } = await pool.query('DELETE FROM documentos_empleado WHERE id_empleado = $1 AND tipo = $2', [idEmpleado, tipo]);
    if (!rowCount) throw errorHttp(404, 'Ese documento no se ha entregado');
    await pool.query('INSERT INTO documentos_rechazos (id_empleado, tipo, motivo, id_usuario) VALUES ($1, $2, $3, $4)',
      [idEmpleado, tipo, String(motivo).trim().slice(0, 300), usuario.id_usuario]);
  }
  return documentos(idEmpleado);
}

// Pasa a la ficha los datos leídos de un documento (solo los que tienen formato válido)
const CAMPOS_LEIDOS = {
  curp: [/^[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$/, 'CURP'], rfc: [/^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/, 'RFC'],
  nss: [/^\d{11}$/, 'NSS'], codigo_postal: [/^\d{5}$/, 'Código postal'], domicilio: [/^.{8,250}$/, 'Domicilio'],
};
export async function aplicarDatosDocumento(idEmpleado, tipo, campos) {
  const { rows: [d] } = await pool.query('SELECT datos_extraidos FROM documentos_empleado WHERE id_empleado = $1 AND tipo = $2', [idEmpleado, tipo]);
  const leidos = d?.datos_extraidos?.datos;
  if (!leidos) throw errorHttp(404, 'De ese documento no se leyeron datos');
  const nuevos = {};
  for (const [k, [re]] of Object.entries(CAMPOS_LEIDOS)) {
    if (campos?.length && !campos.includes(k)) continue;
    const v = k === 'domicilio' ? leidos[k] : String(leidos[k] ?? '').toUpperCase();
    if (v && re.test(v)) nuevos[k] = v;
  }
  if (!Object.keys(nuevos).length) throw errorHttp(400, 'Los datos leídos no tienen un formato válido para pasarlos a la ficha');
  const sets = Object.keys(nuevos).map((k, i) => `${k} = $${i + 2}`).join(', ');
  try {
    await pool.query(`UPDATE empleados SET ${sets} WHERE id_empleado = $1`, [idEmpleado, ...Object.values(nuevos)]);
  } catch (e) {
    if (e.code === '23505') throw errorHttp(409, 'Esa CURP, RFC o NSS ya está registrada en otro empleado');
    throw e;
  }
  return { aplicados: Object.keys(nuevos).map((k) => CAMPOS_LEIDOS[k][1]) };
}

// Documentos que subieron los empleados y esperan la revisión de RH
export async function documentosPorRevisar(alcance) {
  const { rows } = await pool.query(`
    SELECT d.id_empleado, d.tipo, d.entregado_en, CONCAT_WS(' ', e.nombres, e.primer_apellido) AS nombre
    FROM documentos_empleado d JOIN empleados e ON e.id_empleado = d.id_empleado
    WHERE d.subido_por_empleado AND d.revisado_en IS NULL AND ($1::int[] IS NULL OR e.id_empresa = ANY($1))
    ORDER BY d.entregado_en`, [alcance]);
  return rows.map((r) => ({ ...r, documento: DOCUMENTOS[r.tipo] ?? r.tipo }));
}

export async function marcarDocumento(idEmpleado, tipo, entregado, usuario) {
  if (!DOCUMENTOS[tipo]) throw errorHttp(400, 'Documento no válido');
  if (entregado) {
    await pool.query(`INSERT INTO documentos_empleado (id_empleado, tipo, id_usuario, revisado_en) VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
      ON CONFLICT (id_empleado, tipo) DO UPDATE SET revisado_en = COALESCE(documentos_empleado.revisado_en, CURRENT_TIMESTAMP)`, [idEmpleado, tipo, usuario.id_usuario]);
    await pool.query('DELETE FROM documentos_rechazos WHERE id_empleado = $1 AND tipo = $2', [idEmpleado, tipo]);
  } else {
    await pool.query('DELETE FROM documentos_empleado WHERE id_empleado = $1 AND tipo = $2', [idEmpleado, tipo]);
  }
  return documentos(idEmpleado);
}

// Fecha de nacimiento a partir de la CURP (AAMMDD; el carácter 17 dice el siglo)
export function nacimientoDeCurp(curp) {
  if (!curp || curp.length < 17) return null;
  const aa = curp.slice(4, 6); const mm = curp.slice(6, 8); const dd = curp.slice(8, 10);
  const siglo = /\d/.test(curp[16]) ? '19' : '20';
  return `${siglo}${aa}-${mm}-${dd}`;
}

// ---------- Avisos para RH ----------
export async function avisos(alcance) {
  const H = hoy(); const hoyIso = ymd(H); const en30 = ymd(sumar(H, 30)); const en14 = ymd(sumar(H, 14));
  const [contratos, prueba, emps, pendientes, activosPrestamo] = await Promise.all([
    pool.query(`
      SELECT e.id_empleado, CONCAT_WS(' ', e.nombres, e.primer_apellido) AS nombre, em.nombre_comercial AS empresa, c.fecha_fin
      FROM v_contrato_actual c JOIN empleados e ON e.id_empleado = c.id_empleado JOIN empresas em ON em.id_empresa = e.id_empresa
      WHERE e.estatus = 'ACTIVO' AND c.fecha_fin IS NOT NULL AND c.fecha_fin <= $2
        AND ($1::int[] IS NULL OR e.id_empresa = ANY($1)) ORDER BY c.fecha_fin`, [alcance, en30]),
    pool.query(`
      SELECT e.id_empleado, CONCAT_WS(' ', e.nombres, e.primer_apellido) AS nombre, em.nombre_comercial AS empresa,
             e.fecha_ingreso, e.fecha_ingreso + 30 AS fin_prueba
      FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa
      WHERE e.estatus = 'ACTIVO' AND e.fecha_ingreso + 30 >= $2::date AND ($1::int[] IS NULL OR e.id_empresa = ANY($1))
      ORDER BY e.fecha_ingreso`, [alcance, hoyIso]),
    pool.query(`
      SELECT e.id_empleado, CONCAT_WS(' ', e.nombres, e.primer_apellido) AS nombre, em.nombre_comercial AS empresa,
             e.curp, e.fecha_ingreso, ARRAY_REMOVE(ARRAY_AGG(d.tipo), NULL) AS entregados
      FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa
      LEFT JOIN documentos_empleado d ON d.id_empleado = e.id_empleado
      WHERE e.estatus = 'ACTIVO' AND ($1::int[] IS NULL OR e.id_empresa = ANY($1))
      GROUP BY e.id_empleado, em.nombre_comercial ORDER BY e.nombres`, [alcance]),
    pool.query(`
      SELECT COUNT(*)::int AS n FROM solicitudes_permisos s JOIN empleados e ON e.id_empleado = s.id_empleado
      WHERE s.estado_aprobacion = 'PENDIENTE' AND ($1::int[] IS NULL OR e.id_empresa = ANY($1))`, [alcance]),
    pool.query(`
      SELECT COUNT(*)::int AS n, COALESCE(SUM(p.saldo), 0) AS saldo FROM prestamos_empleado p JOIN empleados e ON e.id_empleado = p.id_empleado
      WHERE p.estado = 'ACTIVO' AND ($1::int[] IS NULL OR e.id_empresa = ANY($1))`, [alcance]),
  ]);

  const faltanDocs = emps.rows
    .map((e) => ({ id_empleado: e.id_empleado, nombre: e.nombre, empresa: e.empresa,
      faltan: Object.keys(DOCUMENTOS).filter((t) => !e.entregados.includes(t)).map((t) => DOCUMENTOS[t]) }))
    .filter((e) => e.faltan.length);

  // Cumpleaños (por CURP) y aniversarios en los próximos 14 días
  const fechas = [];
  const proxima = (mmdd) => { let f = `${H.getFullYear()}-${mmdd}`; if (f < hoyIso) f = `${H.getFullYear() + 1}-${mmdd}`; return f; };
  for (const e of emps.rows) {
    const nac = nacimientoDeCurp(e.curp);
    if (nac) {
      const f = proxima(nac.slice(5)); if (f <= en14) fechas.push({ tipo: 'CUMPLEAÑOS', id_empleado: e.id_empleado, nombre: e.nombre, empresa: e.empresa, fecha: f, anios: Number(f.slice(0, 4)) - Number(nac.slice(0, 4)) });
    }
    const f = proxima(String(e.fecha_ingreso).slice(5));
    const anios = Number(f.slice(0, 4)) - Number(String(e.fecha_ingreso).slice(0, 4));
    if (anios >= 1 && f <= en14) fechas.push({ tipo: 'ANIVERSARIO', id_empleado: e.id_empleado, nombre: e.nombre, empresa: e.empresa, fecha: f, anios, dias_vacaciones: diasPorAntiguedad(anios) });
  }
  fechas.sort((a, b) => a.fecha.localeCompare(b.fecha));

  // Cortes y pagos próximos (7 días)
  const cal = await calendario(alcance);
  const cortes = cal.flatMap((c) => c.periodos
    .filter((p) => p.corte >= hoyIso && p.corte <= ymd(sumar(H, 7)))
    .map((p) => ({ id_empresa: c.id_empresa, empresa: c.empresa, ...p })));

  // Aguinaldo: del 1 al 20 de diciembre
  let aguinaldoAviso = null;
  if (H.getMonth() === 11 && H.getDate() <= 20) {
    const ag = await aguinaldo(alcance);
    const empresasSin = [...new Set(ag.empleados.map((e) => e.id_empresa))].filter((id) => !ag.nominas.some((n) => n.id_empresa === id)).length;
    aguinaldoAviso = { fecha_limite: ag.fecha_limite, total: ag.total, empresas_sin_nomina: empresasSin };
  }

  return {
    contratos: contratos.rows.map((c) => ({ ...c, vencido: c.fecha_fin < hoyIso })),
    periodo_prueba: prueba.rows,
    documentos: faltanDocs,
    fechas,
    cortes,
    aguinaldo: aguinaldoAviso,
    permisos_pendientes: pendientes.rows[0].n,
    prestamos: activosPrestamo.rows[0],
  };
}

// ---------- Indicadores ----------
export async function indicadores(alcance) {
  const [plantilla, movimientos, faltas, porSucursal] = await Promise.all([
    pool.query(`
      SELECT COUNT(*) FILTER (WHERE estatus = 'ACTIVO')::int AS activos,
             ROUND(AVG((CURRENT_DATE - fecha_ingreso) / 365.25) FILTER (WHERE estatus = 'ACTIVO'), 1)::float AS antiguedad_promedio
      FROM empleados WHERE $1::int[] IS NULL OR id_empresa = ANY($1)`, [alcance]),
    pool.query(`
      SELECT COUNT(*) FILTER (WHERE fecha_ingreso > CURRENT_DATE - 365)::int AS altas,
             COUNT(*) FILTER (WHERE fecha_baja > CURRENT_DATE - 365)::int AS bajas
      FROM empleados WHERE $1::int[] IS NULL OR id_empresa = ANY($1)`, [alcance]),
    pool.query(`
      SELECT e.id_empleado, CONCAT_WS(' ', e.nombres, e.primer_apellido) AS nombre, s.nombre AS sucursal,
             COUNT(*) FILTER (WHERE a.estatus = 'FALTA')::int AS faltas,
             COUNT(*) FILTER (WHERE a.estatus = 'RETARDO')::int AS retardos
      FROM asistencias a JOIN empleados e ON e.id_empleado = a.id_empleado LEFT JOIN sucursales s ON s.id_sucursal = e.id_sucursal
      WHERE a.fecha > CURRENT_DATE - 30 AND ($1::int[] IS NULL OR e.id_empresa = ANY($1))
      GROUP BY e.id_empleado, s.nombre HAVING COUNT(*) FILTER (WHERE a.estatus IN ('FALTA', 'RETARDO')) > 0
      ORDER BY faltas DESC, retardos DESC LIMIT 10`, [alcance]),
    pool.query(`
      SELECT COALESCE(s.nombre, 'Sin sucursal') AS sucursal, COUNT(DISTINCT e.id_empleado)::int AS personas,
             COUNT(a.*) FILTER (WHERE a.estatus = 'FALTA')::int AS faltas,
             COUNT(a.*) FILTER (WHERE a.estatus = 'RETARDO')::int AS retardos,
             COUNT(a.*)::int AS registros
      FROM empleados e LEFT JOIN sucursales s ON s.id_sucursal = e.id_sucursal
      LEFT JOIN asistencias a ON a.id_empleado = e.id_empleado AND a.fecha > CURRENT_DATE - 30
      WHERE e.estatus = 'ACTIVO' AND ($1::int[] IS NULL OR e.id_empresa = ANY($1))
      GROUP BY s.nombre ORDER BY personas DESC`, [alcance]),
  ]);
  const { activos, antiguedad_promedio } = plantilla.rows[0];
  const { altas, bajas } = movimientos.rows[0];
  const promedio = (activos + (activos - altas + bajas)) / 2 || 1;
  return {
    activos, antiguedad_promedio, altas, bajas,
    rotacion: Math.round((bajas / promedio) * 1000) / 10,
    faltas_por_persona: faltas.rows,
    por_sucursal: porSucursal.rows,
  };
}

// ---------- Próximo pago (portal del empleado) ----------
export async function miPago(idEmpleado) {
  const { rows: [e] } = await pool.query(`
    SELECT e.*, em.periodicidad_pago, em.dia_pago, em.fecha_base_pago, em.dias_corte, em.nombre_comercial AS empresa, c.salario_diario
    FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa
    LEFT JOIN v_contrato_actual c ON c.id_empleado = e.id_empleado WHERE e.id_empleado = $1`, [idEmpleado]);
  if (!e) throw errorHttp(404, 'Empleado no encontrado');
  const [p] = periodosPago(e, hoy(), 1);
  const { rows: [n] } = await pool.query(`
    SELECT id_nomina, estatus FROM nominas_cabecera
    WHERE id_empresa = $1 AND tipo_periodo <> 'EXTRAORDINARIA' AND estatus <> 'CANCELADA'
      AND fecha_fin >= $2 AND fecha_inicio <= $3 ORDER BY fecha_inicio DESC LIMIT 1`, [e.id_empresa, p.inicio, p.fin]);
  const anio = hoy().getFullYear();
  const dias = Math.min(Math.round((aFecha(`${anio}-12-31`) - aFecha(e.fecha_ingreso > `${anio}-01-01` ? e.fecha_ingreso : `${anio}-01-01`)) / 864e5) + 1, 365);
  const ag = await pool.query(`
    SELECT n.estatus, n.fecha_pago FROM nominas_cabecera n JOIN nominas_detalles d ON d.id_nomina = n.id_nomina
    WHERE d.id_empleado = $1 AND n.periodo_nombre = $2 AND n.estatus <> 'CANCELADA' LIMIT 1`, [idEmpleado, `Aguinaldo ${anio}`]);
  return {
    empresa: e.empresa,
    periodicidad: e.periodicidad_pago,
    proximo: { ...p, nomina: n ?? null },
    aguinaldo: {
      anio, fecha_limite: `${anio}-12-20`,
      dias: Math.round((15 * dias / 365) * 100) / 100,
      estimado: Math.round((15 * dias / 365) * Number(e.salario_diario || 0) * 100) / 100,
      nomina: ag.rows[0] ?? null,
    },
  };
}

// ---------- Bajas ----------
const MOTIVOS_BAJA = {
  RENUNCIA: 'Renuncia voluntaria', FIN_CONTRATO: 'Fin de contrato', DESPIDO_JUSTIFICADO: 'Despido justificado (art. 47)',
  DESPIDO_INJUSTIFICADO: 'Despido injustificado',
};

export async function previaBaja(idEmpleado, { fecha_baja, motivo }) {
  const fecha = fecha_baja || ymd(hoy());
  const { rows: [e] } = await pool.query(`
    SELECT e.*, c.salario_diario, c.salario_diario_integrado, em.nombre_comercial AS empresa
    FROM empleados e JOIN empresas em ON em.id_empresa = e.id_empresa
    LEFT JOIN v_contrato_actual c ON c.id_empleado = e.id_empleado WHERE e.id_empleado = $1`, [idEmpleado]);
  if (!e) throw errorHttp(404, 'Empleado no encontrado');
  const sd = Number(e.salario_diario || 0); const sdi = Number(e.salario_diario_integrado || sd);
  const sm = await salarioMinimo();

  // Días trabajados que aún no se pagan: desde el último periodo pagado
  const { rows: [ultimo] } = await pool.query(`
    SELECT MAX(n.fecha_fin) AS hasta FROM nominas_cabecera n JOIN nominas_detalles d ON d.id_nomina = n.id_nomina
    WHERE d.id_empleado = $1 AND n.estatus = 'PAGADA' AND n.tipo_periodo <> 'EXTRAORDINARIA'`, [idEmpleado]);
  const desde = ultimo?.hasta ? ymd(sumar(aFecha(ultimo.hasta), 1)) : String(e.fecha_ingreso);
  const diasPendientes = Math.max(0, Math.round((aFecha(fecha) - aFecha(desde)) / 864e5) + 1);

  const anioBaja = Number(fecha.slice(0, 4));
  const inicioAnio = String(e.fecha_ingreso) > `${anioBaja}-01-01` ? String(e.fecha_ingreso) : `${anioBaja}-01-01`;
  const diasAnio = Math.round((aFecha(fecha) - aFecha(inicioAnio)) / 864e5) + 1;
  const saldo = await saldoVacaciones(idEmpleado);
  const anios = (aFecha(fecha) - aFecha(e.fecha_ingreso)) / (365.25 * 864e5);
  // Vacaciones del año en curso que aún no se cumple (proporcionales)
  const fraccion = anios - Math.floor(anios);
  const vacProporcionales = Math.round(diasPorAntiguedad(Math.floor(anios) + 1) * fraccion * 100) / 100;

  const conceptos = [
    { concepto: `Salario de ${diasPendientes} día(s) trabajado(s) sin pagar`, monto: diasPendientes * sd },
    { concepto: `Aguinaldo proporcional (${diasAnio} días del año)`, monto: (15 * diasAnio / 365) * sd },
    { concepto: `Vacaciones no tomadas (${saldo.disponibles} días)`, monto: saldo.disponibles * sd },
    { concepto: `Vacaciones proporcionales (${vacProporcionales} días)`, monto: vacProporcionales * sd },
    { concepto: 'Prima vacacional (25 %)', monto: (saldo.disponibles + vacProporcionales) * sd * 0.25 },
  ];
  // Prima de antigüedad (art. 162): 12 días por año, con tope de 2 salarios mínimos
  const primaAnt = 12 * anios * Math.min(sd, 2 * sm);
  if (['DESPIDO_INJUSTIFICADO', 'DESPIDO_JUSTIFICADO'].includes(motivo) || (motivo === 'RENUNCIA' && anios >= 15)) {
    conceptos.push({ concepto: 'Prima de antigüedad (12 días por año, tope 2 salarios mínimos)', monto: primaAnt });
  }
  if (motivo === 'DESPIDO_INJUSTIFICADO') {
    conceptos.push({ concepto: 'Indemnización constitucional (90 días de salario integrado)', monto: 90 * sdi });
  }
  const { rows: [prest] } = await pool.query(`SELECT COALESCE(SUM(saldo), 0) AS saldo FROM prestamos_empleado
    WHERE id_empleado = $1 AND estado = 'ACTIVO'`, [idEmpleado]);
  const total = conceptos.reduce((t, c) => t + c.monto, 0);

  const [usuario, solicitudes, conteos, docs] = await Promise.all([
    pool.query('SELECT correo, activo FROM usuarios WHERE id_empleado = $1', [idEmpleado]),
    pool.query("SELECT COUNT(*)::int AS n FROM solicitudes_permisos WHERE id_empleado = $1 AND estado_aprobacion = 'PENDIENTE'", [idEmpleado]),
    pool.query("SELECT COUNT(*)::int AS n FROM conteos_inventario WHERE id_empleado_contador = $1 AND estado = 'ABIERTO'", [idEmpleado]),
    documentos(idEmpleado),
  ]);

  const pendientes = [];
  if (Number(prest.saldo) > 0) pendientes.push(`Tiene un préstamo con saldo de $${Number(prest.saldo).toFixed(2)}. Acordar cómo se liquida (con tope legal en el finiquito).`);
  if (saldo.disponibles > 0) pendientes.push(`Tiene ${saldo.disponibles} días de vacaciones sin tomar: se pagan en el finiquito.`);
  if (solicitudes.rows[0].n) pendientes.push(`${solicitudes.rows[0].n} solicitud(es) de permiso pendientes se rechazarán.`);
  if (conteos.rows[0].n) pendientes.push(`Tiene ${conteos.rows[0].n} conteo(s) de inventario abiertos a su nombre.`);
  if (usuario.rows.some((u) => u.activo)) pendientes.push(`Su cuenta (${usuario.rows.map((u) => u.correo).join(', ')}) se desactivará y se cerrarán sus sesiones.`);
  pendientes.push('Recoger gafete, llaves, uniforme y equipo de trabajo.');
  pendientes.push('Presentar el aviso de baja ante el IMSS dentro de los 5 días hábiles siguientes.');
  if (motivo !== 'RENUNCIA') pendientes.push('Entregar aviso de rescisión por escrito y conservar las pruebas del motivo.');
  const faltan = docs.filter((d) => !d.entregado_en).map((d) => d.nombre);
  if (faltan.length) pendientes.push(`Expediente incompleto: falta ${faltan.join(', ')}.`);

  return {
    empleado: { id_empleado: e.id_empleado, nombre: `${e.nombres} ${e.primer_apellido}`, empresa: e.empresa, fecha_ingreso: e.fecha_ingreso,
      antiguedad: Math.round(anios * 10) / 10, salario_diario: sd },
    fecha_baja: fecha, motivo, motivos: MOTIVOS_BAJA,
    conceptos: conceptos.map((c) => ({ ...c, monto: Math.round(c.monto * 100) / 100 })),
    total: Math.round(total * 100) / 100,
    saldo_prestamo: Number(prest.saldo),
    pendientes,
    nota: motivo === 'DESPIDO_INJUSTIFICADO'
      ? 'Si el trabajador demanda y la empresa se niega a reinstalarlo, pueden sumarse 20 días por año (art. 50) y salarios caídos. Revísalo con un abogado laboral.'
      : 'Cálculo estimado antes de impuestos. El ISR del finiquito lo confirma el contador.',
  };
}

export async function darDeBaja(idEmpleado, d, alcance) {
  if (!MOTIVOS_BAJA[d.motivo]) throw errorHttp(400, 'Elige el motivo de la baja');
  const fecha = d.fecha_baja || ymd(hoy());
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [e] } = await client.query(`
      UPDATE empleados SET estatus = 'BAJA', fecha_baja = $2, motivo_baja = $3, nota_baja = $4
      WHERE id_empleado = $1 AND estatus <> 'BAJA' AND ($5::int[] IS NULL OR id_empresa = ANY($5)) RETURNING *`,
    [idEmpleado, fecha, d.motivo, d.nota || null, alcance]);
    if (!e) throw errorHttp(404, 'Empleado no encontrado o ya dado de baja');
    await client.query("UPDATE solicitudes_permisos SET estado_aprobacion = 'RECHAZADO' WHERE id_empleado = $1 AND estado_aprobacion = 'PENDIENTE'", [idEmpleado]);
    const { rows: usuarios } = await client.query('UPDATE usuarios SET activo = FALSE WHERE id_empleado = $1 RETURNING id_usuario', [idEmpleado]);
    for (const u of usuarios) {
      await client.query(`UPDATE sesiones SET activa = FALSE, cerrada_en = CURRENT_TIMESTAMP, motivo_cierre = 'ADMIN'
        WHERE id_usuario = $1 AND activa`, [u.id_usuario]);
    }
    await client.query('COMMIT');
    return e;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Reingreso: deshace una baja (por error o porque la persona regresa) y reactiva su acceso al sistema
export async function reactivar(idEmpleado, alcance) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [e] } = await client.query(`
      UPDATE empleados SET estatus = 'ACTIVO', fecha_baja = NULL, motivo_baja = NULL, nota_baja = NULL
      WHERE id_empleado = $1 AND estatus = 'BAJA' AND ($2::int[] IS NULL OR id_empresa = ANY($2)) RETURNING *`,
    [idEmpleado, alcance]);
    if (!e) throw errorHttp(404, 'Empleado no encontrado o no está dado de baja');
    await client.query('UPDATE usuarios SET activo = TRUE WHERE id_empleado = $1', [idEmpleado]);
    await client.query('COMMIT');
    return e;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
