import { pool } from '../config/db.js';
import { errorHttp } from '../utils.js';

/*
 * Inventario con responsables.
 * Cada movimiento queda ligado a un almacén, un producto, la persona responsable y el
 * usuario que lo capturó. La tabla de movimientos no permite editar ni borrar (trigger en BD).
 */

// Signo de cada tipo de movimiento sobre la existencia
const SIGNO = {
  ENTRADA: 1, TRASPASO_ENTRADA: 1, SOBRANTE: 1,
  VENTA: -1, SALIDA: -1, MERMA: -1, TRASPASO_SALIDA: -1, FALTANTE: -1,
};
export const TIPOS_MANUALES = ['ENTRADA', 'VENTA', 'SALIDA', 'MERMA', 'AJUSTE', 'TRASPASO'];

// Turno según la hora de entrada registrada en asistencias
const TURNO_SQL = `CASE WHEN a.hora_entrada IS NULL THEN NULL
                        WHEN a.hora_entrada < TIME '12:00' THEN 'MATUTINO'
                        WHEN a.hora_entrada < TIME '20:00' THEN 'VESPERTINO'
                        ELSE 'NOCTURNO' END`;

// ---------- Almacenes ----------
export async function almacenes(alcance) {
  const { rows } = await pool.query(`
    SELECT a.id_almacen, a.id_empresa, a.nombre, a.id_sucursal, a.activo,
           em.nombre_comercial AS empresa, s.nombre AS sucursal
    FROM almacenes a
    JOIN empresas em ON em.id_empresa = a.id_empresa
    LEFT JOIN sucursales s ON s.id_sucursal = a.id_sucursal
    WHERE ($1::int[] IS NULL OR a.id_empresa = ANY($1))
    ORDER BY em.nombre_comercial, a.nombre`, [alcance]);
  return rows;
}

export async function crearAlmacen({ id_empresa, nombre, id_sucursal }) {
  const { rows: [a] } = await pool.query(`
    INSERT INTO almacenes (id_empresa, nombre, id_sucursal) VALUES ($1, $2, $3) RETURNING *`,
  [id_empresa, nombre.trim(), id_sucursal || null]);
  return a;
}

export async function almacen(id, alcance) {
  const { rows: [a] } = await pool.query('SELECT * FROM almacenes WHERE id_almacen = $1', [id]);
  if (!a) throw errorHttp(404, 'Almacén no encontrado');
  if (alcance && !alcance.includes(a.id_empresa)) throw errorHttp(403, 'No tienes acceso a ese almacén');
  return a;
}

// ---------- Productos ----------
export async function productos({ id_empresa, q, codigo }, alcance) {
  const { rows } = await pool.query(`
    SELECT p.*, em.nombre_comercial AS empresa
    FROM productos p JOIN empresas em ON em.id_empresa = p.id_empresa
    WHERE ($1::int[] IS NULL OR p.id_empresa = ANY($1))
      AND ($2::int IS NULL OR p.id_empresa = $2)
      AND ($3::text IS NULL OR p.nombre ILIKE '%' || $3 || '%' OR p.sku ILIKE $3 || '%' OR p.codigo_barras = $3)
      AND ($4::text IS NULL OR p.codigo_barras = $4 OR p.sku = $4)
    ORDER BY p.nombre`, [alcance, id_empresa || null, q || null, codigo || null]);
  return rows;
}

export async function crearProducto(d) {
  try {
    const { rows: [p] } = await pool.query(`
      INSERT INTO productos (id_empresa, sku, codigo_barras, nombre, categoria, unidad, costo, precio_venta, stock_minimo, alto_riesgo)
      VALUES ($1, UPPER($2), $3, $4, $5, COALESCE($6, 'PZA'), $7, $8, $9, $10) RETURNING *`,
    [d.id_empresa, d.sku.trim(), d.codigo_barras || null, d.nombre.trim(), d.categoria || null, d.unidad || null,
      Number(d.costo) || 0, Number(d.precio_venta) || 0, Number(d.stock_minimo) || 0, Boolean(d.alto_riesgo)]);
    return p;
  } catch (e) {
    if (e.code === '23505') throw errorHttp(409, 'Ya existe un producto con ese SKU en la empresa');
    throw e;
  }
}

