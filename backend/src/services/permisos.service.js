import { pool } from '../config/db.js';

// Días de vacaciones por antigüedad (LFT, reforma "Vacaciones Dignas" 2023)
export function diasPorAntiguedad(anios) {
  if (anios < 1) return 0;
  if (anios <= 5) return 12 + (anios - 1) * 2;          // 12, 14, 16, 18, 20
  return 22 + Math.floor((anios - 6) / 5) * 2;          // 6-10: 22, 11-15: 24, ...
}

export function diasHabiles(inicio, fin) {
  let n = 0;
  const d = new Date(`${inicio}T12:00:00`);
  const f = new Date(`${fin}T12:00:00`);
  while (d <= f) {
    const dia = d.getDay();
    if (dia !== 0 && dia !== 6) n++;
    d.setDate(d.getDate() + 1);
  }
  return n;
}

function antiguedad(fechaIngreso, hoy = new Date()) {
  const ingreso = new Date(`${fechaIngreso}T12:00:00`);
  let anios = hoy.getFullYear() - ingreso.getFullYear();
  const aniversario = new Date(ingreso);
  aniversario.setFullYear(ingreso.getFullYear() + anios);
  if (aniversario > hoy) { anios--; aniversario.setFullYear(aniversario.getFullYear() - 1); }
  return { anios, ultimoAniversario: aniversario.toLocaleDateString('en-CA') };
}

export async function saldoVacaciones(idEmpleado) {
  const { rows: [e] } = await pool.query(`
    SELECT e.fecha_ingreso, c.salario_diario FROM empleados e
    LEFT JOIN v_contrato_actual c ON c.id_empleado = e.id_empleado
    WHERE e.id_empleado = $1`, [idEmpleado]);
  if (!e) return null;
  const { anios, ultimoAniversario } = antiguedad(e.fecha_ingreso);
  const correspondientes = diasPorAntiguedad(anios);
  const { rows } = await pool.query(`
    SELECT fecha_inicio, fecha_fin, estado_aprobacion FROM solicitudes_permisos
    WHERE id_empleado = $1 AND tipo = 'VACACIONES' AND estado_aprobacion IN ('APROBADO', 'PENDIENTE') AND fecha_inicio >= $2`,
    [idEmpleado, ultimoAniversario]);
  const contar = (estado) => rows.filter((r) => r.estado_aprobacion === estado)
    .reduce((t, r) => t + diasHabiles(r.fecha_inicio, r.fecha_fin), 0);
  const usados = contar('APROBADO');
  const pendientes = contar('PENDIENTE');

  // Siguiente aniversario: cuántos días le tocarán y hasta cuándo puede tomar los actuales (art. 81 LFT: 6 meses)
  const proximo = new Date(`${ultimoAniversario}T12:00:00`);
  proximo.setFullYear(proximo.getFullYear() + 1);
  const limite = new Date(`${ultimoAniversario}T12:00:00`);
  limite.setMonth(limite.getMonth() + 6);
  // Art. 81: el patrón debe otorgarlas dentro de los 6 meses; art. 516: el derecho prescribe un año después (18 meses)
  const prescriben = new Date(`${ultimoAniversario}T12:00:00`);
  prescriben.setMonth(prescriben.getMonth() + 18);
  const sd = Number(e.salario_diario) || 0;
  return {
    anios, correspondientes, usados, pendientes,
    disponibles: Math.max(correspondientes - usados, 0),
    fecha_ingreso: e.fecha_ingreso,
    ultimo_aniversario: anios >= 1 ? ultimoAniversario : null,
    proximo_aniversario: proximo.toLocaleDateString('en-CA'),
    dias_proximo_anio: diasPorAntiguedad(anios + 1),
    tomar_antes_de: anios >= 1 ? limite.toLocaleDateString('en-CA') : null,
    prescriben_el: anios >= 1 ? prescriben.toLocaleDateString('en-CA') : null,
    // Prima vacacional mínima: 25 % del salario de los días de vacaciones (art. 80 LFT)
    prima_vacacional: Math.round(correspondientes * sd * 0.25 * 100) / 100,
  };
}

