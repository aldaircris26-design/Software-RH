import { readFile } from 'node:fs/promises';
import { pool } from './db.js';
import { cargarDemo, cargarDemoFiscal, cargarDemoFotos, cargarDemoInfonavit, cargarDemoPortal2, rellenarAsistenciasDemo, cargarDemoPermisos, cargarDemoPortal, cargarDemoRH } from './demo.js';

const SQL_ESQUEMA = new URL('../../../database/schema.sql', import.meta.url);
/*
 * Pasos que se aplican UNA sola vez (quedan registrados en migraciones_app).
 * 2026-12-seguridad: contraseñas nuevas para las cuentas de prueba (solo se guardan
 * cifradas con bcrypt; las contraseñas en claro NO están en el repositorio),
 * asegura un dueño del despacho y que la contadora atienda a todas las empresas.
 */
const PASOS_UNICOS = [
  {
    nombre: '2026-12-seguridad',
    sql: `
      UPDATE usuarios u SET password_hash = v.hash, password_actualizada_en = CURRENT_TIMESTAMP,
                            debe_cambiar_password = FALSE
      FROM (VALUES
      ('despacho@nominadespacho.mx', '$2b$12$HnU0AVK.bsLGZD7UBpKG5e86ESfgvJibrOLoQcPKAYcHMLPxiIDq6'),
      ('sofia.ramirez@tecnomorelia.com', '$2b$12$0bfKkbc3FX1G/Wa5846jF.AJ8ZkfhWbJE7PnpcpDkN2jedjUo4Pwm'),
      ('admin.rh@nexosagro.com', '$2b$12$dD8XXfuJ/ay6/FILi.roju8CHamImx.7LJZaBT/nxwVR.YYcIN.fS'),
      ('mariana.lopez@nexosagro.com', '$2b$12$HQwqVhn2ZQcKdWt0Z/m9heD2RaX63iNB3KVJPZuz.nY6gpb7olpxO')
      ) AS v(correo, hash)
      WHERE LOWER(u.correo) = v.correo;

      INSERT INTO usuarios (id_empresa, id_empleado, correo, password_hash, rol, nombre)
      SELECT NULL, NULL, 'despacho@nominadespacho.mx', v.hash, 'SUPER_ADMIN', 'Dueño del despacho'
      FROM (VALUES ('$2b$12$HnU0AVK.bsLGZD7UBpKG5e86ESfgvJibrOLoQcPKAYcHMLPxiIDq6')) AS v(hash)
      WHERE NOT EXISTS (SELECT 1 FROM usuarios WHERE LOWER(correo) = 'despacho@nominadespacho.mx');

      UPDATE usuarios SET nombre = 'Dueño del despacho'
      WHERE LOWER(correo) = 'despacho@nominadespacho.mx' AND nombre IS NULL;

      INSERT INTO usuarios_empresas (id_usuario, id_empresa)
      SELECT u.id_usuario, e.id_empresa FROM usuarios u CROSS JOIN empresas e
      WHERE u.rol = 'CONTADOR'
      ON CONFLICT DO NOTHING;
    `,
  },
];

export async function asegurarEsquema() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(await readFile(SQL_ESQUEMA, 'utf8'));
    for (const paso of PASOS_UNICOS) {
      const { rowCount } = await client.query(
        'INSERT INTO migraciones_app (nombre) VALUES ($1) ON CONFLICT DO NOTHING', [paso.nombre]);
      if (rowCount) {
        await client.query(paso.sql);
        console.log(`🔧 Paso único aplicado: ${paso.nombre}`);
      }
    }
    // Datos de demostración (solo si se piden en el .env y una sola vez por base de datos)
    if (process.env.DATOS_DEMO === 'true') {
      const { rowCount } = await client.query(
        "INSERT INTO migraciones_app (nombre) VALUES ('demo-valle-verde-v1') ON CONFLICT DO NOTHING");
      if (rowCount) {
        const r = await cargarDemo(client);
        console.log(`🧪 Datos de demostración cargados: ${r.empleados} empleados, ${r.movimientos} movimientos, ${r.conteos} conteos`);
      }
      const rh = await client.query(
        "INSERT INTO migraciones_app (nombre) VALUES ('demo-valle-verde-rh-v1') ON CONFLICT DO NOTHING");
      if (rh.rowCount && await cargarDemoRH(client)) console.log('🧪 Datos de RH de la demostración agregados');
      const fiscal = await client.query(
        "INSERT INTO migraciones_app (nombre) VALUES ('demo-valle-verde-fiscal-v1') ON CONFLICT DO NOTHING");
      if (fiscal.rowCount) {
        const n = await cargarDemoFiscal(client);
        if (n) console.log(`🧪 Datos fiscales de la demostración y ISR/IMSS recalculados en ${n} nóminas`);
      }
      const fotos = await client.query(
        "INSERT INTO migraciones_app (nombre) VALUES ('demo-valle-verde-fotos-v1') ON CONFLICT DO NOTHING");
      if (fotos.rowCount) {
        const n = await cargarDemoFotos(client);
        if (n) console.log(`🧪 ${n} fotos de ejemplo agregadas a los empleados de la demostración`);
        await cargarDemoPermisos(client);
      }
      const portal = await client.query(
        "INSERT INTO migraciones_app (nombre) VALUES ('demo-valle-verde-portal-v1') ON CONFLICT DO NOTHING");
      if (portal.rowCount && await cargarDemoPortal(client)) console.log('🧪 Horarios, avisos y datos de contacto de la demostración agregados');
      const infonavit = await client.query(
        "INSERT INTO migraciones_app (nombre) VALUES ('demo-valle-verde-infonavit-v1') ON CONFLICT DO NOTHING");
      if (infonavit.rowCount) {
        const n = await cargarDemoInfonavit(client);
        if (n) console.log(`🧪 Créditos INFONAVIT de ejemplo y cuotas patronales calculadas en ${n} nóminas`);
      }
      const portal2 = await client.query(
        "INSERT INTO migraciones_app (nombre) VALUES ('demo-valle-verde-portal-v2') ON CONFLICT DO NOTHING");
      if (portal2.rowCount && await cargarDemoPortal2(client)) console.log('🧪 Asistencias alineadas al horario y archivos de muestra en los expedientes');
      const relleno = await rellenarAsistenciasDemo(client);
      if (relleno) console.log(`🧪 ${relleno} checadas de la demostración agregadas hasta ayer`);
      // Ana es la cuenta de empleada para enseñar el portal: se deja activa
      const ana = await client.query(
        "INSERT INTO migraciones_app (nombre) VALUES ('demo-valle-verde-ana-activa-v2') ON CONFLICT DO NOTHING");
      if (ana.rowCount) {
        // Tanto el empleado (por si se dio de baja) como la cuenta (por si se desactivó en Usuarios)
        await client.query(`UPDATE empleados SET estatus = 'ACTIVO', fecha_baja = NULL, motivo_baja = NULL, nota_baja = NULL
          WHERE correo_institucional = 'ana.torres@valleverde.mx' AND estatus = 'BAJA'`);
        const r = await client.query("UPDATE usuarios SET activo = TRUE WHERE LOWER(correo) = 'ana.torres@valleverde.mx' AND NOT activo");
        if (r.rowCount) console.log('🧪 Cuenta de Ana Torres reactivada en la demostración');
      }
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw new Error(`No se pudo actualizar el esquema: ${e.message}`);
  } finally {
    client.release();
  }
}
