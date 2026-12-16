import { pool } from '../config/db.js';

export async function listar({ q, id_empresa, estatus }, alcance) {
  const { rows } = await pool.query(`
    SELECT e.id_empleado, e.numero_empleado, e.nombres, e.primer_apellido, e.segundo_apellido,
           e.curp, e.rfc, e.estatus, e.fecha_ingreso,
           em.nombre_comercial AS empresa, p.titulo_puesto AS puesto,
           d.nombre AS departamento, s.nombre AS sucursal,
           COALESCE(c.fecha_fin < CURRENT_DATE, false) AS contrato_vencido,
           (SELECT EXTRACT(EPOCH FROM f.actualizado_en)::bigint FROM empleados_fotos f WHERE f.id_empleado = e.id_empleado) AS foto_version
    FROM empleados e
    JOIN empresas em      ON em.id_empresa = e.id_empresa
    JOIN puestos p        ON p.id_puesto = e.id_puesto
    JOIN departamentos d  ON d.id_departamento = p.id_departamento
    LEFT JOIN sucursales s ON s.id_sucursal = e.id_sucursal
    LEFT JOIN LATERAL (
      SELECT fecha_fin FROM contratos
      WHERE id_empleado = e.id_empleado
      ORDER BY fecha_inicio DESC LIMIT 1
    ) c ON true
    WHERE ($1::text IS NULL OR
           (e.nombres || ' ' || e.primer_apellido || ' ' || COALESCE(e.segundo_apellido, '')) ILIKE '%' || $1 || '%'
           OR e.numero_empleado ILIKE '%' || $1 || '%'
           OR e.curp ILIKE '%' || $1 || '%'
           OR e.rfc  ILIKE '%' || $1 || '%')
      AND ($2::int  IS NULL OR e.id_empresa = $2)
      AND ($3::text IS NULL OR e.estatus = $3)
      AND ($4::int[] IS NULL OR e.id_empresa = ANY($4))
    ORDER BY em.nombre_comercial, e.numero_empleado`,
    [q || null, id_empresa || null, estatus || null, alcance]);
  return rows;
}

export async function obtenerFicha(id) {
  const { rows } = await pool.query(`
    SELECT e.*, em.nombre_comercial AS empresa, em.razon_social, p.titulo_puesto AS puesto,
           p.salario_base_mensual, d.nombre AS departamento, s.nombre AS sucursal,
           (SELECT EXTRACT(EPOCH FROM f.actualizado_en)::bigint FROM empleados_fotos f WHERE f.id_empleado = e.id_empleado) AS foto_version
    FROM empleados e
    JOIN empresas em      ON em.id_empresa = e.id_empresa
    JOIN puestos p        ON p.id_puesto = e.id_puesto
    JOIN departamentos d  ON d.id_departamento = p.id_departamento
    LEFT JOIN sucursales s ON s.id_sucursal = e.id_sucursal
    WHERE e.id_empleado = $1`, [id]);
  if (!rows[0]) return null;

  const [contrato, asistencias, permisos, expedientes, evaluaciones] = await Promise.all([
    pool.query(`SELECT *, (fecha_fin < CURRENT_DATE) AS vencido FROM contratos
                WHERE id_empleado = $1 ORDER BY fecha_inicio DESC LIMIT 1`, [id]),
    pool.query(`SELECT * FROM asistencias WHERE id_empleado = $1
                ORDER BY fecha DESC LIMIT 10`, [id]),
    pool.query(`SELECT * FROM solicitudes_permisos WHERE id_empleado = $1
                ORDER BY fecha_inicio DESC`, [id]),
    pool.query(`SELECT id, id_empresa, id_empleado, datos_documento, creado_en
                FROM expedientes_digitales WHERE id_empleado = $1
                ORDER BY id DESC LIMIT 50`, [id]),
    pool.query(`SELECT id, id_empresa, id_empleado, datos_evaluacion, creado_en
                FROM evaluaciones_desempeno WHERE id_empleado = $1
                ORDER BY id DESC LIMIT 50`, [id]),
  ]);

  return {
    ...rows[0],
    contrato: contrato.rows[0] ?? null,
    asistencias: asistencias.rows,
    permisos: permisos.rows,
    expedientes_digitales: expedientes.rows.map((r) => ({ _id: String(r.id), id: r.id, ...r.datos_documento, creado_en: r.creado_en })),
    evaluaciones_desempeno: evaluaciones.rows.map((r) => ({ _id: String(r.id), id: r.id, ...r.datos_evaluacion, creado_en: r.creado_en })),
  };
}

