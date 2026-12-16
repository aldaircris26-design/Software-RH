import { pool } from '../config/db.js';
import { aplicarAbonos, descuentosPrestamo, horasExtra, primasVacacionales } from './rh.service.js';
import { calcularImpuestos } from './impuestos.service.js';
import * as alertas from './alertas.service.js';

export async function listar({ id_empresa }, alcance) {
  const { rows } = await pool.query(`
    SELECT n.*, em.nombre_comercial AS empresa,
           COUNT(DISTINCT d.id_empleado)::int AS empleados,
           COALESCE(SUM(d.monto) FILTER (WHERE c.tipo = 'PERCEPCION'), 0) AS percepciones,
           COALESCE(SUM(d.monto) FILTER (WHERE c.tipo = 'DEDUCCION'), 0)  AS deducciones,
           0::int AS alertas_pendientes
    FROM nominas_cabecera n
    JOIN empresas em ON em.id_empresa = n.id_empresa
    LEFT JOIN nominas_detalles d ON d.id_nomina = n.id_nomina
    LEFT JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
    WHERE ($1::int IS NULL OR n.id_empresa = $1) AND ($2::int[] IS NULL OR n.id_empresa = ANY($2))
    GROUP BY n.id_nomina, em.nombre_comercial
    ORDER BY n.fecha_inicio DESC, em.nombre_comercial`, [id_empresa || null, alcance]);

  if (rows.length) {
    const pendientes = await alertas.pendientesPor('id_nomina', rows.map((r) => r.id_nomina));
    for (const r of rows) r.alertas_pendientes = pendientes.get(r.id_nomina) ?? 0;
  }

  return rows.map((r) => ({ ...r, neto: r.percepciones - r.deducciones }));
}

export async function cabecera(id) {
  const { rows } = await pool.query(`
    SELECT n.*, em.nombre_comercial AS empresa FROM nominas_cabecera n
    JOIN empresas em ON em.id_empresa = n.id_empresa WHERE n.id_nomina = $1`, [id]);
  return rows[0] ?? null;
}

export async function detalle(id) {
  const n = await cabecera(id);
  if (!n) return null;
  const { rows: lineas } = await pool.query(`
    SELECT d.id_detalle, d.id_empleado, d.monto, c.id_concepto, c.codigo, c.nombre AS concepto, c.tipo,
           e.numero_empleado, e.nombres, e.primer_apellido, e.segundo_apellido, p.titulo_puesto AS puesto
    FROM nominas_detalles d
    JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
    JOIN empleados e ON e.id_empleado = d.id_empleado
    JOIN puestos p ON p.id_puesto = e.id_puesto
    WHERE d.id_nomina = $1
    ORDER BY e.numero_empleado, c.tipo DESC, c.codigo`, [id]);

  // Agrupar renglones por empleado y calcular el neto
  const porEmpleado = new Map();
  for (const l of lineas) {
    if (!porEmpleado.has(l.id_empleado)) {
      porEmpleado.set(l.id_empleado, {
        id_empleado: l.id_empleado, numero_empleado: l.numero_empleado, puesto: l.puesto,
        nombre: [l.nombres, l.primer_apellido, l.segundo_apellido].filter(Boolean).join(' '),
        conceptos: [], percepciones: 0, deducciones: 0,
      });
    }
    const r = porEmpleado.get(l.id_empleado);
    r.conceptos.push({ id_detalle: l.id_detalle, id_concepto: l.id_concepto, codigo: l.codigo, concepto: l.concepto, tipo: l.tipo, monto: l.monto });
    if (l.tipo === 'PERCEPCION') r.percepciones += l.monto; else r.deducciones += l.monto;
  }
  const recibos = [...porEmpleado.values()].map((r) => ({ ...r, neto: r.percepciones - r.deducciones }));

  const listaAlertas = await alertas.listar({ id_nomina: id });

  const totales = recibos.reduce((t, r) => ({
    percepciones: t.percepciones + r.percepciones, deducciones: t.deducciones + r.deducciones, neto: t.neto + r.neto,
  }), { percepciones: 0, deducciones: 0, neto: 0 });

  return { ...n, recibos, alertas: listaAlertas, totales };
}