export async function actualizarProducto(id, d, alcance) {
  const { rows: [p] } = await pool.query(`
    UPDATE productos SET
      nombre = COALESCE($2, nombre), codigo_barras = COALESCE($3, codigo_barras), categoria = COALESCE($4, categoria),
      costo = COALESCE($5, costo), precio_venta = COALESCE($6, precio_venta), stock_minimo = COALESCE($7, stock_minimo),
      alto_riesgo = COALESCE($8, alto_riesgo), activo = COALESCE($9, activo)
    WHERE id_producto = $1 AND ($10::int[] IS NULL OR id_empresa = ANY($10)) RETURNING *`,
  [id, d.nombre ?? null, d.codigo_barras ?? null, d.categoria ?? null, d.costo ?? null, d.precio_venta ?? null,
    d.stock_minimo ?? null, d.alto_riesgo ?? null, d.activo ?? null, alcance]);
  if (!p) throw errorHttp(404, 'Producto no encontrado');
  return p;
}

// ---------- Existencias ----------
export async function existencias({ id_almacen, q, bajo_minimo }, alcance) {
  const { rows } = await pool.query(`
    SELECT a.id_almacen, a.nombre AS almacen, p.id_producto, p.sku, p.codigo_barras, p.nombre, p.categoria, p.unidad,
           p.costo, p.precio_venta, p.stock_minimo, p.alto_riesgo,
           COALESCE(x.cantidad, 0) AS cantidad,
           COALESCE(x.cantidad, 0) * p.costo AS valor,
           COALESCE(x.cantidad, 0) < p.stock_minimo AS bajo_minimo,
           ult.fecha_hora AS ultimo_movimiento
    FROM almacenes a
    JOIN productos p ON p.id_empresa = a.id_empresa AND p.activo
    LEFT JOIN existencias x ON x.id_almacen = a.id_almacen AND x.id_producto = p.id_producto
    LEFT JOIN LATERAL (SELECT fecha_hora FROM movimientos_inventario m
                       WHERE m.id_almacen = a.id_almacen AND m.id_producto = p.id_producto
                       ORDER BY fecha_hora DESC LIMIT 1) ult ON true
    WHERE ($1::int[] IS NULL OR a.id_empresa = ANY($1))
      AND ($2::int IS NULL OR a.id_almacen = $2)
      AND ($3::text IS NULL OR p.nombre ILIKE '%' || $3 || '%' OR p.sku ILIKE $3 || '%' OR p.codigo_barras = $3)
      AND (NOT $4::bool OR COALESCE(x.cantidad, 0) < p.stock_minimo)
    ORDER BY a.nombre, p.nombre`, [alcance, id_almacen || null, q || null, bajo_minimo === 'true']);
  return rows;
}