// Alta de empleado + contrato en una sola transacción
export async function crear(datos) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const puesto = await client.query(
      `SELECT d.id_empresa FROM puestos p
       JOIN departamentos d ON d.id_departamento = p.id_departamento
       WHERE p.id_puesto = $1`, [datos.id_puesto]);
    if (!puesto.rows[0] || puesto.rows[0].id_empresa !== Number(datos.id_empresa)) {
      throw Object.assign(new Error('El puesto no pertenece a la empresa seleccionada'), { status: 400 });
    }

    const { rows } = await client.query(`
      INSERT INTO empleados (id_empresa, id_sucursal, id_puesto, numero_empleado, nombres,
                             primer_apellido, segundo_apellido, curp, rfc, nss,
                             correo_institucional, fecha_ingreso, codigo_postal)
      VALUES ($1, $2, $3, $4, $5, $6, $7, UPPER($8), UPPER($9), $10, LOWER($11), $12, $13)
      RETURNING *`,
      [datos.id_empresa, datos.id_sucursal || null, datos.id_puesto, datos.numero_empleado,
       datos.nombres, datos.primer_apellido, datos.segundo_apellido || null,
       datos.curp, datos.rfc, datos.nss, datos.correo_institucional, datos.fecha_ingreso, datos.codigo_postal || null]);
    const empleado = rows[0];

    const c = datos.contrato;
    await client.query(`
      INSERT INTO contratos (id_empleado, tipo_contrato, fecha_inicio, fecha_fin,
                             salario_diario, salario_diario_integrado)
      VALUES ($1, $2, $3, $4, $5, $6)`,
      [empleado.id_empleado, c.tipo_contrato, datos.fecha_ingreso, c.fecha_fin || null,
       c.salario_diario, c.salario_diario_integrado]);

    await client.query('COMMIT');
    return empleado;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
// Código postal del domicilio fiscal (lo pide el CFDI 4.0)
export async function codigoPostal(id, cp) {
  const { rows } = await pool.query('UPDATE empleados SET codigo_postal = $2 WHERE id_empleado = $1 RETURNING id_empleado, codigo_postal', [id, cp]);
  return rows[0];
}

export async function foto(id) {
  const { rows: [f] } = await pool.query('SELECT mime, contenido FROM empleados_fotos WHERE id_empleado = $1', [id]);
  return f ?? null;
}

export async function guardarFoto(id, archivo) {
  await pool.query(`INSERT INTO empleados_fotos (id_empleado, mime, contenido) VALUES ($1, $2, $3)
    ON CONFLICT (id_empleado) DO UPDATE SET mime = EXCLUDED.mime, contenido = EXCLUDED.contenido, actualizado_en = CURRENT_TIMESTAMP`,
  [id, archivo.mimetype, archivo.buffer]);
  return { ok: true };
}

// ---- Crédito INFONAVIT (aviso de retención) ----
export async function creditoInfonavit(idEmpleado) {
  const { rows } = await pool.query(`
    SELECT c.*, u.nombre AS registrado_por FROM creditos_infonavit c LEFT JOIN usuarios u ON u.id_usuario = c.id_usuario
    WHERE c.id_empleado = $1 ORDER BY c.activo DESC, c.registrado_en DESC LIMIT 5`, [idEmpleado]);
  // Último descuento aplicado en una nómina, para que el trabajador vea cuánto se le retiene
  const { rows: [ultimo] } = await pool.query(`
    SELECT d.monto, n.periodo_nombre, n.fecha_pago FROM nominas_detalles d
    JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto AND c.codigo = 'D004'
    JOIN nominas_cabecera n ON n.id_nomina = d.id_nomina AND n.estatus <> 'CANCELADA'
    WHERE d.id_empleado = $1 ORDER BY n.fecha_fin DESC LIMIT 1`, [idEmpleado]);
  return { activo: rows.find((r) => r.activo) ?? null, historial: rows.filter((r) => !r.activo), ultimo_descuento: ultimo ?? null };
}

export async function registrarCreditoInfonavit(idEmpleado, d, idUsuario) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Un aviso nuevo (modificación del descuento) sustituye al anterior
    await client.query(`UPDATE creditos_infonavit SET activo = FALSE, fecha_fin = COALESCE(fecha_fin, $2::date - 1)
      WHERE id_empleado = $1 AND activo`, [idEmpleado, d.fecha_inicio]);
    const { rows: [c] } = await client.query(`
      INSERT INTO creditos_infonavit (id_empleado, numero_credito, tipo_descuento, valor, fecha_inicio, id_usuario)
      VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`, [idEmpleado, d.numero_credito, d.tipo_descuento, d.valor, d.fecha_inicio, idUsuario]);
    await client.query('COMMIT');
    return c;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// Aviso de suspensión (o crédito liquidado): deja de descontarse desde la fecha indicada
export async function suspenderCreditoInfonavit(idEmpleado, fecha) {
  const { rows: [c] } = await pool.query(`UPDATE creditos_infonavit SET activo = FALSE, fecha_fin = $2
    WHERE id_empleado = $1 AND activo RETURNING *`, [idEmpleado, fecha]);
  return c ?? null;
}