export async function listar({ estado, id_empresa, id_empleado }, alcance) {
  const { rows } = await pool.query(`
    SELECT s.*, e.nombres, e.primer_apellido, e.numero_empleado, e.id_empresa,
           em.nombre_comercial AS empresa, d.id_departamento, d.nombre AS departamento,
           ev.nombre AS evidencia_nombre, ev.mime AS evidencia_mime, u.nombre AS resolvio
    FROM solicitudes_permisos s
    LEFT JOIN permisos_evidencias ev ON ev.id_solicitud = s.id_solicitud
    LEFT JOIN usuarios u ON u.id_usuario = s.id_usuario_resolvio
    JOIN empleados e     ON e.id_empleado = s.id_empleado
    JOIN empresas em     ON em.id_empresa = e.id_empresa
    JOIN puestos p       ON p.id_puesto = e.id_puesto
    JOIN departamentos d ON d.id_departamento = p.id_departamento
    WHERE ($1::text IS NULL OR s.estado_aprobacion = $1)
      AND ($2::int  IS NULL OR e.id_empresa = $2)
      AND ($3::int  IS NULL OR s.id_empleado = $3)
      AND ($4::int[] IS NULL OR e.id_empresa = ANY($4))
    ORDER BY (s.estado_aprobacion = 'PENDIENTE') DESC, s.fecha_inicio DESC`,
    [estado || null, id_empresa || null, id_empleado || null, alcance]);

  // Pre-evaluación automática para las solicitudes pendientes
  for (const r of rows) {
    r.dias_habiles = diasHabiles(r.fecha_inicio, r.fecha_fin);
    if (r.estado_aprobacion === 'PENDIENTE') r.evaluacion = await evaluar(r);
  }
  return rows;
}

async function evaluar(sol) {
  const { rows: empalmes } = await pool.query(`
    SELECT e.nombres, e.primer_apellido, s.fecha_inicio, s.fecha_fin, s.estado_aprobacion
    FROM solicitudes_permisos s
    JOIN empleados e ON e.id_empleado = s.id_empleado
    JOIN puestos p   ON p.id_puesto = e.id_puesto
    WHERE p.id_departamento = $1 AND s.id_empleado <> $2
      AND s.estado_aprobacion IN ('APROBADO', 'PENDIENTE')
      AND s.fecha_inicio <= $4 AND s.fecha_fin >= $3`,
    [sol.id_departamento, sol.id_empleado, sol.fecha_inicio, sol.fecha_fin]);

  const motivos = [];
  let nivel = 'ok';

  if (sol.tipo === 'INCAPACIDAD') {
    motivos.push('Las incapacidades del IMSS no se rechazan: solo verifica el folio del certificado.');
    if (!sol.evidencia_nombre) {
      if (nivel === 'ok') nivel = 'revisar';
      motivos.push('Falta el certificado de incapacidad (ST-7 o similar): sin él la falta no se puede justificar ante el IMSS.');
    }
  }
  if (sol.tipo === 'PERMISO') {
    motivos.push(sol.evidencia_nombre ? `Adjuntó justificante: ${sol.evidencia_nombre}.` : 'No adjuntó justificante.');
    motivos.push('Al aprobar decide si es con goce de sueldo (no se descuenta) o sin goce (se descuenta en la nómina).');
  }
  let saldo = null;
  if (sol.tipo === 'VACACIONES') {
    saldo = await saldoVacaciones(sol.id_empleado);
    if (saldo.anios < 1) {
      nivel = 'no';
      motivos.push('Aún no cumple un año de antigüedad, así que todavía no genera vacaciones.');
    } else if (sol.dias_habiles > saldo.disponibles) {
      nivel = 'no';
      motivos.push(`Pide ${sol.dias_habiles} días hábiles y solo tiene ${saldo.disponibles} disponibles.`);
    } else {
      motivos.push(`Tiene ${saldo.disponibles} días disponibles (${saldo.anios} año(s) de antigüedad); usaría ${sol.dias_habiles}.`);
    }
  }
  if (empalmes.length) {
    if (nivel === 'ok') nivel = 'revisar';
    const quienes = empalmes.map((x) => `${x.nombres} ${x.primer_apellido}`).join(', ');
    motivos.push(`Se empalma con ${empalmes.length} persona(s) de ${sol.departamento}: ${quienes}.`);
  } else {
    motivos.push(`Nadie más de ${sol.departamento} está ausente en esas fechas.`);
  }

  const titulo = { ok: 'Recomendado aprobar', revisar: 'Revisar antes de aprobar', no: 'No recomendado' }[nivel];
  return { nivel, titulo, motivos, saldo };
}