// Aplica un movimiento dentro de una transacción abierta y devuelve la fila creada
export async function aplicarMovimiento(client, m) {
  const signo = m.signo ?? SIGNO[m.tipo];
  if (!signo) throw errorHttp(400, `Tipo de movimiento no válido: ${m.tipo}`);
  const cantidad = Number(m.cantidad);
  if (!(cantidad > 0)) throw errorHttp(400, 'La cantidad debe ser mayor a 0');

  // Bloquea la existencia para que dos capturas simultáneas no se pisen
  await client.query(`INSERT INTO existencias (id_almacen, id_producto, cantidad) VALUES ($1, $2, 0)
                      ON CONFLICT DO NOTHING`, [m.id_almacen, m.id_producto]);
  const { rows: [x] } = await client.query(
    'SELECT cantidad FROM existencias WHERE id_almacen = $1 AND id_producto = $2 FOR UPDATE', [m.id_almacen, m.id_producto]);
  const nueva = Number(x.cantidad) + signo * cantidad;
  if (nueva < 0 && !m.permitirNegativo) {
    throw errorHttp(400, `No hay existencia suficiente: hay ${Number(x.cantidad)} y se quieren sacar ${cantidad}`);
  }
  await client.query(`UPDATE existencias SET cantidad = $3, actualizado_en = COALESCE($4, CURRENT_TIMESTAMP)
                      WHERE id_almacen = $1 AND id_producto = $2`, [m.id_almacen, m.id_producto, nueva, m.fecha_hora ?? null]);
  const { rows: [mov] } = await client.query(`
    INSERT INTO movimientos_inventario
      (id_empresa, id_almacen, id_producto, tipo, signo, cantidad, costo_unitario, existencia_resultante,
       id_empleado_responsable, id_usuario, id_conteo, motivo, referencia, evidencia_url, origen, fecha_hora)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, COALESCE($16, CURRENT_TIMESTAMP))
    RETURNING *`,
  [m.id_empresa, m.id_almacen, m.id_producto, m.tipo, signo, cantidad, m.costo_unitario ?? 0, nueva,
    m.id_empleado_responsable || null, m.id_usuario || null, m.id_conteo || null, m.motivo || null,
    m.referencia || null, m.evidencia_url || null, m.origen || 'MANUAL', m.fecha_hora ?? null]);
  return mov;
}

