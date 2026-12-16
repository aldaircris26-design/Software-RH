import { Router } from 'express';
import * as s from '../services/catalogos.service.js';
import { alcance, exigirEmpresa, permitir, STAFF } from '../middlewares/auth.js';
import { h, errorHttp, num } from '../utils.js';

const router = Router();
const staff = permitir(...STAFF);

const requeridos = (body, campos) => {
  const faltan = campos.filter((c) => body[c] === undefined || body[c] === null || String(body[c]).trim() === '');
  if (faltan.length) throw errorHttp(400, `Faltan campos: ${faltan.join(', ')}`);
};

router.get('/empresas', staff, h(async (req, res) => res.json(await s.listarEmpresas(alcance(req)))));
router.post('/empresas', permitir('SUPER_ADMIN'), h(async (req, res) => {
  requeridos(req.body, ['rfc', 'razon_social', 'nombre_comercial']);
  if (!/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/i.test(req.body.rfc)) throw errorHttp(400, 'RFC inválido (12 caracteres para persona moral, 13 para física)');
  if (req.body.codigo_postal && !/^\d{5}$/.test(req.body.codigo_postal)) throw errorHttp(400, 'El código postal lleva 5 dígitos');
  validarPrima(req.body.prima_riesgo_trabajo);
  res.status(201).json(await s.crearEmpresa(req.body));
}));

// Prima de riesgo de trabajo: entre 0.5 % y 15 % (art. 74 LSS); la fija la empresa en su determinación anual
function validarPrima(v) {
  if (v === undefined || v === null || v === '') return;
  const n = Number(v);
  if (!(n >= 0.5 && n <= 15)) throw errorHttp(400, 'La prima de riesgo de trabajo va de 0.50000 % a 15.00000 %');
}

router.patch('/empresas/:id/fiscal', permitir('SUPER_ADMIN', 'ADMIN_EMPRESA'), h(async (req, res) => {
  exigirEmpresa(req, Number(req.params.id));
  const { codigo_postal, registro_patronal } = req.body;
  if (codigo_postal && !/^\d{5}$/.test(codigo_postal)) throw errorHttp(400, 'El código postal lleva 5 dígitos');
  if (registro_patronal && !/^[A-Z0-9]{11}$/i.test(registro_patronal)) throw errorHttp(400, 'El registro patronal lleva 11 caracteres');
  validarPrima(req.body.prima_riesgo_trabajo);
  res.json(await s.datosFiscalesEmpresa(Number(req.params.id), req.body));
}));

router.get('/sucursales', staff, h(async (req, res) =>
  res.json(await s.listarSucursales(alcance(req), num(req.query.id_empresa)))));
router.post('/sucursales', staff, h(async (req, res) => {
  requeridos(req.body, ['id_empresa', 'nombre', 'direccion']);
  exigirEmpresa(req, req.body.id_empresa);
  res.status(201).json(await s.crearSucursal(req.body));
}));

router.get('/departamentos', staff, h(async (req, res) =>
  res.json(await s.listarDepartamentos(alcance(req), num(req.query.id_empresa)))));
router.post('/departamentos', staff, h(async (req, res) => {
  requeridos(req.body, ['id_empresa', 'nombre']);
  exigirEmpresa(req, req.body.id_empresa);
  res.status(201).json(await s.crearDepartamento(req.body));
}));

router.get('/puestos', staff, h(async (req, res) =>
  res.json(await s.listarPuestos(alcance(req), num(req.query.id_empresa)))));
router.post('/puestos', staff, h(async (req, res) => {
  requeridos(req.body, ['id_departamento', 'titulo_puesto', 'salario_base_mensual']);
  if (!(Number(req.body.salario_base_mensual) > 0)) throw errorHttp(400, 'El salario base debe ser mayor a 0');
  const idEmpresa = await s.empresaDeDepartamento(req.body.id_departamento);
  if (!idEmpresa) throw errorHttp(400, 'El departamento no existe');
  exigirEmpresa(req, idEmpresa);
  res.status(201).json(await s.crearPuesto(req.body));
}));

router.get('/conceptos', staff, h(async (req, res) => res.json(await s.listarConceptos())));
router.post('/conceptos', permitir('SUPER_ADMIN', 'CONTADOR'), h(async (req, res) => {
  requeridos(req.body, ['codigo', 'nombre', 'tipo']);
  res.status(201).json(await s.crearConcepto(req.body));
}));

export default router;