export async function crear(d) {
  const { rows } = await pool.query(`
    INSERT INTO nominas_cabecera (id_empresa, periodo_nombre, tipo_periodo, fecha_inicio, fecha_fin, fecha_pago)
    VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [d.id_empresa, d.periodo_nombre, d.tipo_periodo, d.fecha_inicio, d.fecha_fin, d.fecha_pago]);
  return rows[0];
}

export async function guardarLinea(idNomina, { id_empleado, id_concepto, monto }) {
  // Actualiza si ya existe ese concepto para el empleado; si no, lo inserta
  const act = await pool.query(`
    UPDATE nominas_detalles SET monto = $4
    WHERE id_nomina = $1 AND id_empleado = $2 AND id_concepto = $3 RETURNING *`,
    [idNomina, id_empleado, id_concepto, monto]);
  if (act.rows[0]) return act.rows[0];
  const { rows } = await pool.query(`
    INSERT INTO nominas_detalles (id_nomina, id_empleado, id_concepto, monto) VALUES ($1, $2, $3, $4)
    RETURNING *`, [idNomina, id_empleado, id_concepto, monto]);
  return rows[0];
}

export async function borrarLinea(idNomina, idDetalle) {
  const { rowCount } = await pool.query('DELETE FROM nominas_detalles WHERE id_nomina = $1 AND id_detalle = $2', [idNomina, idDetalle]);
  return rowCount;
}

// Sueldo base = salario diario × días del periodo − faltas
export async function generarSueldos(n) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [p001] } = await client.query("SELECT id_concepto FROM conceptos_nomina WHERE codigo = 'P001'");
    if (!p001) throw Object.assign(new Error('No existe el concepto P001 (Sueldo Base) en el catálogo'), { status: 400 });
    // Se recalcula: se quita el sueldo base anterior de esta nómina y se vuelve a generar
    await client.query('DELETE FROM nominas_detalles WHERE id_nomina = $1 AND id_concepto = $2', [n.id_nomina, p001.id_concepto]);
    const { rowCount } = await client.query(`
      INSERT INTO nominas_detalles (id_nomina, id_empleado, id_concepto, monto)
      SELECT $1, e.id_empleado, $5,
             GREATEST(ROUND(c.salario_diario * (($4::date - $3::date + 1) - COALESCE(f.faltas, 0)), 2), 0)
      FROM empleados e
      JOIN v_contrato_actual c ON c.id_empleado = e.id_empleado
      LEFT JOIN LATERAL (SELECT COUNT(*) AS faltas FROM asistencias a
                         WHERE a.id_empleado = e.id_empleado AND a.estatus IN ('FALTA', 'PERMISO_SIN_GOCE')
                           AND a.fecha BETWEEN $3 AND $4) f ON TRUE
      WHERE e.id_empresa = $2 AND e.estatus = 'ACTIVO' AND e.fecha_ingreso <= $4`,
      [n.id_nomina, n.id_empresa, n.fecha_inicio, n.fecha_fin, p001.id_concepto]);

    // Conceptos automáticos: horas extra (dobles/triples), prima vacacional y descuento de préstamos
    const { rows: cods } = await client.query(
      "SELECT id_concepto, codigo FROM conceptos_nomina WHERE codigo IN ('P003', 'P004', 'P005', 'D003')");
    const id = Object.fromEntries(cods.map((c) => [c.codigo, c.id_concepto]));
    if (cods.length === 4) {
      await client.query('DELETE FROM nominas_detalles WHERE id_nomina = $1 AND id_concepto = ANY($2)',
        [n.id_nomina, Object.values(id)]);
      const activos = new Set((await client.query(`SELECT id_empleado FROM nominas_detalles WHERE id_nomina = $1`, [n.id_nomina])).rows.map((r) => r.id_empleado));
      const linea = (idEmp, concepto, monto) => (activos.has(idEmp) && monto > 0
        ? client.query('INSERT INTO nominas_detalles (id_nomina, id_empleado, id_concepto, monto) VALUES ($1, $2, $3, $4)',
          [n.id_nomina, idEmp, concepto, Math.round(monto * 100) / 100]) : null);
      for (const h of await horasExtra(client, n.id_empresa, n.fecha_inicio, n.fecha_fin)) {
        await linea(h.id_empleado, id.P003, h.monto_dobles);
        await linea(h.id_empleado, id.P004, h.monto_triples);
      }
      for (const [idEmp, monto] of await primasVacacionales(client, n.id_empresa, n.fecha_inicio, n.fecha_fin)) {
        await linea(idEmp, id.P005, monto);
      }
      const dias = Math.round((new Date(`${n.fecha_fin}T12:00:00`) - new Date(`${n.fecha_inicio}T12:00:00`)) / 864e5) + 1;
      for (const d of await descuentosPrestamo(client, n.id_empresa, dias)) await linea(d.id_empleado, id.D003, d.monto);
    }
    // ISR (art. 96 LISR) y cuotas obreras del IMSS sobre las percepciones ya generadas
    await calcularImpuestos(client, n);
    await client.query('COMMIT');
    return rowCount;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function cambiarEstatus(id, estatus) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'UPDATE nominas_cabecera SET estatus = $2 WHERE id_nomina = $1 RETURNING *', [id, estatus]);
    // Al pagar, los descuentos de préstamo se abonan al saldo de cada préstamo
    if (estatus === 'PAGADA') await aplicarAbonos(client, id);
    await client.query('COMMIT');
    return rows[0];
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function alertasAltasPendientes(id) {
  const m = await alertas.pendientesPor('id_nomina', [id], { severidad: 'ALTA' });
  return m.get(Number(id)) ?? 0;
}

// Costo para la empresa: lo que se paga al trabajador más cuotas patronales, fondo de retiro e INFONAVIT
export async function costoPatronal(id) {
  const { rows } = await pool.query(`
    SELECT nc.id_empleado, e.numero_empleado, CONCAT_WS(' ', e.nombres, e.primer_apellido, e.segundo_apellido) AS nombre, nc.detalle,
           em.prima_riesgo_trabajo
    FROM nominas_calculo nc JOIN empleados e ON e.id_empleado = nc.id_empleado
    JOIN nominas_cabecera n ON n.id_nomina = nc.id_nomina JOIN empresas em ON em.id_empresa = n.id_empresa
    WHERE nc.id_nomina = $1 ORDER BY e.numero_empleado`, [id]);
  const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
  const empleados = rows.map((r) => {
    const d = r.detalle; const p = d.patronal;
    const percepciones = r2(d.percepciones.reduce((t, l) => t + l.monto, 0));
    return {
      id_empleado: r.id_empleado, numero_empleado: r.numero_empleado, nombre: r.nombre, percepciones,
      calculado: Boolean(p), sbc: p?.sbc ?? null, ceav_rango: p?.ceav_rango ?? null, cuotas: p?.cuotas ?? [], nota: p?.nota ?? null,
      imss: p?.imss ?? 0, retiro: p?.retiro ?? 0, infonavit: p?.infonavit ?? 0, patronal: p?.total ?? 0,
      costo_total: r2(percepciones + (p?.total ?? 0)), credito_infonavit: d.credito_infonavit ?? null,
    };
  });
  const suma = (k) => r2(empleados.reduce((t, e) => t + e[k], 0));
  return {
    prima_riesgo: rows[0] ? Number(rows[0].prima_riesgo_trabajo) : null,
    pendientes: empleados.filter((e) => !e.calculado).length,
    totales: { percepciones: suma('percepciones'), imss: suma('imss'), retiro: suma('retiro'), infonavit: suma('infonavit'), patronal: suma('patronal'), costo_total: suma('costo_total'),
      credito_infonavit: r2(empleados.reduce((t, e) => t + (e.credito_infonavit?.aplicado ? e.credito_infonavit.importe : 0), 0)) },
    empleados,
  };
}
