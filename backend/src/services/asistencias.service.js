import { pool } from '../config/db.js';

export async function listar({ desde, hasta, id_empresa, estatus, id_empleado }, alcance) {
  const { rows } = await pool.query(`
    SELECT a.*, e.numero_empleado, e.nombres, e.primer_apellido, e.segundo_apellido,
           em.nombre_comercial AS empresa,
           ROUND((EXTRACT(EPOCH FROM (a.hora_salida - a.hora_entrada)) / 3600)::numeric, 2) AS horas
    FROM asistencias a
    JOIN empleados e  ON e.id_empleado = a.id_empleado
    JOIN empresas em  ON em.id_empresa = e.id_empresa
    WHERE ($1::date IS NULL OR a.fecha >= $1)
      AND ($2::date IS NULL OR a.fecha <= $2)
      AND ($3::int  IS NULL OR e.id_empresa = $3)
      AND ($4::text IS NULL OR a.estatus = $4)
      AND ($5::int  IS NULL OR a.id_empleado = $5)
      AND ($6::int[] IS NULL OR e.id_empresa = ANY($6))
    ORDER BY a.fecha DESC, em.nombre_comercial, e.numero_empleado
    LIMIT 500`,
    [desde || null, hasta || null, id_empresa || null, estatus || null, id_empleado || null, alcance]);
  return rows;
}

// Resumen por empleado en el rango (base para el registro de jornada 2027)
export async function resumen({ desde, hasta, id_empresa }, alcance) {
  const { rows } = await pool.query(`
    SELECT e.id_empleado, e.numero_empleado, e.nombres, e.primer_apellido, em.nombre_comercial AS empresa,
           COUNT(*) FILTER (WHERE a.estatus = 'ASISTENCIA')::int  AS asistencias,
           COUNT(*) FILTER (WHERE a.estatus = 'RETARDO')::int     AS retardos,
           COUNT(*) FILTER (WHERE a.estatus = 'FALTA')::int       AS faltas,
           COUNT(*) FILTER (WHERE a.estatus IN ('INCAPACIDAD', 'VACACIONES'))::int AS justificadas,
           COALESCE(ROUND((SUM(EXTRACT(EPOCH FROM (a.hora_salida - a.hora_entrada))) / 3600)::numeric, 1), 0) AS horas
    FROM empleados e
    JOIN empresas em ON em.id_empresa = e.id_empresa
    JOIN asistencias a ON a.id_empleado = e.id_empleado
         AND ($1::date IS NULL OR a.fecha >= $1) AND ($2::date IS NULL OR a.fecha <= $2)
    WHERE ($3::int IS NULL OR e.id_empresa = $3)
      AND ($4::int[] IS NULL OR e.id_empresa = ANY($4))
    GROUP BY e.id_empleado, em.nombre_comercial
    ORDER BY faltas DESC, retardos DESC, e.nombres`,
    [desde || null, hasta || null, id_empresa || null, alcance]);
  return rows;
}

export async function empresaDeEmpleado(idEmpleado) {
  const { rows } = await pool.query('SELECT id_empresa, id_departamento, fecha_ingreso FROM empleados e JOIN puestos p USING (id_puesto) WHERE id_empleado = $1', [idEmpleado]);
  return rows[0] ?? null;
}

// Minutos de tolerancia sobre la hora de entrada del horario antes de contar retardo
export const TOLERANCIA_MIN = 10;
const minutos = (h) => { const [hh, mm] = String(h).split(':').map(Number); return hh * 60 + (mm || 0); };

// Registrar o corregir la asistencia de un día (un registro por empleado y fecha).
// Si se captura como asistencia pero la entrada pasa la tolerancia del horario asignado, queda como retardo.
export async function guardar({ id_empleado, fecha, hora_entrada, hora_salida, estatus, origen }) {
  let retardo = null;
  if (estatus === 'ASISTENCIA' && hora_entrada) {
    const { rows: [h] } = await pool.query(`SELECT entrada FROM horarios_empleado
      WHERE id_empleado = $1 AND dia_semana = EXTRACT(DOW FROM $2::date)`, [id_empleado, fecha]);
    if (h && minutos(hora_entrada) > minutos(h.entrada) + TOLERANCIA_MIN) {
      estatus = 'RETARDO';
      retardo = { horario: String(h.entrada).slice(0, 5), minutos: minutos(hora_entrada) - minutos(h.entrada) };
    }
  }
  const { rows } = await pool.query(`
    INSERT INTO asistencias (id_empleado, fecha, hora_entrada, hora_salida, estatus, origen)
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (id_empleado, fecha) DO UPDATE
      SET hora_entrada = EXCLUDED.hora_entrada, hora_salida = EXCLUDED.hora_salida,
          estatus = EXCLUDED.estatus, origen = EXCLUDED.origen, registrado_en = CURRENT_TIMESTAMP
    RETURNING *, (xmax <> 0) AS actualizado`,
    [id_empleado, fecha, hora_entrada || null, hora_salida || null, estatus, origen || 'MANUAL']);
  return { ...rows[0], retardo_automatico: retardo };
}