// Movimiento capturado por un usuario (con reglas de negocio)
export async function registrarMovimiento(d, usuario, alcance) {
  const tipo = String(d.tipo ?? '').toUpperCase();
  if (!TIPOS_MANUALES.includes(tipo)) throw errorHttp(400, 'Tipo de movimiento no válido');
  const origen = await almacen(d.id_almacen, alcance);
  const { rows: [p] } = await pool.query('SELECT * FROM productos WHERE id_producto = $1 AND id_empresa = $2',
    [d.id_producto, origen.id_empresa]);
  if (!p) throw errorHttp(400, 'El producto no pertenece a la empresa del almacén');
  if (!d.id_empleado_responsable) throw errorHttp(400, 'Indica quién es la persona responsable del movimiento');
  const { rows: [emp] } = await pool.query('SELECT id_empresa FROM empleados WHERE id_empleado = $1', [d.id_empleado_responsable]);
  if (!emp || (alcance && !alcance.includes(emp.id_empresa))) throw errorHttp(400, 'Responsable no válido');

  // Mermas, ajustes y salidas no comerciales necesitan una explicación
  const motivo = String(d.motivo ?? '').trim();
  if (['MERMA', 'AJUSTE', 'SALIDA'].includes(tipo) && motivo.length < 8) {
    throw errorHttp(400, 'Explica el motivo (al menos 8 caracteres): queda en el registro que revisa el dueño');
  }

  const base = {
    id_empresa: origen.id_empresa, id_producto: p.id_producto, cantidad: d.cantidad,
    costo_unitario: tipo === 'ENTRADA' && d.costo_unitario ? Number(d.costo_unitario) : Number(p.costo),
    id_empleado_responsable: d.id_empleado_responsable, id_usuario: usuario.id_usuario,
    motivo, referencia: d.referencia, evidencia_url: d.evidencia_url,
  };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let resultado;
    if (tipo === 'TRASPASO') {
      const destino = await almacen(d.id_almacen_destino, alcance);
      if (destino.id_empresa !== origen.id_empresa) throw errorHttp(400, 'Solo se puede traspasar entre almacenes de la misma empresa');
      if (destino.id_almacen === origen.id_almacen) throw errorHttp(400, 'El almacén de destino debe ser distinto');
      const ref = d.referencia || `Traspaso ${origen.nombre} → ${destino.nombre}`;
      const salida = await aplicarMovimiento(client, { ...base, id_almacen: origen.id_almacen, tipo: 'TRASPASO_SALIDA', referencia: ref });
      const entrada = await aplicarMovimiento(client, { ...base, id_almacen: destino.id_almacen, tipo: 'TRASPASO_ENTRADA', referencia: ref });
      resultado = [salida, entrada];
    } else if (tipo === 'AJUSTE') {
      const signo = Number(d.signo) === 1 ? 1 : -1;
      resultado = [await aplicarMovimiento(client, { ...base, id_almacen: origen.id_almacen, tipo, signo })];
    } else {
      resultado = [await aplicarMovimiento(client, { ...base, id_almacen: origen.id_almacen, tipo })];
    }
    // Una entrada actualiza el costo del producto con el último costo de compra
    if (tipo === 'ENTRADA' && Number(d.costo_unitario) > 0) {
      await client.query('UPDATE productos SET costo = $2 WHERE id_producto = $1', [p.id_producto, Number(d.costo_unitario)]);
    }
    await client.query('COMMIT');
    return resultado;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function movimientos({ id_almacen, id_producto, tipo, desde, hasta, limite }, alcance) {
  const { rows } = await pool.query(`
    SELECT m.*, p.nombre AS producto, p.sku, p.unidad, a.nombre AS almacen,
           m.signo * m.cantidad AS cambio, m.cantidad * m.costo_unitario AS valor,
           CONCAT_WS(' ', e.nombres, e.primer_apellido) AS responsable,
           COALESCE(u.nombre, u.correo) AS capturo
    FROM movimientos_inventario m
    JOIN productos p ON p.id_producto = m.id_producto
    JOIN almacenes a ON a.id_almacen = m.id_almacen
    LEFT JOIN empleados e ON e.id_empleado = m.id_empleado_responsable
    LEFT JOIN usuarios u ON u.id_usuario = m.id_usuario
    WHERE ($1::int[] IS NULL OR m.id_empresa = ANY($1))
      AND ($2::int IS NULL OR m.id_almacen = $2)
      AND ($3::int IS NULL OR m.id_producto = $3)
      AND ($4::text IS NULL OR m.tipo = $4 OR ($4 = 'TRASPASO' AND m.tipo LIKE 'TRASPASO%'))
      AND ($5::date IS NULL OR m.fecha_hora >= $5)
      AND ($6::date IS NULL OR m.fecha_hora < $6::date + 1)
    ORDER BY m.fecha_hora DESC, m.id_movimiento DESC
    LIMIT $7`,
  [alcance, id_almacen || null, id_producto || null, tipo || null, desde || null, hasta || null,
    Math.min(Number(limite) || 300, 1000)]);
  return rows;
}

// Personal que puede ser responsable (sin datos de sueldo)
export async function personal(alcance) {
  const { rows } = await pool.query(`
    SELECT e.id_empleado, e.id_empresa, e.id_sucursal, e.numero_empleado,
           CONCAT_WS(' ', e.nombres, e.primer_apellido, e.segundo_apellido) AS nombre, p.titulo_puesto AS puesto
    FROM empleados e JOIN puestos p ON p.id_puesto = e.id_puesto
    WHERE e.estatus = 'ACTIVO' AND ($1::int[] IS NULL OR e.id_empresa = ANY($1))
    ORDER BY e.nombres, e.primer_apellido`, [alcance]);
  return rows;
}

// ---------- Conteos por turno ----------
export async function conteos({ id_almacen, estado }, alcance) {
  const { rows } = await pool.query(`
    SELECT c.*, a.nombre AS almacen, CONCAT_WS(' ', e.nombres, e.primer_apellido) AS contador,
           COUNT(d.id_producto)::int AS productos,
           COUNT(d.contado)::int AS capturados,
           COALESCE(SUM(GREATEST(d.esperado - d.contado, 0) * d.costo_unitario), 0) AS valor_faltante,
           COALESCE(SUM(GREATEST(d.contado - d.esperado, 0) * d.costo_unitario), 0) AS valor_sobrante
    FROM conteos_inventario c
    JOIN almacenes a ON a.id_almacen = c.id_almacen
    LEFT JOIN empleados e ON e.id_empleado = c.id_empleado_contador
    LEFT JOIN conteos_detalle d ON d.id_conteo = c.id_conteo
    WHERE ($1::int[] IS NULL OR c.id_empresa = ANY($1))
      AND ($2::int IS NULL OR c.id_almacen = $2)
      AND ($3::text IS NULL OR c.estado = $3)
    GROUP BY c.id_conteo, a.nombre, e.nombres, e.primer_apellido
    ORDER BY c.fecha DESC, c.creado_en DESC
    LIMIT 200`, [alcance, id_almacen || null, estado || null]);
  return rows;
}

export async function crearConteo(d, usuario, alcance, client = null) {
  const a = await almacen(d.id_almacen, alcance);
  const turno = String(d.turno ?? '').toUpperCase();
  if (!['MATUTINO', 'VESPERTINO', 'NOCTURNO'].includes(turno)) throw errorHttp(400, 'Elige el turno');
  const db = client ?? pool;
  // Productos a contar: los elegidos, o los de alto riesgo (si no hay, los 10 más vendidos)
  let ids = Array.isArray(d.productos) ? d.productos.map(Number).filter(Boolean) : [];
  if (!ids.length) {
    const { rows } = await db.query(`
      SELECT p.id_producto, p.alto_riesgo FROM productos p
      LEFT JOIN movimientos_inventario m ON m.id_producto = p.id_producto AND m.tipo = 'VENTA'
                                        AND m.fecha_hora > CURRENT_DATE - 30
      WHERE p.id_empresa = $1 AND p.activo
      GROUP BY p.id_producto
      ORDER BY p.alto_riesgo DESC, COUNT(m.id_movimiento) DESC
      LIMIT 15`, [a.id_empresa]);
    const riesgo = rows.filter((r) => r.alto_riesgo);
    ids = (riesgo.length ? riesgo : rows.slice(0, 10)).map((r) => r.id_producto);
  }
  if (!ids.length) throw errorHttp(400, 'No hay productos para contar en este almacén');
  const { rows: [c] } = await db.query(`
    INSERT INTO conteos_inventario (id_empresa, id_almacen, fecha, turno, id_empleado_contador, id_usuario, notas, creado_en)
    VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6, $7, COALESCE($8, CURRENT_TIMESTAMP)) RETURNING *`,
  [a.id_empresa, a.id_almacen, d.fecha || null, turno, d.id_empleado_contador || null, usuario?.id_usuario ?? null,
    d.notas || null, d.creado_en ?? null]);
  await db.query(`
    INSERT INTO conteos_detalle (id_conteo, id_producto)
    SELECT $1, id_producto FROM productos WHERE id_producto = ANY($2) AND id_empresa = $3`,
  [c.id_conteo, ids, a.id_empresa]);
  return c;
}

// Personas que checaron en ese almacén (su sucursal) el día y turno del conteo
async function personasEnTurno(db, conteo, almacenRow) {
  const { rows } = await db.query(`
    SELECT e.id_empleado, CONCAT_WS(' ', e.nombres, e.primer_apellido) AS nombre, p.titulo_puesto AS puesto,
           a.hora_entrada, a.hora_salida, a.estatus
    FROM asistencias a
    JOIN empleados e ON e.id_empleado = a.id_empleado
    JOIN puestos p ON p.id_puesto = e.id_puesto
    WHERE a.fecha = $1 AND e.id_empresa = $2
      AND a.estatus IN ('ASISTENCIA', 'RETARDO')
      AND ($3::int IS NULL OR e.id_sucursal = $3)
      AND ${TURNO_SQL} = $4
    ORDER BY a.hora_entrada`, [conteo.fecha, almacenRow.id_empresa, almacenRow.id_sucursal, conteo.turno]);
  return rows;
}

export async function conteo(id, alcance) {
  const { rows: [c] } = await pool.query(`
    SELECT c.*, a.nombre AS almacen, a.id_sucursal, CONCAT_WS(' ', e.nombres, e.primer_apellido) AS contador
    FROM conteos_inventario c JOIN almacenes a ON a.id_almacen = c.id_almacen
    LEFT JOIN empleados e ON e.id_empleado = c.id_empleado_contador
    WHERE c.id_conteo = $1`, [id]);
  if (!c) throw errorHttp(404, 'Conteo no encontrado');
  if (alcance && !alcance.includes(c.id_empresa)) throw errorHttp(403, 'No tienes acceso a ese conteo');
  const cerrado = c.estado === 'CERRADO';
  const { rows: detalle } = await pool.query(`
    SELECT d.id_producto, p.sku, p.codigo_barras, p.nombre, p.unidad, d.contado
           ${cerrado ? `, d.esperado, d.costo_unitario, d.contado - d.esperado AS diferencia,
                        (d.contado - d.esperado) * d.costo_unitario AS valor_diferencia` : ''}
    FROM conteos_detalle d JOIN productos p ON p.id_producto = d.id_producto
    WHERE d.id_conteo = $1 ORDER BY p.nombre`, [id]);
  const resultado = { ...c, detalle };
  if (cerrado) resultado.personas = await personasEnTurno(pool, c, { id_empresa: c.id_empresa, id_sucursal: c.id_sucursal });
  return resultado;
}

export async function capturar(id, detalles, alcance) {
  const c = await conteo(id, alcance);
  if (c.estado !== 'ABIERTO') throw errorHttp(400, 'El conteo ya está cerrado');
  for (const d of detalles ?? []) {
    const contado = d.contado === '' || d.contado === null || d.contado === undefined ? null : Number(d.contado);
    if (contado !== null && !(contado >= 0)) throw errorHttp(400, 'Las cantidades contadas no pueden ser negativas');
    await pool.query('UPDATE conteos_detalle SET contado = $3 WHERE id_conteo = $1 AND id_producto = $2',
      [id, d.id_producto, contado]);
  }
  return conteo(id, alcance);
}

// Cierra el conteo: fija lo esperado, registra faltantes/sobrantes y corrige existencias
export async function cerrarConteo(id, usuario, alcance, { client: externo = null, fecha_hora = null } = {}) {
  const client = externo ?? await pool.connect();
  try {
    if (!externo) await client.query('BEGIN');
    const { rows: [c] } = await client.query('SELECT * FROM conteos_inventario WHERE id_conteo = $1 FOR UPDATE', [id]);
    if (!c) throw errorHttp(404, 'Conteo no encontrado');
    if (alcance && !alcance.includes(c.id_empresa)) throw errorHttp(403, 'No tienes acceso a ese conteo');
    if (c.estado !== 'ABIERTO') throw errorHttp(400, 'El conteo ya está cerrado');
    const { rows: detalle } = await client.query(`
      SELECT d.id_producto, d.contado, p.costo, COALESCE(x.cantidad, 0) AS esperado
      FROM conteos_detalle d JOIN productos p ON p.id_producto = d.id_producto
      LEFT JOIN existencias x ON x.id_almacen = $2 AND x.id_producto = d.id_producto
      WHERE d.id_conteo = $1`, [id, c.id_almacen]);
    if (detalle.some((d) => d.contado === null)) throw errorHttp(400, 'Captura todos los productos antes de cerrar el conteo');

    for (const d of detalle) {
      const diferencia = Number(d.contado) - Number(d.esperado);
      await client.query(`UPDATE conteos_detalle SET esperado = $3, costo_unitario = $4
                          WHERE id_conteo = $1 AND id_producto = $2`, [id, d.id_producto, d.esperado, d.costo]);
      if (diferencia !== 0) {
        await aplicarMovimiento(client, {
          id_empresa: c.id_empresa, id_almacen: c.id_almacen, id_producto: d.id_producto,
          tipo: diferencia < 0 ? 'FALTANTE' : 'SOBRANTE', cantidad: Math.abs(diferencia), costo_unitario: d.costo,
          id_empleado_responsable: c.id_empleado_contador, id_usuario: usuario?.id_usuario, id_conteo: id,
          motivo: `Conteo de turno ${c.turno.toLowerCase()} del ${c.fecha}`, origen: 'CONTEO', fecha_hora,
          permitirNegativo: true,
        });
      }
    }
    await client.query(`UPDATE conteos_inventario SET estado = 'CERRADO', cerrado_en = COALESCE($2, CURRENT_TIMESTAMP)
                        WHERE id_conteo = $1`, [id, fecha_hora]);
    if (!externo) await client.query('COMMIT');
  } catch (e) {
    if (!externo) await client.query('ROLLBACK');
    throw e;
  } finally {
    if (!externo) client.release();
  }
  return externo ? null : conteo(id, alcance);
}

// ---------- Reporte de faltantes ----------
export async function reporteFaltantes({ desde, hasta, id_almacen }, alcance) {
  const params = [alcance, desde, hasta, id_almacen || null];
  const filtroMov = `($1::int[] IS NULL OR m.id_empresa = ANY($1)) AND m.fecha_hora >= $2::date
                     AND m.fecha_hora < $3::date + 1 AND ($4::int IS NULL OR m.id_almacen = $4)`;

  const [{ rows: [resumen] }, { rows: porTipo }, { rows: productosR }, { rows: conteosR }, { rows: manuales }] = await Promise.all([
    pool.query(`
      SELECT COUNT(*)::int AS conteos,
             COUNT(*) FILTER (WHERE faltante > 0)::int AS conteos_con_faltante,
             COALESCE(SUM(faltante), 0) AS valor_faltante,
             COALESCE(SUM(sobrante), 0) AS valor_sobrante
      FROM (SELECT c.id_conteo,
                   SUM(GREATEST(d.esperado - d.contado, 0) * d.costo_unitario) AS faltante,
                   SUM(GREATEST(d.contado - d.esperado, 0) * d.costo_unitario) AS sobrante
            FROM conteos_inventario c JOIN conteos_detalle d ON d.id_conteo = c.id_conteo
            WHERE c.estado = 'CERRADO' AND ($1::int[] IS NULL OR c.id_empresa = ANY($1))
              AND c.fecha BETWEEN $2 AND $3 AND ($4::int IS NULL OR c.id_almacen = $4)
            GROUP BY c.id_conteo) t`, params),
    pool.query(`
      SELECT m.tipo, COUNT(*)::int AS movimientos, SUM(m.cantidad * m.costo_unitario) AS valor
      FROM movimientos_inventario m
      WHERE ${filtroMov} AND m.tipo IN ('MERMA', 'AJUSTE', 'SALIDA', 'FALTANTE', 'SOBRANTE')
      GROUP BY m.tipo`, params),
    pool.query(`
      SELECT MIN(p.id_producto) AS id_producto, p.nombre, p.sku,
             SUM(m.cantidad)::float AS piezas, SUM(m.cantidad * m.costo_unitario) AS valor, COUNT(*)::int AS veces
      FROM movimientos_inventario m JOIN productos p ON p.id_producto = m.id_producto
      WHERE ${filtroMov} AND m.tipo = 'FALTANTE'
      GROUP BY p.sku, p.nombre ORDER BY valor DESC LIMIT 10`, params),
    pool.query(`
      SELECT c.id_conteo, c.fecha, c.turno, c.id_almacen, a.nombre AS almacen, a.id_sucursal, c.id_empresa,
             SUM(GREATEST(d.esperado - d.contado, 0) * d.costo_unitario) AS valor_faltante
      FROM conteos_inventario c
      JOIN almacenes a ON a.id_almacen = c.id_almacen
      JOIN conteos_detalle d ON d.id_conteo = c.id_conteo
      WHERE c.estado = 'CERRADO' AND ($1::int[] IS NULL OR c.id_empresa = ANY($1))
        AND c.fecha BETWEEN $2 AND $3 AND ($4::int IS NULL OR c.id_almacen = $4)
      GROUP BY c.id_conteo, a.nombre, a.id_sucursal
      ORDER BY c.fecha DESC, c.turno`, params),
    pool.query(`
      SELECT m.id_movimiento, m.fecha_hora, m.tipo, m.signo, m.cantidad, m.cantidad * m.costo_unitario AS valor, m.motivo,
             p.nombre AS producto, a.nombre AS almacen,
             CONCAT_WS(' ', e.nombres, e.primer_apellido) AS responsable, COALESCE(u.nombre, u.correo) AS capturo
      FROM movimientos_inventario m
      JOIN productos p ON p.id_producto = m.id_producto
      JOIN almacenes a ON a.id_almacen = m.id_almacen
      LEFT JOIN empleados e ON e.id_empleado = m.id_empleado_responsable
      LEFT JOIN usuarios u ON u.id_usuario = m.id_usuario
      WHERE ${filtroMov} AND m.tipo IN ('MERMA', 'AJUSTE', 'SALIDA')
      ORDER BY m.cantidad * m.costo_unitario DESC LIMIT 15`, params),
  ]);

  // Cruce con asistencia: quién estaba en turno en cada conteo
  const personas = new Map();
  const conteosConPersonas = [];
  for (const c of conteosR) {
    const enTurno = await personasEnTurno(pool, c, c);
    const falto = Number(c.valor_faltante) > 0;
    for (const p of enTurno) {
      const r = personas.get(p.id_empleado) ?? { id_empleado: p.id_empleado, nombre: p.nombre, puesto: p.puesto,
        conteos: 0, conteos_con_faltante: 0, valor_en_sus_turnos: 0 };
      r.conteos += 1;
      if (falto) { r.conteos_con_faltante += 1; r.valor_en_sus_turnos += Number(c.valor_faltante); }
      personas.set(p.id_empleado, r);
    }
    if (falto) conteosConPersonas.push({ ...c, personas: enTurno.map((p) => p.nombre) });
  }
  const totalConFaltante = conteosConPersonas.length;
  const listaPersonas = [...personas.values()]
    .map((p) => ({ ...p, proporcion: p.conteos ? p.conteos_con_faltante / p.conteos : 0 }))
    .sort((a, b) => b.conteos_con_faltante - a.conteos_con_faltante || b.proporcion - a.proporcion);

  return {
    periodo: { desde, hasta },
    resumen: { ...resumen, por_tipo: porTipo },
    productos: productosR,
    conteos_con_faltante: conteosConPersonas,
    personas: listaPersonas,
    total_conteos_con_faltante: totalConFaltante,
    movimientos_manuales: manuales,
  };
}

// Resumen corto para el panel del dueño
export async function resumenPanel(alcance) {
  const { rows: [r] } = await pool.query(`
    SELECT
      (SELECT COALESCE(SUM(m.cantidad * m.costo_unitario), 0) FROM movimientos_inventario m
        WHERE m.tipo = 'FALTANTE' AND m.fecha_hora > CURRENT_DATE - 30 AND ($1::int[] IS NULL OR m.id_empresa = ANY($1))) AS faltante_30d,
      (SELECT COALESCE(SUM(m.cantidad * m.costo_unitario), 0) FROM movimientos_inventario m
        WHERE m.tipo = 'MERMA' AND m.fecha_hora > CURRENT_DATE - 30 AND ($1::int[] IS NULL OR m.id_empresa = ANY($1))) AS merma_30d,
      (SELECT COUNT(*)::int FROM existencias x JOIN productos p ON p.id_producto = x.id_producto
        WHERE p.activo AND x.cantidad < p.stock_minimo AND ($1::int[] IS NULL OR p.id_empresa = ANY($1))) AS bajo_minimo,
      (SELECT COALESCE(SUM(x.cantidad * p.costo), 0) FROM existencias x JOIN productos p ON p.id_producto = x.id_producto
        WHERE p.activo AND ($1::int[] IS NULL OR p.id_empresa = ANY($1))) AS valor_inventario,
      (SELECT COUNT(*)::int FROM almacenes WHERE $1::int[] IS NULL OR id_empresa = ANY($1)) AS almacenes`, [alcance]);
  return r;
}