export async function crear({ id_empleado, tipo, fecha_inicio, fecha_fin, motivo }, evidencia) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [sol] } = await client.query(`
      INSERT INTO solicitudes_permisos (id_empleado, tipo, fecha_inicio, fecha_fin, motivo)
      VALUES ($1, $2, $3, $4, $5) RETURNING *`, [id_empleado, tipo, fecha_inicio, fecha_fin, motivo || null]);
    if (evidencia) {
      await client.query('INSERT INTO permisos_evidencias (id_solicitud, nombre, mime, contenido) VALUES ($1, $2, $3, $4)',
        [sol.id_solicitud, evidencia.originalname.slice(0, 160), evidencia.mimetype, evidencia.buffer]);
    }
    await client.query('COMMIT');
    return sol;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function evidencia(idSolicitud) {
  const { rows: [ev] } = await pool.query('SELECT nombre, mime, contenido FROM permisos_evidencias WHERE id_solicitud = $1', [idSolicitud]);
  return ev ?? null;
}

export async function obtener(id) {
  const { rows } = await pool.query(`
    SELECT s.*, e.id_empresa FROM solicitudes_permisos s
    JOIN empleados e ON e.id_empleado = s.id_empleado WHERE s.id_solicitud = $1`, [id]);
  return rows[0] ?? null;
}

// Al aprobar, los días hábiles quedan en asistencias: vacaciones, incapacidad o permiso con/sin goce.
// Un permiso genérico ("PERMISO") se confirma como PERMISO_GOCE o PERMISO_SIN_GOCE según decida RH;
// los días sin goce se descuentan en la nómina igual que una falta.
export async function resolver(sol, estado, { goce, comentario, usuario } = {}) {
  let tipo = sol.tipo;
  if (estado === 'APROBADO' && sol.tipo === 'PERMISO') tipo = goce ? 'PERMISO_GOCE' : 'PERMISO_SIN_GOCE';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      UPDATE solicitudes_permisos SET estado_aprobacion = $2, tipo = $3, comentario_admin = $4,
             resuelto_en = CURRENT_TIMESTAMP, id_usuario_resolvio = $5
      WHERE id_solicitud = $1 RETURNING *`,
    [sol.id_solicitud, estado, tipo, comentario || null, usuario?.id_usuario ?? null]);
    if (estado === 'APROBADO' && ['VACACIONES', 'INCAPACIDAD', 'PERMISO_GOCE', 'PERMISO_SIN_GOCE'].includes(tipo)) {
      // Un día ya marcado como falta se justifica con el permiso aprobado
      await client.query(`
        INSERT INTO asistencias (id_empleado, fecha, estatus, origen)
        SELECT $1, d::date, $4, 'MANUAL'
        FROM generate_series($2::date, $3::date, INTERVAL '1 day') d
        WHERE EXTRACT(ISODOW FROM d) < 6
        ON CONFLICT (id_empleado, fecha) DO UPDATE SET estatus = EXCLUDED.estatus, hora_entrada = NULL, hora_salida = NULL
        WHERE asistencias.estatus = 'FALTA'`,
      [sol.id_empleado, sol.fecha_inicio, sol.fecha_fin, tipo]);
    }
    await client.query('COMMIT');
    return rows[0];
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function cancelar(id) {
  const { rows } = await pool.query(`UPDATE solicitudes_permisos SET estado_aprobacion = 'CANCELADO', resuelto_en = CURRENT_TIMESTAMP
    WHERE id_solicitud = $1 AND estado_aprobacion = 'PENDIENTE' RETURNING *`, [id]);
  return rows[0];
}
