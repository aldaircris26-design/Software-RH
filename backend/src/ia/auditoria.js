import { pool } from '../config/db.js';
import { iaDisponible, pedirJSON, estadoIA } from './cliente.js';

const pesos = (n) => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

/*
- Auditoría de nómina en dos pasos:
-   1. Reglas en SQL (sin costo) revisan TODOS los recibos.
-   2. Solo los hallazgos se mandan a la IA, sin nombres ni CURP, para que
-      explique cada uno en lenguaje claro y sugiera qué hacer.
 */
async function aplicarReglas(n) {
  const hallazgos = [];
  const diasPeriodo = Math.round((new Date(n.fecha_fin) - new Date(n.fecha_inicio)) / 86400000) + 1;

  // 1. Contrato vencido antes del periodo (o sin contrato)
  const contratos = await pool.query(`
    SELECT DISTINCT d.id_empleado, c.tipo_contrato, c.fecha_fin, c.id_contrato
    FROM nominas_detalles d
    LEFT JOIN v_contrato_actual c ON c.id_empleado = d.id_empleado
    WHERE d.id_nomina = $1 AND (c.id_contrato IS NULL OR (c.fecha_fin IS NOT NULL AND c.fecha_fin < $2))`,
    [n.id_nomina, n.fecha_inicio]);
  for (const r of contratos.rows) {
    hallazgos.push(r.id_contrato
      ? { tipo: 'CONTRATO_VENCIDO', severidad: 'ALTA', id_empleado: r.id_empleado,
          datos: { tipo_contrato: r.tipo_contrato, fecha_fin: r.fecha_fin },
          descripcion: `Recibe nómina con un contrato ${r.tipo_contrato.toLowerCase()} que venció el ${r.fecha_fin}. Hay que renovarlo o registrar la baja antes de pagar.` }
      : { tipo: 'OTRO', severidad: 'ALTA', id_empleado: r.id_empleado, datos: {},
          descripcion: 'Recibe nómina pero no tiene ningún contrato registrado.' });
  }

  // 2. Empleado dado de baja o inactivo que sigue cobrando
  const bajas = await pool.query(`
    SELECT DISTINCT e.id_empleado, e.estatus FROM nominas_detalles d
    JOIN empleados e ON e.id_empleado = d.id_empleado
    WHERE d.id_nomina = $1 AND e.estatus IN ('BAJA', 'INACTIVO')`, [n.id_nomina]);
  for (const r of bajas.rows) {
    hallazgos.push({ tipo: 'OTRO', severidad: 'ALTA', id_empleado: r.id_empleado, datos: { estatus: r.estatus },
      descripcion: `El empleado está en estatus ${r.estatus} y aparece en esta nómina.` });
  }

  // 3. Bono de puntualidad con retardos o faltas en el periodo
  const bonos = await pool.query(`
    SELECT d.id_empleado, d.monto,
           COUNT(a.*) FILTER (WHERE a.estatus = 'RETARDO')::int AS retardos,
           COUNT(a.*) FILTER (WHERE a.estatus = 'FALTA')::int   AS faltas
    FROM nominas_detalles d
    JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
    LEFT JOIN asistencias a ON a.id_empleado = d.id_empleado AND a.fecha BETWEEN $2 AND $3
    WHERE d.id_nomina = $1 AND d.monto > 0 AND (c.codigo = 'P002' OR c.nombre ILIKE '%puntualidad%')
    GROUP BY d.id_empleado, d.monto
    HAVING COUNT(a.*) FILTER (WHERE a.estatus IN ('RETARDO', 'FALTA')) > 0`,
    [n.id_nomina, n.fecha_inicio, n.fecha_fin]);
  for (const r of bonos.rows) {
    hallazgos.push({ tipo: 'BONO_CON_RETARDOS', severidad: 'MEDIA', id_empleado: r.id_empleado,
      datos: { bono: r.monto, retardos: r.retardos, faltas: r.faltas },
      descripcion: `Se le paga Bono de Puntualidad (${pesos(r.monto)}) pero tiene ${r.retardos} retardo(s) y ${r.faltas} falta(s) en el periodo.` });
  }

  // 4. Montos atípicos contra el promedio histórico del mismo empleado y concepto
  const atipicos = await pool.query(`
    SELECT d.id_empleado, c.nombre AS concepto, d.monto, h.promedio, h.periodos
    FROM nominas_detalles d
    JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
    JOIN LATERAL (
      SELECT AVG(d2.monto) AS promedio, COUNT(*)::int AS periodos
      FROM nominas_detalles d2
      JOIN nominas_cabecera n2 ON n2.id_nomina = d2.id_nomina
      WHERE d2.id_empleado = d.id_empleado AND d2.id_concepto = d.id_concepto
        AND n2.id_empresa = $2 AND n2.fecha_fin < $3 AND n2.estatus <> 'CANCELADA'
    ) h ON h.promedio > 0
    WHERE d.id_nomina = $1 AND ABS(d.monto - h.promedio) / h.promedio > 0.25`,
    [n.id_nomina, n.id_empresa, n.fecha_inicio]);
  for (const r of atipicos.rows) {
    const variacion = Math.round(((r.monto - r.promedio) / r.promedio) * 100);
    hallazgos.push({ tipo: 'MONTO_ATIPICO', severidad: Math.abs(variacion) > 50 ? 'ALTA' : 'MEDIA', id_empleado: r.id_empleado,
      datos: { concepto: r.concepto, monto: r.monto, promedio_anterior: Number(r.promedio.toFixed(2)), variacion_pct: variacion },
      descripcion: `${r.concepto}: ${pesos(r.monto)} contra un promedio de ${pesos(r.promedio)} en periodos anteriores (${variacion > 0 ? '+' : ''}${variacion}%).` });
  }

  // 5. Faltas sin descuento en el sueldo
  const faltas = await pool.query(`
    SELECT d.id_empleado, d.monto, c.salario_diario, f.faltas
    FROM nominas_detalles d
    JOIN conceptos_nomina cn ON cn.id_concepto = d.id_concepto AND cn.codigo = 'P001'
    JOIN v_contrato_actual c ON c.id_empleado = d.id_empleado
    JOIN LATERAL (SELECT COUNT(*)::int AS faltas FROM asistencias a
                  WHERE a.id_empleado = d.id_empleado AND a.estatus IN ('FALTA', 'PERMISO_SIN_GOCE')
                    AND a.fecha BETWEEN $2 AND $3) f ON f.faltas > 0
    WHERE d.id_nomina = $1 AND d.monto >= c.salario_diario * $4 - 1`,
    [n.id_nomina, n.fecha_inicio, n.fecha_fin, diasPeriodo]);
  for (const r of faltas.rows) {
    hallazgos.push({ tipo: 'OTRO', severidad: 'MEDIA', id_empleado: r.id_empleado,
      datos: { faltas: r.faltas, sueldo_pagado: r.monto, descuento_esperado: r.salario_diario * r.faltas },
      descripcion: `Tiene ${r.faltas} falta(s) o día(s) sin goce en el periodo y cobra el sueldo completo (${pesos(r.monto)}). El descuento esperado sería de ${pesos(r.salario_diario * r.faltas)}.` });
  }

  // 6. Neto en cero o negativo
  const netos = await pool.query(`
    SELECT d.id_empleado,
           SUM(CASE WHEN c.tipo = 'PERCEPCION' THEN d.monto ELSE 0 END) AS percepciones,
           SUM(CASE WHEN c.tipo = 'DEDUCCION'  THEN d.monto ELSE 0 END) AS deducciones
    FROM nominas_detalles d JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
    WHERE d.id_nomina = $1 GROUP BY d.id_empleado
    HAVING SUM(CASE WHEN c.tipo = 'PERCEPCION' THEN d.monto ELSE -d.monto END) <= 0`, [n.id_nomina]);
  for (const r of netos.rows) {
    hallazgos.push({ tipo: 'OTRO', severidad: 'ALTA', id_empleado: r.id_empleado,
      datos: { percepciones: r.percepciones, deducciones: r.deducciones },
      descripcion: `Las deducciones (${pesos(r.deducciones)}) igualan o superan a las percepciones (${pesos(r.percepciones)}).` });
  }

  // 7. Empleados activos con contrato que no aparecen en la nómina
  const ausentes = await pool.query(`
    SELECT e.id_empleado FROM empleados e
    JOIN v_contrato_actual c ON c.id_empleado = e.id_empleado
    WHERE e.id_empresa = $2 AND e.estatus = 'ACTIVO' AND e.fecha_ingreso <= $3
      AND NOT EXISTS (SELECT 1 FROM nominas_detalles d WHERE d.id_nomina = $1 AND d.id_empleado = e.id_empleado)`,
    [n.id_nomina, n.id_empresa, n.fecha_fin]);
  for (const r of ausentes.rows) {
    hallazgos.push({ tipo: 'OTRO', severidad: 'BAJA', id_empleado: r.id_empleado, datos: {},
      descripcion: 'Empleado activo que no tiene recibo en esta nómina. Confirma si fue intencional.' });
  }

  return hallazgos;
}

