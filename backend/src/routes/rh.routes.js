import { Router } from 'express';
import * as s from '../services/rh.service.js';
import { empresaDeEmpleado } from '../services/asistencias.service.js';
import { alcance, exigirEmpresa, permitir, STAFF } from '../middlewares/auth.js';
import { h, errorHttp } from '../utils.js';

const router = Router();
// Quien administra al personal (el contador externo solo consulta)
const ADMINISTRA = ['SUPER_ADMIN', 'ADMIN_EMPRESA'];

// Portal del empleado: su próximo pago y su aguinaldo
router.get('/mi-pago', h(async (req, res) => {
  if (!req.user.id_empleado) throw errorHttp(403, 'Tu cuenta no está ligada a un empleado');
  res.json(await s.miPago(req.user.id_empleado));
}));

router.use(permitir(...STAFF));

async function delEmpleado(req) {
  const emp = await empresaDeEmpleado(Number(req.params.idEmpleado));
  if (!emp) throw errorHttp(404, 'Empleado no encontrado');
  exigirEmpresa(req, emp.id_empresa);
  return Number(req.params.idEmpleado);
}

router.get('/avisos', h(async (req, res) => res.json(await s.avisos(alcance(req)))));
router.get('/indicadores', h(async (req, res) => res.json(await s.indicadores(alcance(req)))));

router.get('/calendario', h(async (req, res) => res.json(await s.calendario(alcance(req)))));
router.patch('/empresas/:id/pago', permitir(...ADMINISTRA), h(async (req, res) => {
  exigirEmpresa(req, Number(req.params.id));
  res.json(await s.configurarPago(Number(req.params.id), req.body));
}));

router.get('/aguinaldo', h(async (req, res) => res.json(await s.aguinaldo(alcance(req), Number(req.query.anio) || undefined))));
router.post('/aguinaldo/:idEmpresa', h(async (req, res) => {
  res.status(201).json(await s.generarNominaAguinaldo(Number(req.params.idEmpresa), alcance(req), Number(req.body?.anio) || undefined));
}));

router.get('/prestamos', h(async (req, res) => res.json(await s.prestamos(alcance(req)))));
router.post('/prestamos', permitir(...ADMINISTRA), h(async (req, res) => {
  const emp = await empresaDeEmpleado(Number(req.body.id_empleado));
  if (!emp) throw errorHttp(404, 'Empleado no encontrado');
  exigirEmpresa(req, emp.id_empresa);
  res.status(201).json(await s.crearPrestamo(req.body, req.user));
}));
router.post('/prestamos/:id/cancelar', permitir(...ADMINISTRA), h(async (req, res) => {
  res.json(await s.cancelarPrestamo(Number(req.params.id), alcance(req)));
}));

router.get('/documentos/:idEmpleado', h(async (req, res) => res.json(await s.documentos(await delEmpleado(req)))));
router.put('/documentos/:idEmpleado', permitir(...ADMINISTRA), h(async (req, res) => {
  res.json(await s.marcarDocumento(await delEmpleado(req), req.body.tipo, Boolean(req.body.entregado), req.user));
}));

router.get('/bajas/:idEmpleado', permitir(...ADMINISTRA), h(async (req, res) => {
  res.json(await s.previaBaja(await delEmpleado(req), req.query));
}));
router.post('/bajas/:idEmpleado', permitir(...ADMINISTRA), h(async (req, res) => {
  res.json(await s.darDeBaja(await delEmpleado(req), req.body, alcance(req)));
}));

export default router;
