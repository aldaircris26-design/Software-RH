import { pool } from '../config/db.js';

const ORDEN = { ALTA: 1, MEDIA: 2, BAJA: 3 };

// Agrega nombres de empresa, periodo y empleado y ordena por severidad
export async function enriquecer(docs) {
  if (!docs.length) return [];
  const ids = (campo) => [...new Set(docs.map((d) => Number(d[campo])).filter(Number.isInteger))];
  const [empresas, nominas, empleados] = await Promise.all([
    pool.query('SELECT id_empresa, nombre_comercial FROM empresas WHERE id_empresa = ANY($1)', [ids('id_empresa')]),
    pool.query('SELECT id_nomina, periodo_nombre FROM nominas_cabecera WHERE id_nomina = ANY($1)', [ids('id_nomina')]),
    pool.query('SELECT id_empleado, nombres, primer_apellido FROM empleados WHERE id_empleado = ANY($1)', [ids('id_empleado')]),
  ]);
  const mE = new Map(empresas.rows.map((r) => [r.id_empresa, r.nombre_comercial]));
  const mN = new Map(nominas.rows.map((r) => [r.id_nomina, r.periodo_nombre]));
  const mP = new Map(empleados.rows.map((r) => [r.id_empleado, r]));

  return docs
    .map((row) => {
      const a = { ...(row.datos_auditoria || {}), ...row };
      const p = mP.get(Number(a.id_empleado));
      return {
        ...a,
        id_alerta: String(row.id),
        empresa: mE.get(Number(a.id_empresa)) ?? null,
        periodo_nombre: mN.get(Number(a.id_nomina)) ?? null,
        nombres: p?.nombres ?? null,
        primer_apellido: p?.primer_apellido ?? null,
        revisada: Boolean(a.revisada),
        origen: a.origen ?? 'REGLA',
        fecha_creacion: row.creado_en,
      };
    })
    .sort((a, b) => Number(a.revisada) - Number(b.revisada)
      || (ORDEN[a.severidad] ?? 4) - (ORDEN[b.severidad] ?? 4)
      || new Date(b.fecha_creacion ?? 0) - new Date(a.fecha_creacion ?? 0));
}

export async function listar({ revisada, id_empresa, id_nomina }, alcance) {
  const cond = [];
  const params = [];

  if (revisada === 'true' || revisada === true) {
    cond.push('revisada = TRUE');
  } else if (revisada === 'false' || revisada === false) {
    cond.push('revisada = FALSE');
  }

  if (id_nomina) {
    params.push(Number(id_nomina));
    cond.push(`id_nomina = $${params.length}`);
  }

  if (alcance) {
    if (id_empresa && alcance.includes(Number(id_empresa))) {
      params.push(Number(id_empresa));
      cond.push(`id_empresa = $${params.length}`);
    } else {
      params.push(alcance);
      cond.push(`id_empresa = ANY($${params.length})`);
    }
  } else if (id_empresa) {
    params.push(Number(id_empresa));
    cond.push(`id_empresa = $${params.length}`);
  }

  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const { rows } = await pool.query(`SELECT * FROM bitacora_auditoria ${where} LIMIT 500`, params);
  return enriquecer(rows);
}

// Conteo de pendientes agrupado por un campo (id_empresa o id_nomina)
export async function pendientesPor(campo, ids, { severidad } = {}) {
  const permitidos = new Set(['id_empresa', 'id_nomina']);
  if (!permitidos.has(campo)) throw new Error('Campo de agrupación inválido');

  const params = [ids.map(Number)];
  let extra = '';
  if (severidad) {
    params.push(severidad);
    extra = `AND datos_auditoria->>'severidad' = $2`;
  }

  const { rows } = await pool.query(
    `SELECT ${campo} AS clave, COUNT(*)::int AS n
     FROM bitacora_auditoria
     WHERE revisada = FALSE AND ${campo} = ANY($1) ${extra}
     GROUP BY ${campo}`,
    params
  );
  return new Map(rows.map((g) => [Number(g.clave), g.n]));
}

export async function buscar(id) {
  const numId = Number(id);
  if (Number.isNaN(numId)) return null;
  const { rows } = await pool.query('SELECT * FROM bitacora_auditoria WHERE id = $1', [numId]);
  return rows[0] || null;
}

export async function marcar(doc, revisada, idUsuario) {
  const nuevoJson = {
    ...(doc.datos_auditoria || {}),
    revisada_por: revisada ? idUsuario : null,
    revisada_en: revisada ? new Date().toISOString() : null,
  };
  const { rows } = await pool.query(
    `UPDATE bitacora_auditoria
     SET revisada = $1, datos_auditoria = $2::jsonb
     WHERE id = $3
     RETURNING *`,
    [Boolean(revisada), JSON.stringify(nuevoJson), doc.id]
  );
  const [r] = await enriquecer([rows[0]]);
  return r;
}