// La IA solo recibe ids y montos (nunca nombres, CURP, RFC ni NSS)
async function explicarConIA(n, hallazgos) {
  const entrada = hallazgos.map((h, i) => ({
    indice: i, tipo: h.tipo, severidad: h.severidad, empleado: `#${h.id_empleado}`, datos: h.datos, resumen_regla: h.descripcion,
  }));
  const respuesta = await pedirJSON({
    system: `Eres auditor de nómina en México. Recibes hallazgos detectados por reglas automáticas en una nómina
${n.tipo_periodo.toLowerCase()} (${n.fecha_inicio} a ${n.fecha_fin}). Para cada hallazgo escribe en español claro,
para el contador, una explicación de máximo 2 oraciones: qué riesgo implica (pago indebido, multa IMSS/SAT, demanda laboral)
y qué acción concreta tomar antes de pagar. No inventes datos que no estén en la entrada.
Responde SOLO con JSON: {"explicaciones": [{"indice": 0, "descripcion": "..."}]}`,
    texto: JSON.stringify(entrada),
    maxTokens: 2500,
  });
  for (const e of respuesta.explicaciones ?? []) {
    if (hallazgos[e.indice] && e.descripcion) {
      hallazgos[e.indice].descripcion = e.descripcion;
      hallazgos[e.indice].origen = 'IA';
    }
  }
}

