import { pool } from '../config/db.js';

export async function listarEmpresas(alcance) {
  const { rows } = await pool.query(`
    SELECT e.*,
           (SELECT COUNT(*) FROM empleados em WHERE em.id_empresa = e.id_empresa)::int AS total_empleados
    FROM empresas e
    WHERE ($1::int[] IS NULL OR e.id_empresa = ANY($1))
    ORDER BY e.nombre_comercial`, [alcance]);
  return rows;
}

export async function crearEmpresa({ rfc, razon_social, nombre_comercial, registro_patronal, codigo_postal, prima_riesgo_trabajo }) {
  const { rows } = await pool.query(
    `INSERT INTO empresas (rfc, razon_social, nombre_comercial, registro_patronal, codigo_postal, prima_riesgo_trabajo)
     VALUES (UPPER($1), $2, $3, UPPER($4), $5, COALESCE($6::numeric, 0.54355)) RETURNING *`,
    [rfc, razon_social, nombre_comercial, registro_patronal || null, codigo_postal || null, prima_riesgo_trabajo || null]);
  return rows[0];
}

// Datos fiscales del patrón que pide el CFDI de nómina
export async function datosFiscalesEmpresa(id, { registro_patronal, codigo_postal, regimen_fiscal, prima_riesgo_trabajo }) {
  const { rows } = await pool.query(`
    UPDATE empresas SET registro_patronal = COALESCE(UPPER(NULLIF($2, '')), registro_patronal),
           codigo_postal = COALESCE(NULLIF($3, ''), codigo_postal), regimen_fiscal = COALESCE(NULLIF($4, ''), regimen_fiscal),
           prima_riesgo_trabajo = COALESCE($5::numeric, prima_riesgo_trabajo)
    WHERE id_empresa = $1 RETURNING *`, [id, registro_patronal ?? '', codigo_postal ?? '', regimen_fiscal ?? '', prima_riesgo_trabajo ?? null]);
  return rows[0];
}

export async function listarSucursales(alcance, idEmpresa) {
  const { rows } = await pool.query(`
    SELECT s.*, e.nombre_comercial AS empresa FROM sucursales s
    JOIN empresas e ON e.id_empresa = s.id_empresa
    WHERE ($1::int[] IS NULL OR s.id_empresa = ANY($1)) AND ($2::int IS NULL OR s.id_empresa = $2)
    ORDER BY e.nombre_comercial, s.nombre`, [alcance, idEmpresa]);
  return rows;
}

export async function crearSucursal({ id_empresa, nombre, direccion }) {
  const { rows } = await pool.query(
    'INSERT INTO sucursales (id_empresa, nombre, direccion) VALUES ($1, $2, $3) RETURNING *',
    [id_empresa, nombre, direccion]);
  return rows[0];
}

export async function listarDepartamentos(alcance, idEmpresa) {
  const { rows } = await pool.query(`
    SELECT d.*, e.nombre_comercial AS empresa,
           (SELECT COUNT(*) FROM puestos p WHERE p.id_departamento = d.id_departamento)::int AS total_puestos
    FROM departamentos d JOIN empresas e ON e.id_empresa = d.id_empresa
    WHERE ($1::int[] IS NULL OR d.id_empresa = ANY($1)) AND ($2::int IS NULL OR d.id_empresa = $2)
    ORDER BY e.nombre_comercial, d.nombre`, [alcance, idEmpresa]);
  return rows;
}

export async function crearDepartamento({ id_empresa, nombre }) {
  const { rows } = await pool.query(
    'INSERT INTO departamentos (id_empresa, nombre) VALUES ($1, $2) RETURNING *', [id_empresa, nombre]);
  return rows[0];
}

// Los puestos no tienen id_empresa: se filtran a través del departamento
export async function listarPuestos(alcance, idEmpresa) {
  const { rows } = await pool.query(`
    SELECT p.*, d.nombre AS departamento, d.id_empresa, e.nombre_comercial AS empresa
    FROM puestos p
    JOIN departamentos d ON d.id_departamento = p.id_departamento
    JOIN empresas e ON e.id_empresa = d.id_empresa
    WHERE ($1::int[] IS NULL OR d.id_empresa = ANY($1)) AND ($2::int IS NULL OR d.id_empresa = $2)
    ORDER BY e.nombre_comercial, d.nombre, p.titulo_puesto`, [alcance, idEmpresa]);
  return rows;
}

export async function empresaDeDepartamento(idDepartamento) {
  const { rows } = await pool.query('SELECT id_empresa FROM departamentos WHERE id_departamento = $1', [idDepartamento]);
  return rows[0]?.id_empresa ?? null;
}

export async function crearPuesto({ id_departamento, titulo_puesto, salario_base_mensual }) {
  const { rows } = await pool.query(
    `INSERT INTO puestos (id_departamento, titulo_puesto, salario_base_mensual)
     VALUES ($1, $2, $3) RETURNING *`, [id_departamento, titulo_puesto, salario_base_mensual]);
  return rows[0];
}

export async function listarConceptos() {
  const { rows } = await pool.query('SELECT * FROM conceptos_nomina ORDER BY tipo DESC, codigo');
  return rows;
}

export async function crearConcepto({ codigo, nombre, tipo }) {
  const { rows } = await pool.query(
    'INSERT INTO conceptos_nomina (codigo, nombre, tipo) VALUES (UPPER($1), $2, $3) RETURNING *',
    [codigo, nombre, tipo]);
  return rows[0];
}
