import { Router } from 'express';
import multer from 'multer';
import * as service from '../services/empleados.service.js';
import { alcance, exigirEmpresa, permitir, STAFF } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

const router = Router();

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

router.get('/', permitir(...STAFF), h(async (req, res) => {
  res.json(await service.listar(req.query, alcance(req)));
}));

router.get('/:id', h(async (req, res) => {
  // Fuera de RH/administración (empleado, almacén) solo se ve la ficha propia
  if (!STAFF.includes(req.user.rol) && Number(req.params.id) !== req.user.id_empleado) {
    throw errorHttp(403, 'Solo puedes consultar tu propia información');
  }
  const ficha = await service.obtenerFicha(req.params.id);
  if (!ficha) throw errorHttp(404, 'Empleado no encontrado');
  if (STAFF.includes(req.user.rol)) exigirEmpresa(req, ficha.id_empresa);
  res.json(ficha);
}));

router.post('/', permitir(...STAFF), h(async (req, res) => {
  const errores = validar(req.body);
  if (errores.length) return res.status(400).json({ error: errores.join('. '), errores });
  exigirEmpresa(req, req.body.id_empresa);
  res.status(201).json(await service.crear(req.body));
}));

router.patch('/:id/codigo-postal', permitir('SUPER_ADMIN', 'ADMIN_EMPRESA', 'CONTADOR'), h(async (req, res) => {
  const cp = String(req.body.codigo_postal ?? '').trim();
  if (!/^\d{5}$/.test(cp)) throw errorHttp(400, 'El código postal lleva 5 dígitos');
  const e = await service.obtenerFicha(Number(req.params.id));
  if (!e) throw errorHttp(404, 'Empleado no encontrado');
  exigirEmpresa(req, e.id_empresa);
  res.json(await service.codigoPostal(e.id_empleado, cp));
}));

// ---- Foto de perfil: la ve RH de su empresa, pero solo la cambia el propio empleado ----
const subirFoto = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype) ? cb(null, true)
    : cb(Object.assign(new Error('La foto debe ser JPG, PNG o WEBP'), { status: 400 }))) });

async function accesoFoto(req) {
  const id = Number(req.params.id);
  if (!STAFF.includes(req.user.rol)) {
    if (req.user.id_empleado !== id) throw errorHttp(403, 'Solo puedes ver y cambiar tu propia foto');
    return id;
  }
  const e = await service.obtenerFicha(id);
  if (!e) throw errorHttp(404, 'Empleado no encontrado');
  exigirEmpresa(req, e.id_empresa);
  return id;
}

router.get('/:id/foto', h(async (req, res) => {
  const f = await service.foto(await accesoFoto(req));
  if (!f) return res.status(204).end();
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.send(f.contenido);
}));

router.put('/:id/foto', subirFoto.single('documento'), h(async (req, res) => {
  const id = Number(req.params.id);
  if (req.user.id_empleado !== id) throw errorHttp(403, 'Solo el propio empleado puede cambiar su foto desde su perfil');
  if (!req.file) throw errorHttp(400, 'Adjunta una imagen');
  res.json(await service.guardarFoto(id, req.file));
}));

// ---- Crédito INFONAVIT: lo registra RH o el contador con el aviso de retención; el empleado lo consulta ----
async function fichaConAcceso(req, { soloStaff = false } = {}) {
  const id = Number(req.params.id);
  if (!STAFF.includes(req.user.rol)) {
    if (soloStaff || req.user.id_empleado !== id) throw errorHttp(403, 'Solo puedes consultar tu propia información');
    return id;
  }
  const e = await service.obtenerFicha(id);
  if (!e) throw errorHttp(404, 'Empleado no encontrado');
  exigirEmpresa(req, e.id_empresa);
  return id;
}

router.get('/:id/infonavit', h(async (req, res) => {
  res.json(await service.creditoInfonavit(await fichaConAcceso(req)));
}));

router.put('/:id/infonavit', permitir(...STAFF), h(async (req, res) => {
  const id = await fichaConAcceso(req, { soloStaff: true });
  const numero = String(req.body.numero_credito ?? '').trim();
  const tipo = req.body.tipo_descuento;
  const valor = Number(req.body.valor);
  const fecha = String(req.body.fecha_inicio ?? '');
  if (!/^\d{10}$/.test(numero)) throw errorHttp(400, 'El número de crédito INFONAVIT lleva 10 dígitos');
  if (!['PORCENTAJE', 'CUOTA_FIJA', 'VSM'].includes(tipo)) throw errorHttp(400, 'Elige el tipo de descuento del aviso de retención');
  if (!(valor > 0)) throw errorHttp(400, 'Indica el valor del descuento');
  if (tipo === 'PORCENTAJE' && valor > 30) throw errorHttp(400, 'El descuento en porcentaje no puede pasar del 30 % del salario');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw errorHttp(400, 'Indica desde qué fecha se descuenta');
  res.status(201).json(await service.registrarCreditoInfonavit(id, { numero_credito: numero, tipo_descuento: tipo, valor, fecha_inicio: fecha }, req.user.id_usuario));
}));

router.delete('/:id/infonavit', permitir(...STAFF), h(async (req, res) => {
  const id = await fichaConAcceso(req, { soloStaff: true });
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.fecha ?? '') ? req.body.fecha : new Date().toLocaleDateString('en-CA');
  const c = await service.suspenderCreditoInfonavit(id, fecha);
  if (!c) throw errorHttp(404, 'El empleado no tiene un crédito INFONAVIT activo');
  res.json(c);
}));

export default router;
