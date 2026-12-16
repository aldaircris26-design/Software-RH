import archiver from 'archiver';
import { pool } from '../config/db.js';

// Tablas cuyo contenido no se respalda (datos temporales o sensibles)
const SIN_DATOS = new Set(['sesiones']);
// Lee todo como texto para no perder precisión en fechas y decimales
const COMO_TEXTO = { getTypeParser: () => (v) => v };

const q = (id) => `"${id.replaceAll('"', '""')}"`;
const fechaArchivo = (d) => d.toISOString().slice(0, 16).replace('T', '_').replace(':', '-');

// Ordena las tablas para insertar primero las que no dependen de otras (llaves foráneas)
function ordenarPorDependencias(tablas, fks) {
  const pendientes = new Set(tablas);
  const orden = [];
  while (pendientes.size) {
    const listas = [...pendientes].filter((t) =>
      !fks.some((f) => f.hija === t && f.padre !== t && pendientes.has(f.padre)));
    const lote = listas.length ? listas : [pendientes.values().next().value];
    for (const t of lote.sort()) { orden.push(t); pendientes.delete(t); }
  }
  return orden;
}

async function volcarPostgres(client) {
  const { rows: tablas } = await client.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`);
  const { rows: fks } = await client.query(`
    SELECT conrelid::regclass::text AS hija, confrelid::regclass::text AS padre
    FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`);
  const limpiar = (t) => t.replaceAll('"', '');
  const orden = ordenarPorDependencias(tablas.map((t) => t.table_name), fks.map((f) => ({ hija: limpiar(f.hija), padre: limpiar(f.padre) })));
  const { rows: seriales } = await client.query(`
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_default LIKE 'nextval(%'`);

  const partes = [
    '-- =============================================================',
    `-- Respaldo de PostgreSQL · Nexora Systems RH · ${new Date().toISOString()}`,
    '-- Solo datos. Restaurar sobre una base con el esquema creado',
    '-- (el backend lo crea solo al arrancar).',
    '-- ADVERTENCIA: borra los datos actuales de las tablas incluidas.',
    '-- =============================================================',
    'BEGIN;',
    `TRUNCATE TABLE ${orden.map(q).join(', ')} RESTART IDENTITY CASCADE;`,
    '',
  ];
  let registros = 0;
  const conteo = {};
  for (const tabla of orden) {
    if (SIN_DATOS.has(tabla)) { conteo[tabla] = 0; continue; }
    const r = await client.query({ text: `SELECT * FROM ${q(tabla)}`, types: COMO_TEXTO });
    conteo[tabla] = r.rowCount;
    registros += r.rowCount;
    if (!r.rowCount) continue;
    const columnas = r.fields.map((f) => q(f.name)).join(', ');
    partes.push(`-- ${tabla}: ${r.rowCount} registro(s)`);
    for (let i = 0; i < r.rows.length; i += 200) {
      const valores = r.rows.slice(i, i + 200).map((fila) =>
        `(${r.fields.map((f) => (fila[f.name] === null ? 'NULL' : client.escapeLiteral(fila[f.name]))).join(', ')})`);
      partes.push(`INSERT INTO ${q(tabla)} (${columnas}) VALUES\n  ${valores.join(',\n  ')};`);
    }
    partes.push('');
  }
  for (const { table_name: t, column_name: c } of seriales) {
    partes.push(`SELECT setval(pg_get_serial_sequence('${q(t)}', '${c}'), COALESCE((SELECT MAX(${q(c)}) FROM ${q(t)}), 1), (SELECT MAX(${q(c)}) FROM ${q(t)}) IS NOT NULL);`);
  }
  partes.push('COMMIT;', '');
  return { sql: partes.join('\n'), tablas: orden.length, registros, conteo };
}

function leeme(nombreZip, pg) {
  return `RESPALDO ADMINRHN
=================
Archivo: ${nombreZip}
Fecha:   ${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}

Contenido
- postgresql.sql      Datos de ${pg.tablas} tablas (${pg.registros} registros)
- manifiesto.json     Conteo por tabla

Cómo restaurar
PostgreSQL (el esquema lo crea el backend al arrancar):
  psql "CADENA_DE_CONEXION" -f postgresql.sql
El script borra los datos actuales de esas tablas y carga los del respaldo
en una sola transacción: si algo falla, no se aplica nada.

Este archivo contiene datos personales (CURP, RFC, NSS y salarios).
Guárdalo en un lugar seguro y no lo compartas.
`;
}

let enCurso = false;

export async function generar(idUsuario) {
  if (enCurso) throw Object.assign(new Error('Ya se está generando un respaldo, espera a que termine'), { status: 409 });
  enCurso = true;
  const inicio = Date.now();
  const ahora = new Date();
  const nombreZip = `respaldo-adminrhn-${fechaArchivo(ahora)}.zip`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const pg = await volcarPostgres(client);
    await client.query('COMMIT');

    const zip = archiver('zip', { zlib: { level: 9 } });
    const trozos = [];
    zip.on('data', (t) => trozos.push(t));
    const terminado = new Promise((ok, mal) => { zip.on('end', ok); zip.on('error', mal); });
    zip.append(pg.sql, { name: 'postgresql.sql' });
    zip.append(JSON.stringify({
      generado: ahora.toISOString(), postgresql: pg.conteo,
    }, null, 2), { name: 'manifiesto.json' });
    zip.append(leeme(nombreZip, pg), { name: 'LEEME.txt' });
    await zip.finalize();
    await terminado;
    const buffer = Buffer.concat(trozos);

    const { rows: [registro] } = await pool.query(`
      INSERT INTO respaldos (id_usuario, archivo, tamano_bytes, tablas, registros, colecciones, documentos, duracion_ms, estado)
      VALUES ($1, $2, $3, $4, $5, 0, 0, $6, 'OK') RETURNING *`,
      [idUsuario, nombreZip, buffer.length, pg.tablas, pg.registros, Date.now() - inicio]);
    return { buffer, nombreZip, registro };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    await pool.query(`
      INSERT INTO respaldos (id_usuario, archivo, duracion_ms, estado, error) VALUES ($1, $2, $3, 'ERROR', $4)`,
      [idUsuario, nombreZip, Date.now() - inicio, e.message]).catch(() => {});
    throw e;
  } finally {
    client.release();
    enCurso = false;
  }
}

export async function historial() {
  const { rows } = await pool.query(`
    SELECT r.*, u.correo,
           COALESCE(em.nombres || ' ' || em.primer_apellido, u.nombre, u.correo) AS usuario
    FROM respaldos r
    LEFT JOIN usuarios u ON u.id_usuario = r.id_usuario
    LEFT JOIN empleados em ON em.id_empleado = u.id_empleado
    ORDER BY r.creado_en DESC LIMIT 50`);
  return rows;
}