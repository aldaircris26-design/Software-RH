import * as service from '../services/empleados.service.js';

const REGLAS = [
  ['curp', /^[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$/i, 'La CURP debe tener 18 caracteres con formato válido'],
  ['rfc', /^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/i, 'El RFC de persona física debe tener 13 caracteres'],
  ['nss', /^\d{11}$/, 'El NSS debe tener 11 dígitos'],
  ['correo_institucional', /^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Correo inválido'],
];

function validar(d) {
  const errores = [];
  for (const campo of ['id_empresa', 'id_puesto', 'numero_empleado', 'nombres', 'primer_apellido', 'fecha_ingreso']) {
    if (!d[campo]) errores.push(`Falta el campo ${campo}`);
  }
  for (const [campo, regex, msg] of REGLAS) {
    if (!regex.test(d[campo] ?? '')) errores.push(msg);
  }
  const c = d.contrato ?? {};
  if (!c.tipo_contrato) errores.push('Falta el tipo de contrato');
  if (!(Number(c.salario_diario) > 0)) errores.push('El salario diario debe ser mayor a 0');
  if (Number(c.salario_diario_integrado) < Number(c.salario_diario)) {
    errores.push('El SDI no puede ser menor al salario diario');
  }
  if (c.tipo_contrato !== 'INDETERMINADO' && !c.fecha_fin) {
    errores.push('Los contratos determinados o de prueba necesitan fecha de fin');
  }
  return errores;
}

export async function listar(req, res, next) {
  try {
    res.json(await service.listar(req.query));
  } catch (e) { next(e); }
}

export async function obtener(req, res, next) {
  try {
    const ficha = await service.obtenerFicha(req.params.id);
    if (!ficha) return res.status(404).json({ error: 'Empleado no encontrado' });
    res.json(ficha);
  } catch (e) { next(e); }
}

export async function crear(req, res, next) {
  try {
    const errores = validar(req.body);
    if (errores.length) return res.status(400).json({ error: errores.join('. '), errores });
    res.status(201).json(await service.crear(req.body));
  } catch (e) { next(e); }
}