export async function auditarNomina(idNomina) {
  const { rows: [n] } = await pool.query('SELECT * FROM nominas_cabecera WHERE id_nomina = $1', [idNomina]);
  if (!n) throw Object.assign(new Error('Nómina no encontrada'), { status: 404 });

  const hallazgos = await aplicarReglas(n);
  const idN = Number(idNomina);

  // No volver a levantar alertas que el contador ya revisó (desde PostgreSQL)
  const { rows: revisadas } = await pool.query(
    `SELECT datos_auditoria->>'tipo' AS tipo, (datos_auditoria->>'id_empleado')::int AS id_empleado
     FROM bitacora_auditoria
     WHERE id_nomina = $1 AND revisada = TRUE`,
    [idN]
  );
  const yaRevisada = (h) => revisadas.some((r) => r.tipo === h.tipo && Number(r.id_empleado) === Number(h.id_empleado));
  const nuevos = hallazgos.filter((h) => !yaRevisada(h));

  let metodo = 'reglas';
  let aviso = iaDisponible() ? null : 'IA no configurada: se usaron solo reglas. Agrega GEMINI_API_KEY al .env del servidor para explicaciones con IA.';
  if (nuevos.length && iaDisponible()) {
    try {
      await explicarConIA(n, nuevos);
      metodo = `reglas + IA (${estadoIA().proveedor})`;
    } catch (e) {
      console.error('Falló la IA en la auditoría:', e.message);
      aviso = `La IA no respondió (${e.message}); se guardaron las explicaciones de las reglas.`;
    }
  }

  // Reemplaza las alertas pendientes anteriores de esta nómina por las nuevas en PostgreSQL
  await pool.query('DELETE FROM bitacora_auditoria WHERE id_nomina = $1 AND revisada = FALSE', [idN]);
  for (const h of nuevos) {
    const payload = {
      id_empleado: h.id_empleado ? Number(h.id_empleado) : null,
      tipo: h.tipo,
      severidad: h.severidad,
      descripcion: h.descripcion,
      datos: h.datos ?? {},
      origen: h.origen ?? 'REGLA',
    };
    await pool.query(
      `INSERT INTO bitacora_auditoria (id_empresa, id_nomina, revisada, datos_auditoria)
       VALUES ($1, $2, FALSE, $3::jsonb)`,
      [Number(n.id_empresa), idN, JSON.stringify(payload)]
    );
  }

  const { rows: [conteo] } = await pool.query(
    'SELECT COUNT(DISTINCT id_empleado)::int AS recibos FROM nominas_detalles WHERE id_nomina = $1', [idNomina]);
  return { metodo, aviso, recibos_revisados: conteo.recibos, alertas: nuevos.length, omitidas_por_revisadas: hallazgos.length - nuevos.length };
}