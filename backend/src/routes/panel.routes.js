import { Router } from 'express';
import { pool } from '../config/db.js';
import { alcance, permitir, STAFF } from '../middlewares/auth.js';
import { iaDisponible } from '../ia/cliente.js';
import { h } from '../utils.js';
import { pendientesPor } from '../services/alertas.service.js';

const router = Router();

// Resumen por empresa cliente para el panel del despacho
router.get('/', permitir(...STAFF), h(async (req, res) => {
  const { rows } = await pool.query(`
    SELECT em.id_empresa, em.nombre_comercial, em.rfc,
      (SELECT COUNT(*) FROM empleados e WHERE e.id_empresa = em.id_empresa AND e.estatus = 'ACTIVO')::int AS empleados_activos,
      (SELECT COUNT(*) FROM empleados e JOIN v_contrato_actual c ON c.id_empleado = e.id_empleado
        WHERE e.id_empresa = em.id_empresa AND e.estatus = 'ACTIVO' AND c.vencido)::int AS contratos_vencidos,
      (SELECT COUNT(*) FROM solicitudes_permisos s JOIN empleados e ON e.id_empleado = s.id_empleado
        WHERE e.id_empresa = em.id_empresa AND s.estado_aprobacion = 'PENDIENTE')::int AS permisos_pendientes,
      0::int AS alertas_pendientes,
      (SELECT COUNT(*) FROM asistencias a JOIN empleados e ON e.id_empleado = a.id_empleado
        WHERE e.id_empresa = em.id_empresa AND a.estatus IN ('FALTA', 'RETARDO')
          AND a.fecha >= CURRENT_DATE - 30)::int AS incidencias_30d,
      (SELECT row_to_json(x) FROM (SELECT id_nomina, periodo_nombre, estatus, fecha_pago FROM nominas_cabecera n
        WHERE n.id_empresa = em.id_empresa AND n.estatus <> 'CANCELADA'
        ORDER BY n.fecha_inicio DESC LIMIT 1) x) AS ultima_nomina
    FROM empresas em
    WHERE em.activo AND ($1::int[] IS NULL OR em.id_empresa = ANY($1))
    ORDER BY em.nombre_comercial`, [alcance(req)]);
  const alertas = await pendientesPor('id_empresa', rows.map((r) => r.id_empresa));
  for (const r of rows) r.alertas_pendientes = alertas.get(r.id_empresa) ?? 0;
  res.json({ empresas: rows, ia_configurada: iaDisponible() });
}));

// Series para las gráficas del panel. ?id_empresa= limita a una empresa del alcance
router.get('/graficas', permitir(...STAFF), h(async (req, res) => {
  let empresas = alcance(req);
  const filtro = Number(req.query.id_empresa) || null;
  if (filtro) {
    if (empresas && !empresas.includes(filtro)) return res.status(403).json({ error: 'No tienes acceso a esa empresa' });
    empresas = [filtro];
  }

  // Costo por periodo: las últimas 6 fechas de pago, desglosado por empresa
  const costo = await pool.query(`
    WITH periodos AS (
      SELECT DISTINCT fecha_pago FROM nominas_cabecera
      WHERE estatus <> 'CANCELADA' AND ($1::int[] IS NULL OR id_empresa = ANY($1))
      ORDER BY fecha_pago DESC LIMIT 6)
    SELECT n.fecha_pago, MIN(n.periodo_nombre) AS periodo, n.id_empresa, em.nombre_comercial AS empresa,
      COALESCE(SUM(d.monto) FILTER (WHERE c.tipo = 'PERCEPCION'), 0)::numeric AS percepciones,
      COALESCE(SUM(d.monto) FILTER (WHERE c.tipo = 'DEDUCCION'), 0)::numeric AS deducciones,
      COUNT(DISTINCT d.id_empleado)::int AS empleados
    FROM nominas_cabecera n
    JOIN periodos p ON p.fecha_pago = n.fecha_pago
    JOIN empresas em ON em.id_empresa = n.id_empresa
    LEFT JOIN nominas_detalles d ON d.id_nomina = n.id_nomina
    LEFT JOIN conceptos_nomina c ON c.id_concepto = d.id_concepto
    WHERE n.estatus <> 'CANCELADA' AND ($1::int[] IS NULL OR n.id_empresa = ANY($1))
    GROUP BY n.fecha_pago, n.id_empresa, em.nombre_comercial
    ORDER BY n.fecha_pago, em.nombre_comercial`, [empresas]);

  // Asistencias: los 14 días que terminan en el último día con registros (hasta hoy)
  const asis = await pool.query(`
    WITH fin AS (
      SELECT MAX(a.fecha) AS f FROM asistencias a JOIN empleados e ON e.id_empleado = a.id_empleado
      WHERE a.fecha <= CURRENT_DATE AND ($1::int[] IS NULL OR e.id_empresa = ANY($1)))
    SELECT a.fecha, a.estatus, COUNT(*)::int AS n
    FROM asistencias a JOIN empleados e ON e.id_empleado = a.id_empleado, fin
    WHERE a.fecha > fin.f - 14 AND a.fecha <= fin.f AND ($1::int[] IS NULL OR e.id_empresa = ANY($1))
    GROUP BY a.fecha, a.estatus ORDER BY a.fecha`, [empresas]);

  // Alertas de auditoría por severidad (PostgreSQL)
  const { rows: grupos } = await pool.query(`
    SELECT datos_auditoria->>'severidad' AS severidad, revisada, COUNT(*)::int AS n
    FROM bitacora_auditoria
    WHERE ($1::int[] IS NULL OR id_empresa = ANY($1))
    GROUP BY datos_auditoria->>'severidad', revisada`,
    [empresas]
  );

  const alertas = ['ALTA', 'MEDIA', 'BAJA'].map((severidad) => ({
    severidad,
    pendientes: grupos.find((g) => g.severidad === severidad && !g.revisada)?.n ?? 0,
    revisadas: grupos.find((g) => g.severidad === severidad && g.revisada)?.n ?? 0,
  }));

  const { rows: tipos } = await pool.query(`
    SELECT datos_auditoria->>'tipo' AS tipo, COUNT(*)::int AS n
    FROM bitacora_auditoria
    WHERE revisada = FALSE AND ($1::int[] IS NULL OR id_empresa = ANY($1))
    GROUP BY datos_auditoria->>'tipo'
    ORDER BY n DESC
    LIMIT 5`,
    [empresas]
  );

  res.json({
    costo: costo.rows,
    asistencias: asis.rows,
    alertas,
    alertas_tipo: tipos,
  });
}));

export default router;