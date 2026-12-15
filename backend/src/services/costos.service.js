import { pool } from '../config/db.js';
import { errorHttp } from '../utils.js';

// Pérdidas de inventario: lo que sale sin venderse (faltantes de conteo, mermas y ajustes a la baja);
// los sobrantes de conteo se restan porque la mercancía sí apareció.
const PERDIDA = `(m.tipo IN ('FALTANTE', 'MERMA') OR (m.tipo = 'AJUSTE' AND m.signo = -1))`;
const valor = 'm.cantidad * m.costo_unitario';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

// Costo de personal, pérdidas de inventario y valor del inventario por sucursal en un rango de fechas
export async function porSucursal(alcance, { desde, hasta, id_empresa } = {}) {
  if (!ISO.test(desde ?? '') || !ISO.test(hasta ?? '')) throw errorHttp(400, 'Indica el rango de fechas');
  if (desde > hasta) throw errorHttp(400, 'La fecha inicial es posterior a la final');
  let empresas = alcance;
  if (id_empresa) {
    const id = Number(id_empresa);
    if (alcance && !alcance.includes(id)) throw errorHttp(403, 'No tienes acceso a esa empresa');
    empresas = [id];
  }
  const p = [empresas, desde, hasta];

  const [personal, perdidas, inventario, productos, semanas] = await Promise.all([
    // Percepciones brutas de las nóminas cuya fecha de pago cae en el rango
    pool.query(`
      SELECT e.id_sucursal,
             COUNT(DISTINCT e.id_empleado)::int AS personas,
             COALESCE(SUM(d.monto) FILTER (WHERE c.codigo NOT IN ('P003', 'P004', 'P005', 'P006')), 0) AS sueldos,
             COALESCE(SUM(d.monto) FILTER (WHERE c.codigo IN ('P003', 'P004')), 0) AS horas_extra,
             COALESCE(SUM(d.monto) FILTER (WHERE c.codigo IN ('P005', 'P006')), 0) AS prestaciones
      FROM nominas_detalles d
      JOIN nominas_cabecera n ON n.id_nomina = d.id_nomina
      JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
      JOIN empleados e ON e.id_empleado = d.id_empleado
      WHERE c.tipo = 'PERCEPCION' AND n.estatus IN ('CALCULADA', 'PAGADA')
        AND n.fecha_pago BETWEEN $2 AND $3 AND ($1::int[] IS NULL OR n.id_empresa = ANY($1))
      GROUP BY e.id_sucursal`, p),
    pool.query(`
      SELECT a.id_sucursal,
             COALESCE(SUM(${valor}) FILTER (WHERE m.tipo = 'FALTANTE'), 0) AS faltantes,
             COALESCE(SUM(${valor}) FILTER (WHERE m.tipo = 'MERMA'), 0) AS mermas,
             COALESCE(SUM(${valor}) FILTER (WHERE m.tipo = 'AJUSTE' AND m.signo = -1), 0) AS ajustes,
             COALESCE(SUM(${valor}) FILTER (WHERE m.tipo = 'SOBRANTE'), 0) AS sobrantes
      FROM movimientos_inventario m JOIN almacenes a ON a.id_almacen = m.id_almacen
      WHERE m.fecha_hora >= $2::date AND m.fecha_hora < $3::date + 1
        AND ($1::int[] IS NULL OR m.id_empresa = ANY($1))
      GROUP BY a.id_sucursal`, p),
    pool.query(`
      SELECT a.id_sucursal, COALESCE(SUM(x.cantidad * pr.costo), 0) AS valor, COUNT(*) FILTER (WHERE x.cantidad > 0)::int AS productos
      FROM existencias x JOIN almacenes a ON a.id_almacen = x.id_almacen JOIN productos pr ON pr.id_producto = x.id_producto
      WHERE a.activo AND ($1::int[] IS NULL OR a.id_empresa = ANY($1))
      GROUP BY a.id_sucursal`, [empresas]),
    // Qué se pierde más, en pesos
    pool.query(`
      SELECT pr.sku, pr.nombre, s.nombre AS sucursal,
             SUM(m.cantidad)::float AS piezas, SUM(${valor}) AS valor
      FROM movimientos_inventario m
      JOIN productos pr ON pr.id_producto = m.id_producto
      JOIN almacenes a ON a.id_almacen = m.id_almacen LEFT JOIN sucursales s ON s.id_sucursal = a.id_sucursal
      WHERE ${PERDIDA} AND m.fecha_hora >= $2::date AND m.fecha_hora < $3::date + 1
        AND ($1::int[] IS NULL OR m.id_empresa = ANY($1))
      GROUP BY pr.sku, pr.nombre, s.nombre ORDER BY valor DESC LIMIT 8`, p),
    // Pérdidas por semana (lunes de cada semana)
    pool.query(`
      SELECT a.id_sucursal, date_trunc('week', m.fecha_hora)::date AS semana,
             SUM(CASE WHEN m.tipo = 'SOBRANTE' THEN -${valor} ELSE ${valor} END) AS neto
      FROM movimientos_inventario m JOIN almacenes a ON a.id_almacen = m.id_almacen
      WHERE (${PERDIDA} OR m.tipo = 'SOBRANTE') AND m.fecha_hora >= $2::date AND m.fecha_hora < $3::date + 1
        AND ($1::int[] IS NULL OR m.id_empresa = ANY($1))
      GROUP BY 1, 2 ORDER BY 2`, p),
  ]);

  const { rows: sucs } = await pool.query(`
    SELECT s.id_sucursal, s.nombre, em.nombre_comercial AS empresa FROM sucursales s JOIN empresas em ON em.id_empresa = s.id_empresa
    WHERE $1::int[] IS NULL OR s.id_empresa = ANY($1) ORDER BY s.nombre`, [empresas]);

  const mapa = (rows) => new Map(rows.map((r) => [r.id_sucursal ?? 0, r]));
  const P = mapa(personal.rows); const L = mapa(perdidas.rows); const I = mapa(inventario.rows);
  const dias = Math.round((new Date(`${hasta}T12:00:00`) - new Date(`${desde}T12:00:00`)) / 864e5) + 1;

  const lista = [...sucs, ...(P.has(0) || L.has(0) || I.has(0) ? [{ id_sucursal: 0, nombre: 'Sin sucursal', empresa: '' }] : [])]
    .map((s) => {
      const per = P.get(s.id_sucursal) ?? {}; const los = L.get(s.id_sucursal) ?? {}; const inv = I.get(s.id_sucursal) ?? {};
      const costoPersonal = r2(Number(per.sueldos || 0) + Number(per.horas_extra || 0) + Number(per.prestaciones || 0));
      const perdidaBruta = r2(Number(los.faltantes || 0) + Number(los.mermas || 0) + Number(los.ajustes || 0));
      const perdidaNeta = r2(perdidaBruta - Number(los.sobrantes || 0));
      const sueldoDiario = costoPersonal / dias;
      return {
        id_sucursal: s.id_sucursal || null, sucursal: s.nombre, empresa: s.empresa,
        personas: per.personas ?? 0,
        personal: { sueldos: r2(per.sueldos), horas_extra: r2(per.horas_extra), prestaciones: r2(per.prestaciones), total: costoPersonal },
        perdidas: { faltantes: r2(los.faltantes), mermas: r2(los.mermas), ajustes: r2(los.ajustes), sobrantes: r2(los.sobrantes), neto: perdidaNeta },
        inventario: { valor: r2(inv.valor), productos: inv.productos ?? 0 },
        tiene_almacen: I.has(s.id_sucursal) || L.has(s.id_sucursal),
        // Cuántos días de nómina de la sucursal se van en pérdidas
        perdida_en_dias_de_nomina: sueldoDiario > 0 ? Math.round((perdidaNeta / sueldoDiario) * 10) / 10 : null,
        costo_total: r2(costoPersonal + Math.max(perdidaNeta, 0)),
      };
    })
    .filter((s) => s.personas || s.tiene_almacen || s.personal.total)
    .sort((a, b) => b.costo_total - a.costo_total);

  const suma = (f) => r2(lista.reduce((t, s) => t + f(s), 0));
  return {
    desde, hasta, dias,
    totales: {
      personal: suma((s) => s.personal.total),
      horas_extra: suma((s) => s.personal.horas_extra),
      perdidas: suma((s) => s.perdidas.neto),
      inventario: suma((s) => s.inventario.valor),
      personas: lista.reduce((t, s) => t + s.personas, 0),
    },
    sucursales: lista,
    productos_perdidos: productos.rows.map((r) => ({ ...r, valor: r2(r.valor) })),
    semanas: semanas.rows.map((r) => ({ id_sucursal: r.id_sucursal, semana: r.semana, neto: r2(r.neto) })),
  };
}
