import { Router } from 'express';
import * as s from '../services/rh.service.js';
import * as portal from '../services/portal.service.js';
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

router.patch('/documentos/:idEmpleado/revision', permitir(...ADMINISTRA), h(async (req, res) => {
  res.json(await s.revisarDocumento(await delEmpleado(req), req.body.tipo, req.body.aprobar === true, req.body.motivo, req.user));
}));
router.patch('/documentos/:idEmpleado/aplicar', permitir(...ADMINISTRA), h(async (req, res) => {
  res.json(await s.aplicarDatosDocumento(await delEmpleado(req), req.body.tipo, req.body.campos));
}));
router.get('/documentos-revision', h(async (req, res) => res.json(await s.documentosPorRevisar(alcance(req)))));

router.get('/bajas/:idEmpleado', permitir(...ADMINISTRA), h(async (req, res) => {
  res.json(await s.previaBaja(await delEmpleado(req), req.query));
}));
router.post('/bajas/:idEmpleado', permitir(...ADMINISTRA), h(async (req, res) => {
  res.json(await s.darDeBaja(await delEmpleado(req), req.body, alcance(req)));
}));

router.post('/bajas/:idEmpleado/reactivar', permitir(...ADMINISTRA), h(async (req, res) => {
  res.json(await s.reactivar(await delEmpleado(req), alcance(req)));
}));

// Cambios de datos de contacto hechos por los empleados
router.get('/cambios-datos', h(async (req, res) => res.json(await portal.cambiosPendientes(alcance(req)))));
router.post('/cambios-datos/:id/revisado', h(async (req, res) => res.json(await portal.revisarCambio(Number(req.params.id), alcance(req), req.user))));

// Avisos, políticas y reglamento
router.get('/comunicados', h(async (req, res) => res.json(await portal.comunicados(alcance(req)))));
router.get('/comunicados/:id/enterados', h(async (req, res) => res.json(await portal.pendientesDeEnterado(Number(req.params.id), alcance(req)))));
router.post('/comunicados', permitir(...ADMINISTRA), h(async (req, res) => {
  if (req.body.id_empresa) exigirEmpresa(req, Number(req.body.id_empresa));
  else if (req.user.rol !== 'SUPER_ADMIN') throw errorHttp(403, 'Elige la empresa del aviso');
  res.status(201).json(await portal.publicarComunicado(req.body, req.user));
}));
router.delete('/comunicados/:id', permitir(...ADMINISTRA), h(async (req, res) => res.json(await portal.archivarComunicado(Number(req.params.id), alcance(req)))));

export default router;
